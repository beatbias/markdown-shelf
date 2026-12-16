const fs = require('fs');
const path = require('path');

/**
 * electron-builder afterPack 훅:
 * win.signAndEditExecutable=false 환경에서도 winCodeSign 없이 순수 JS(resedit)로
 * Markdown Shelf.exe PE 리소스에 커스텀 아이콘과 제품 메타데이터를 직접 주입한다.
 */
module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') {
    return;
  }

  const PELibrary = require('pe-library');
  const ResEdit = require('resedit');

  const exeName = `${context.packager.appInfo.productFilename}.exe`;
  const exePath = path.join(context.appOutDir, exeName);
  const iconPath = path.resolve(context.packager.projectDir, 'build', 'icon.ico');

  if (!fs.existsSync(exePath)) {
    throw new Error(`afterPack: 대상 실행파일을 찾을 수 없습니다: ${exePath}`);
  }
  if (!fs.existsSync(iconPath)) {
    throw new Error(`afterPack: 아이콘 파일을 찾을 수 없습니다: ${iconPath}`);
  }

  const exeData = fs.readFileSync(exePath);
  const exe = PELibrary.NtExecutable.from(exeData, { ignoreCert: true });
  const res = PELibrary.NtExecutableResource.from(exe);

  const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(iconPath));
  const iconDataList = iconFile.icons.map((item) => item.data);

  const existingGroups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
  if (existingGroups.length > 0) {
    for (const group of existingGroups) {
      ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
        res.entries,
        group.id,
        group.lang,
        iconDataList
      );
    }
  } else {
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
      res.entries,
      1,
      1033,
      iconDataList
    );
  }

  const viList = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
  if (viList.length > 0) {
    const vi = viList[0];
    const langs = vi.getAllLanguagesForStringValues();
    const targetLang = langs[0] ?? { lang: 1033, codepage: 1200 };
    const versionStr = context.packager.appInfo.version || '1.0.0';
    const [major = 1, minor = 0, patch = 0] = versionStr.split('.').map((n) => Number(n) || 0);

    vi.setFileVersion(major, minor, patch, 0, targetLang.lang);
    vi.setProductVersion(major, minor, patch, 0, targetLang.lang);
    vi.setStringValues(targetLang, {
      CompanyName: 'Markdown Shelf',
      FileDescription: 'Markdown Shelf',
      ProductName: 'Markdown Shelf',
      InternalName: 'Markdown Shelf',
      OriginalFilename: exeName,
      LegalCopyright: 'Copyright © 2026 Markdown Shelf'
    });
    vi.outputToResourceEntries(res.entries);
  }

  res.outputResource(exe);
  const outBuffer = Buffer.from(exe.generate());
  fs.writeFileSync(exePath, outBuffer);
  console.log(`  • injected PE icon & version info into ${exePath}`);
};
