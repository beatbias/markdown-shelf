import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { app, BrowserWindow, Menu, nativeTheme, net, protocol, safeStorage, shell } from 'electron';
import { IPC_CHANNELS } from '@shared/ipcContract';
import { resolveSafeAssetPath } from '@shared/pathGuard';
import { ensureDataDirectory, resolveDataLocation } from './services/appDataPath';
import { CatalogStore } from './services/catalogStore';
import { WorkspaceService } from './services/workspaceService';
import { FileWatcherManager } from './services/fileWatcher';
import { ExportOrchestrator } from './exporters/exportOrchestrator';
import { SettingsService } from './services/settingsService';
import { GeminiService } from './services/geminiService';
import { WslService } from './services/wslService';
import { WindowChromeService } from './services/windowChromeService';
import { registerIpcHandlers } from './ipcHandlers';
import { createSplashWindow, updateSplashStatus } from './splashWindow';

app.setName('Markdown Shelf');

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'md-asset',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true
    }
  }
]);

let mainWindow: BrowserWindow | null = null;
let splashWindow: BrowserWindow | null = null;
let catalogStore: CatalogStore | null = null;
let workspaceServiceInstance: WorkspaceService | null = null;
let watcherManager: FileWatcherManager | null = null;
let windowChromeServiceInstance: WindowChromeService | null = null;

function closeSplashWindow(): void {
  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.destroy();
  }
  splashWindow = null;
}

function resolveAppIconPath(): string | undefined {
  const iconNames =
    process.platform === 'win32' ? ['icon.ico', 'icon.png'] : ['icon.png', 'icon.ico'];
  const candidates: string[] = [];
  if (typeof process.resourcesPath === 'string' && process.resourcesPath) {
    for (const name of iconNames) {
      candidates.push(path.join(process.resourcesPath, name));
    }
  }
  for (const name of iconNames) {
    candidates.push(path.resolve(process.cwd(), 'build', name));
  }
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

function configureApplicationMenu(): void {
  if (process.platform !== 'darwin') {
    return;
  }
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: '편집',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      ]
    },
    {
      label: '보기',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: '창',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        { type: 'separator' },
        { role: 'front' }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createMainWindow(chromeService?: WindowChromeService | null): BrowserWindow {
  const chromeOpts = chromeService?.buildInitialWindowOptions();
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 960,
    minHeight: 620,
    title: 'Markdown Shelf',
    icon: resolveAppIconPath(),
    show: false,
    autoHideMenuBar: true,
    ...chromeOpts,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  win.once('ready-to-show', () => {
    closeSplashWindow();
    win.show();
    win.focus();
  });

  win.webContents.once('did-fail-load', () => {
    closeSplashWindow();
    win.show();
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void win.loadFile(path.join(__dirname, '../renderer/index.html'));
  }

  return win;
}

async function bootstrap(): Promise<void> {
  configureApplicationMenu();
  const iconPath = resolveAppIconPath();
  if (process.platform === 'darwin' && !app.isPackaged && iconPath?.endsWith('.png')) {
    app.dock?.setIcon(iconPath);
  }

  // DB 초기화 전 즉시 스플래시 창을 표시해 실행 직후 무반응 체감 제거
  splashWindow = createSplashWindow(app.getVersion(), iconPath);

  try {
    updateSplashStatus(splashWindow, '로컬 카탈로그 데이터베이스 준비 중...');
    const dataLocation = resolveDataLocation(process.env, app.getPath('userData'));
    ensureDataDirectory(dataLocation.dataDir);

    catalogStore = new CatalogStore(dataLocation.dbPath);
    await catalogStore.init();

    updateSplashStatus(splashWindow, '워크스페이스 및 화면 구성 중...');
    const workspaceService = new WorkspaceService(
      catalogStore,
      {
        trashItem: (fullPath) => shell.trashItem(fullPath),
        showItemInFolder: (fullPath) => shell.showItemInFolder(fullPath)
      },
      (refreshEvent) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send(IPC_CHANNELS.EVENT_WORKSPACE_REFRESH, refreshEvent);
        }
      }
    );
    workspaceServiceInstance = workspaceService;

    watcherManager = new FileWatcherManager(workspaceService, catalogStore, (event) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(IPC_CHANNELS.EVENT_FILE_WATCH, event);
      }
    });
    watcherManager.syncWorkspaces(workspaceService.listWorkspaces());

    // 창 표시를 지연시키지 않고 기존 워크스페이스를 백그라운드에서 증분 리프레시
    for (const ws of workspaceService.listWorkspaces()) {
      if (fs.existsSync(ws.rootPath)) {
        workspaceService.scheduleBackgroundRefresh(ws.id);
      }
    }

    const exportOrchestrator = new ExportOrchestrator(
      () => workspaceService.getAllowedRoots(),
      (progress) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send(IPC_CHANNELS.EVENT_EXPORT_PROGRESS, progress);
        }
      }
    );

    // 허용된 워크스페이스 내부 로컬 이미지/리소스만 서빙
    protocol.handle('md-asset', (request) => {
      try {
        const parsedUrl = new URL(request.url);
        const docPath = parsedUrl.searchParams.get('doc') ?? '';
        const assetRef = parsedUrl.searchParams.get('ref') ?? '';
        const safePath = resolveSafeAssetPath(docPath, assetRef, workspaceService.getAllowedRoots());
        if (!safePath) {
          return new Response('Forbidden', { status: 403 });
        }
        if (!fs.existsSync(safePath)) {
          return new Response('Not Found', { status: 404 });
        }
        return net.fetch(pathToFileURL(safePath).toString());
      } catch {
        return new Response('Bad Request', { status: 400 });
      }
    });

    const settingsService = new SettingsService(dataLocation.dataDir, {
      isAvailable: () => safeStorage.isEncryptionAvailable(),
      encrypt: (plainText: string) => safeStorage.encryptString(plainText).toString('base64'),
      decrypt: (cipherBase64: string) =>
        safeStorage.decryptString(Buffer.from(cipherBase64, 'base64'))
    });
    const geminiService = new GeminiService(settingsService);
    const wslService = new WslService();
    const windowChromeService = new WindowChromeService(
      process.platform,
      settingsService,
      {
        setThemeSource: (source) => {
          nativeTheme.themeSource = source;
        }
      },
      () => mainWindow
    );
    windowChromeServiceInstance = windowChromeService;

    registerIpcHandlers({
      getMainWindow: () => mainWindow,
      runtimeInfo: {
        version: app.getVersion(),
        platform: process.platform,
        isPortable: dataLocation.isPortable,
        dataDir: dataLocation.dataDir
      },
      catalog: catalogStore,
      workspaceService,
      watcherManager,
      exportOrchestrator,
      settingsService,
      geminiService,
      wslService,
      windowChromeService
    });

    mainWindow = createMainWindow(windowChromeService);
    mainWindow.on('closed', () => {
      mainWindow = null;
    });
  } catch (err) {
    closeSplashWindow();
    throw err;
  }
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const target = mainWindow ?? splashWindow;
    if (target && !target.isDestroyed()) {
      if (target.isMinimized()) {
        target.restore();
      }
      target.focus();
    }
  });

  app.whenReady().then(() => {
    void bootstrap();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createMainWindow(windowChromeServiceInstance);
      }
    });
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  if (workspaceServiceInstance) {
    workspaceServiceInstance.dispose();
  }
  if (watcherManager) {
    void watcherManager.closeAll();
  }
  if (catalogStore) {
    catalogStore.close();
  }
});
