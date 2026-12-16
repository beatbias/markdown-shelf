import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, '../../../..');

const errors = [];
let checksPassed = 0;

function recordPass() {
  checksPassed += 1;
}

function recordError(category, detail) {
  errors.push(`[${category}] ${detail}`);
}

function listSourceFiles(dirPath, extensions = ['.ts', '.tsx']) {
  if (!fs.existsSync(dirPath)) {
    return [];
  }
  const results = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...listSourceFiles(fullPath, extensions));
    } else if (entry.isFile() && extensions.includes(path.extname(entry.name))) {
      results.push(fullPath);
    }
  }
  return results;
}

function stripComments(source) {
  // 문자열 리터럴과 정규식 리터럴은 유지하고 블록 주석(/* */)과 라인 주석(//)만 공백으로 치환
  return source.replace(
    /(['"`])(?:\\.|(?!\1)[^\\\r\n])*\1|\/(?![/*])(?:\\.|\[(?:\\.|[^\]\\\r\n])*\]|[^/\\\r\n])+\/[gimsuy]*|\/\*[\s\S]*?\*\/|\/\/.*$/gm,
    (match, quote) => {
      if (quote || (match.startsWith('/') && !match.startsWith('//') && !match.startsWith('/*'))) {
        return match;
      }
      return ' ';
    }
  );
}

function extractImportSpecifiers(source) {
  const cleaned = stripComments(source);
  const specs = [];
  const staticRe = /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  const dynamicRe = /(?:import|require)\(\s*['"]([^'"]+)['"]\s*\)/g;

  let match;
  while ((match = staticRe.exec(cleaned)) !== null) {
    specs.push({ specifier: match[1], typeOnly: /import\s+type\s+/.test(match[0]) });
  }
  while ((match = dynamicRe.exec(cleaned)) !== null) {
    specs.push({ specifier: match[1], typeOnly: false });
  }
  return specs;
}

function toPackageName(specifier) {
  if (
    specifier.startsWith('.') ||
    specifier.startsWith('/') ||
    specifier.startsWith('@shared/') ||
    specifier.startsWith('@renderer/') ||
    specifier.startsWith('node:')
  ) {
    return null;
  }
  const parts = specifier.split('/');
  if (specifier.startsWith('@')) {
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : specifier;
  }
  return parts[0];
}

// 1. IPC_CHANNELS 대칭성 검증
function checkIpcSymmetry() {
  const contractPath = path.join(ROOT_DIR, 'src/shared/ipcContract.ts');
  const preloadPath = path.join(ROOT_DIR, 'src/preload/index.ts');
  const handlersPath = path.join(ROOT_DIR, 'src/main/ipcHandlers.ts');
  const mainIndexPath = path.join(ROOT_DIR, 'src/main/index.ts');

  const contractSrc = fs.readFileSync(contractPath, 'utf8');
  const preloadSrc = stripComments(fs.readFileSync(preloadPath, 'utf8'));
  const mainCombinedSrc =
    stripComments(fs.readFileSync(handlersPath, 'utf8')) +
    '\n' +
    stripComments(fs.readFileSync(mainIndexPath, 'utf8'));

  const blockMatch = contractSrc.match(/export const IPC_CHANNELS\s*=\s*\{([\s\S]*?)\}\s*as const/);
  if (!blockMatch) {
    recordError('IPC', 'src/shared/ipcContract.ts에서 IPC_CHANNELS 블록을 찾지 못했습니다.');
    return;
  }

  const keyRe = /^\s*([A-Z0-9_]+)\s*:\s*['"][^'"]+['"]/gm;
  const keys = [];
  let m;
  while ((m = keyRe.exec(blockMatch[1])) !== null) {
    keys.push(m[1]);
  }

  for (const key of keys) {
    const token = `IPC_CHANNELS.${key}`;
    if (!preloadSrc.includes(token)) {
      recordError('IPC', `src/preload/index.ts에 ${token} 바인딩이 누락되었습니다.`);
    }
    if (!mainCombinedSrc.includes(token)) {
      recordError('IPC', `src/main/ipcHandlers.ts 또는 src/main/index.ts에 ${token} 처리기가 누락되었습니다.`);
    }
  }
  recordPass();
}

// 2. 프로세스 및 듀얼 tsconfig 모듈 경계 검증
function checkLayerBoundaries() {
  const mainAndPreloadFiles = [
    ...listSourceFiles(path.join(ROOT_DIR, 'src/main')),
    ...listSourceFiles(path.join(ROOT_DIR, 'src/preload'))
  ];

  for (const file of mainAndPreloadFiles) {
    const rel = path.relative(ROOT_DIR, file);
    const imports = extractImportSpecifiers(fs.readFileSync(file, 'utf8'));
    for (const { specifier } of imports) {
      if (specifier.startsWith('@renderer/') || specifier.includes('/renderer/')) {
        recordError('BOUNDARY', `${rel}에서 Renderer 모듈(${specifier})을 참조하고 있습니다.`);
      }
    }
  }

  const rendererFiles = listSourceFiles(path.join(ROOT_DIR, 'src/renderer'));
  const forbiddenInRenderer = new Set([
    'electron',
    'fs',
    'child_process',
    'sql.js',
    'chokidar',
    '@shared/pathGuard'
  ]);

  for (const file of rendererFiles) {
    const rel = path.relative(ROOT_DIR, file);
    const imports = extractImportSpecifiers(fs.readFileSync(file, 'utf8'));
    for (const { specifier, typeOnly } of imports) {
      if (typeOnly) continue;
      if (forbiddenInRenderer.has(specifier) || specifier.includes('/main/')) {
        recordError('BOUNDARY', `${rel}에서 Main/Node 전용 모듈(${specifier})을 런타임 import하고 있습니다.`);
      }
    }
  }

  // tsconfig.node.json에 포함되는 순수 모듈의 DOM 전역 직접 참조 검사
  const nodeCompiledPureFiles = [
    ...listSourceFiles(path.join(ROOT_DIR, 'src/renderer/lib')),
    ...listSourceFiles(path.join(ROOT_DIR, 'src/shared')),
    path.join(ROOT_DIR, 'src/renderer/store/tabState.ts')
  ];

  for (const file of nodeCompiledPureFiles) {
    if (!fs.existsSync(file)) continue;
    const rel = path.relative(ROOT_DIR, file);
    const cleaned = stripComments(fs.readFileSync(file, 'utf8'));
    if (/(?<![.\w$])(?:window|document|localStorage)\s*\./.test(cleaned)) {
      recordError(
        'DOM_PURITY',
        `${rel}에서 브라우저 전용 전역 객체(window/document/localStorage)를 직접 참조하고 있습니다.`
      );
    }
  }

  recordPass();
}

// 3. Main 프로세스 ESM 번들링 및 electron-builder 제외 목록 충돌 검증
function checkMainDependenciesAndPackaging() {
  const viteConfigSrc = fs.readFileSync(path.join(ROOT_DIR, 'electron.vite.config.ts'), 'utf8');
  const builderYmlSrc = fs.readFileSync(path.join(ROOT_DIR, 'electron-builder.yml'), 'utf8');

  const bundledMatch = viteConfigSrc.match(/MAIN_BUNDLED_ESM_DEPS\s*=\s*\[([\s\S]*?)\]/);
  const bundledDeps = new Set();
  if (bundledMatch) {
    const strRe = /['"]([^'"]+)['"]/g;
    let m;
    while ((m = strRe.exec(bundledMatch[1])) !== null) {
      bundledDeps.add(m[1]);
    }
  }

  // electron-builder.yml에서 '!node_modules/<pkg>/**/*' 형태로 전체 제외된 패키지 추출
  const excludedNodeModules = new Set();
  const excludeRe = /^\s*-\s*['"]?!node_modules\/((?:@[^/]+\/[^/]+)|[^/*]+)\/\*\*\/\*['"]?/gm;
  let exMatch;
  while ((exMatch = excludeRe.exec(builderYmlSrc)) !== null) {
    excludedNodeModules.add(exMatch[1]);
  }

  const builtins = new Set([
    'assert',
    'buffer',
    'child_process',
    'crypto',
    'events',
    'fs',
    'http',
    'https',
    'net',
    'os',
    'path',
    'stream',
    'timers',
    'url',
    'util',
    'zlib',
    'electron'
  ]);

  const mainFiles = [
    ...listSourceFiles(path.join(ROOT_DIR, 'src/main')),
    ...listSourceFiles(path.join(ROOT_DIR, 'src/shared'))
  ];

  const mainRuntimePkgs = new Set();
  for (const file of mainFiles) {
    const imports = extractImportSpecifiers(fs.readFileSync(file, 'utf8'));
    for (const { specifier, typeOnly } of imports) {
      if (typeOnly) continue;
      const pkg = toPackageName(specifier);
      if (pkg && !builtins.has(pkg)) {
        mainRuntimePkgs.add(pkg);
      }
    }
  }

  for (const pkg of mainRuntimePkgs) {
    const pkgJsonPath = path.join(ROOT_DIR, 'node_modules', pkg, 'package.json');
    if (!fs.existsSync(pkgJsonPath)) {
      continue;
    }
    const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
    const hasCjsExport = Boolean(
      (typeof pkgJson.main === 'string' && !pkgJson.main.endsWith('.mjs') && pkgJson.type !== 'module') ||
        JSON.stringify(pkgJson.exports ?? {}).includes('"require"')
    );
    const isPureEsm = pkgJson.type === 'module' && !hasCjsExport;

    if (isPureEsm && !bundledDeps.has(pkg)) {
      recordError(
        'ESM_BUNDLE',
        `Main 프로세스에서 사용하는 ESM 전용 패키지 "${pkg}"가 electron.vite.config.ts의 MAIN_BUNDLED_ESM_DEPS에 누락되었습니다.`
      );
    }

    if (!bundledDeps.has(pkg) && excludedNodeModules.has(pkg)) {
      recordError(
        'ASAR_EXCLUDE',
        `Main 프로세스에서 외부 참조하는 패키지 "${pkg}"가 electron-builder.yml의 파일 제외 목록(!node_modules/${pkg}/**/*)에 포함되어 있습니다.`
      );
    }
  }

  recordPass();
}

// 4. 필수 패키징/런타임 리소스 존재 확인
function checkRequiredAssets() {
  const requiredPaths = [
    'build/icon.icns',
    'build/icon.ico',
    'build/icon.png',
    'build/splash.bmp',
    'node_modules/sql.js/dist/sql-wasm.wasm',
    'node_modules/katex/dist/katex.min.css',
    'node_modules/mermaid/dist/mermaid.min.js'
  ];

  for (const relPath of requiredPaths) {
    const fullPath = path.join(ROOT_DIR, relPath);
    if (!fs.existsSync(fullPath)) {
      recordError('ASSET', `필수 리소스 파일이 존재하지 않습니다: ${relPath}`);
    }
  }
  recordPass();
}

checkIpcSymmetry();
checkLayerBoundaries();
checkMainDependenciesAndPackaging();
checkRequiredAssets();

if (errors.length > 0) {
  console.error(`아키텍처 경계 검증 실패 (${errors.length}건):`);
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(`아키텍처 경계 검증 통과 (${checksPassed}개 검증 그룹 이상 없음)`);
