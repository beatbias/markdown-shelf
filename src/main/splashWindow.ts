import { BrowserWindow } from 'electron';

function buildSplashHtml(version: string): string {
  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 440px;
      height: 240px;
      overflow: hidden;
      background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%);
      color: #f1f5f9;
      font-family: "Apple SD Gothic Neo", "Malgun Gothic", "Segoe UI", system-ui, sans-serif;
      border: 1px solid #334155;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      user-select: none;
      position: relative;
    }
    .top-bar {
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      height: 3px;
      background: #3b82f6;
    }
    .logo {
      width: 56px;
      height: 38px;
      border: 3px solid #2563eb;
      border-radius: 6px;
      background: #0f172a;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      margin-bottom: 16px;
    }
    .logo-m {
      font-weight: 800;
      font-size: 18px;
      color: #f8fafc;
      letter-spacing: -1px;
    }
    .logo-arrow {
      font-weight: 800;
      font-size: 16px;
      color: #60a5fa;
    }
    .title {
      font-size: 20px;
      font-weight: 700;
      letter-spacing: 1px;
      margin-bottom: 8px;
    }
    .status {
      font-size: 12px;
      color: #94a3b8;
      margin-bottom: 20px;
    }
    .progress-track {
      width: 240px;
      height: 5px;
      background: #1e293b;
      border-radius: 999px;
      overflow: hidden;
    }
    .progress-fill {
      width: 42%;
      height: 100%;
      background: #3b82f6;
      border-radius: 999px;
      animation: slide 1.15s ease-in-out infinite;
    }
    .version {
      position: absolute;
      bottom: 10px;
      right: 14px;
      font-size: 10px;
      color: #64748b;
    }
    @keyframes slide {
      0% { transform: translateX(-110%); }
      100% { transform: translateX(260%); }
    }
  </style>
</head>
<body>
  <div class="top-bar"></div>
  <div class="logo">
    <span class="logo-m">M</span>
    <span class="logo-arrow">&#8595;</span>
  </div>
  <div class="title">MARKDOWN SHELF</div>
  <div id="status-text" class="status">프로그램을 초기화하는 중...</div>
  <div class="progress-track"><div class="progress-fill"></div></div>
  <div class="version">v${version}</div>
</body>
</html>`;
}

export function createSplashWindow(version: string, iconPath?: string): BrowserWindow {
  const splash = new BrowserWindow({
    width: 440,
    height: 240,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    alwaysOnTop: true,
    center: true,
    show: true,
    skipTaskbar: false,
    backgroundColor: '#0f172a',
    icon: iconPath,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  const html = buildSplashHtml(version);
  void splash.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  return splash;
}

export function updateSplashStatus(splash: BrowserWindow | null, message: string): void {
  if (!splash || splash.isDestroyed()) return;
  const escaped = JSON.stringify(message);
  void splash.webContents
    .executeJavaScript(
      `const el = document.getElementById('status-text'); if (el) el.textContent = ${escaped};`
    )
    .catch(() => undefined);
}
