import {
  BrowserWindow,
  type NativeImage,
  app,
  clipboard,
  desktopCapturer,
  dialog,
  nativeTheme,
  screen,
  systemPreferences,
} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type {
  QuickAskPayload,
  QuickAskSubmitRequest,
  SnipCapturePayload,
  SnipRect,
} from '../src/types';
import type { ConfigStore } from './store';
import type { ViewManager } from './viewManager';

export function computeCropRect(
  rect: SnipRect,
  displayWidth: number,
  displayHeight: number,
  imageWidth: number,
  imageHeight: number
): SnipRect {
  const safeDispW = Math.max(1, displayWidth);
  const safeDispH = Math.max(1, displayHeight);
  const safeImgW = Math.max(1, imageWidth);
  const safeImgH = Math.max(1, imageHeight);

  const scaleX = safeImgW / safeDispW;
  const scaleY = safeImgH / safeDispH;

  const rawX = Math.max(0, Math.round(rect.x * scaleX));
  const rawY = Math.max(0, Math.round(rect.y * scaleY));
  const x = Math.min(rawX, safeImgW - 1);
  const y = Math.min(rawY, safeImgH - 1);

  const rawW = Math.max(1, Math.round(rect.width * scaleX));
  const rawH = Math.max(1, Math.round(rect.height * scaleY));
  const width = Math.min(rawW, safeImgW - x);
  const height = Math.min(rawH, safeImgH - y);

  return { x, y, width, height };
}

export class QuickCaptureManager {
  private mainWindow: BrowserWindow;
  private store: ConfigStore;
  private viewManager: ViewManager;
  private quickAskWindow: BrowserWindow | null = null;
  private snipWindow: BrowserWindow | null = null;
  private capturedScreenImage: NativeImage | null = null;
  private capturedDisplaySize: { width: number; height: number } | null = null;
  private pendingScreenshot: NativeImage | null = null;
  private pendingScreenshotDataUrl: string | null = null;
  private captureLock = false;

  constructor(
    mainWindow: BrowserWindow,
    store: ConfigStore,
    viewManager: ViewManager
  ) {
    this.mainWindow = mainWindow;
    this.store = store;
    this.viewManager = viewManager;
  }

  private getPreloadPath(): string {
    return path.join(__dirname, 'preload.js');
  }

  private async loadHashView(win: BrowserWindow, hash: string): Promise<void> {
    const devServerUrl = process.env.VITE_DEV_SERVER_URL || 'http://127.0.0.1:5173';
    const distIndex = path.join(__dirname, '..', 'dist', 'index.html');
    if (!app.isPackaged && !fs.existsSync(distIndex)) {
      await win.loadURL(`${devServerUrl}#${hash}`);
    } else if (!app.isPackaged && process.argv.includes('--dev')) {
      await win.loadURL(`${devServerUrl}#${hash}`);
    } else {
      await win.loadFile(distIndex, { hash });
    }
  }

  public getQuickAskPayload(): QuickAskPayload {
    const all = this.store.getAll();
    const resolvedTheme: 'light' | 'dark' =
      all.settings.theme === 'system'
        ? nativeTheme.shouldUseDarkColors
          ? 'dark'
          : 'light'
        : all.settings.theme;
    return {
      accounts: all.accounts,
      activeAccountId: all.activeAccountId,
      resolvedTheme,
      screenshotDataUrl: this.pendingScreenshotDataUrl,
      contextCards: all.contextCards ?? [],
    };
  }

  private emitQuickAskUpdated(): void {
    if (this.quickAskWindow && !this.quickAskWindow.isDestroyed()) {
      this.quickAskWindow.webContents.send('quick-ask:updated', this.getQuickAskPayload());
    }
  }

  public async openQuickAsk(): Promise<void> {
    const cursor = screen.getCursorScreenPoint();
    const display = screen.getDisplayNearestPoint(cursor);
    const wa = display.workArea;
    const winW = Math.min(600, wa.width - 32);
    const winH = 310;
    const x = wa.x + Math.round((wa.width - winW) / 2);
    const y = wa.y + Math.max(48, Math.round(wa.height * 0.16));

    if (this.quickAskWindow && !this.quickAskWindow.isDestroyed()) {
      this.quickAskWindow.setBounds({ x, y, width: winW, height: winH });
      this.emitQuickAskUpdated();
      this.quickAskWindow.show();
      this.quickAskWindow.focus();
      return;
    }

    const win = new BrowserWindow({
      x,
      y,
      width: winW,
      height: winH,
      frame: false,
      transparent: true,
      resizable: false,
      minimizable: false,
      maximizable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      show: false,
      hasShadow: false,
      webPreferences: {
        preload: this.getPreloadPath(),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
      },
    });

    win.on('blur', () => {
      if (this.captureLock) return;
      if (this.snipWindow && !this.snipWindow.isDestroyed()) return;
      if (!win.isDestroyed()) win.hide();
    });

    win.on('closed', () => {
      if (this.quickAskWindow === win) {
        this.quickAskWindow = null;
      }
    });

    this.quickAskWindow = win;
    if (process.platform === 'darwin') {
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    }
    await this.loadHashView(win, 'quick-ask');
    if (!win.isDestroyed()) {
      this.emitQuickAskUpdated();
      win.show();
      win.focus();
    }
  }

  public closeQuickAsk(): void {
    if (this.quickAskWindow && !this.quickAskWindow.isDestroyed()) {
      this.quickAskWindow.hide();
    }
  }

  public clearQuickAskScreenshot(): void {
    this.pendingScreenshot = null;
    this.pendingScreenshotDataUrl = null;
    this.emitQuickAskUpdated();
  }

  public async submitQuickAsk(
    req: QuickAskSubmitRequest
  ): Promise<{ ok: boolean; error?: string }> {
    this.closeQuickAsk();
    const res = await this.viewManager.dispatchQuickAsk(
      req,
      req.includeScreenshot ? this.pendingScreenshot : null
    );
    if (res.ok && req.includeScreenshot) {
      this.pendingScreenshot = null;
      this.pendingScreenshotDataUrl = null;
      this.emitQuickAskUpdated();
    }
    return res;
  }

  public async startRegionScreenshot(): Promise<void> {
    if (this.snipWindow && !this.snipWindow.isDestroyed()) {
      this.snipWindow.focus();
      return;
    }

    if (process.platform === 'darwin') {
      const status = systemPreferences.getMediaAccessStatus('screen');
      if (status === 'denied' || status === 'restricted') {
        await dialog.showMessageBox(this.mainWindow, {
          type: 'info',
          title: 'Permissão de gravação de tela necessária',
          message: 'Ative a permissão de Gravação de Tela pro MuseDesk em Ajustes do Sistema → Privacidade e Segurança.',
        });
        return;
      }
    }

    this.captureLock = true;
    try {
      const quickAskWasVisible =
        Boolean(this.quickAskWindow && !this.quickAskWindow.isDestroyed() && this.quickAskWindow.isVisible());
      if (quickAskWasVisible) {
        this.quickAskWindow?.hide();
        await new Promise((r) => setTimeout(r, 130));
      }

      const cursor = screen.getCursorScreenPoint();
      const display = screen.getDisplayNearestPoint(cursor);
      const scaleFactor = display.scaleFactor || 1;
      const thumbW = Math.max(1, Math.round(display.bounds.width * scaleFactor));
      const thumbH = Math.max(1, Math.round(display.bounds.height * scaleFactor));

      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: thumbW, height: thumbH },
      });

      const matched =
        sources.find((s) => s.display_id === String(display.id)) ?? sources[0];
      if (!matched || matched.thumbnail.isEmpty()) {
        if (quickAskWasVisible) await this.openQuickAsk();
        return;
      }

      this.capturedScreenImage = matched.thumbnail;
      this.capturedDisplaySize = {
        width: display.bounds.width,
        height: display.bounds.height,
      };

      const overlay = new BrowserWindow({
        x: display.bounds.x,
        y: display.bounds.y,
        width: display.bounds.width,
        height: display.bounds.height,
        frame: false,
        transparent: true,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        alwaysOnTop: true,
        skipTaskbar: true,
        enableLargerThanScreen: true,
        hasShadow: false,
        show: false,
        webPreferences: {
          preload: this.getPreloadPath(),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: false,
        },
      });

      overlay.setAlwaysOnTop(true, 'screen-saver');
      if (process.platform === 'darwin') {
        overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
      }
      overlay.on('closed', () => {
        if (this.snipWindow === overlay) {
          this.snipWindow = null;
        }
      });

      this.snipWindow = overlay;
      await this.loadHashView(overlay, 'snip-overlay');
      if (!overlay.isDestroyed()) {
        overlay.show();
        overlay.focus();
      }
    } finally {
      this.captureLock = false;
    }
  }

  public getSnipCapture(): SnipCapturePayload | null {
    if (!this.capturedScreenImage || !this.capturedDisplaySize) return null;
    return {
      imageDataUrl: this.capturedScreenImage.toDataURL(),
      displayWidth: this.capturedDisplaySize.width,
      displayHeight: this.capturedDisplaySize.height,
    };
  }

  public async submitSnipRect(rect: SnipRect): Promise<void> {
    const img = this.capturedScreenImage;
    const disp = this.capturedDisplaySize;

    if (this.snipWindow && !this.snipWindow.isDestroyed()) {
      this.snipWindow.close();
      this.snipWindow = null;
    }
    this.capturedScreenImage = null;
    this.capturedDisplaySize = null;

    if (!img || !disp || rect.width < 6 || rect.height < 6) {
      return;
    }

    const imgSize = img.getSize();
    const crop = computeCropRect(
      rect,
      disp.width,
      disp.height,
      imgSize.width,
      imgSize.height
    );
    const cropped = img.crop(crop);
    if (cropped.isEmpty()) return;

    this.pendingScreenshot = cropped;
    this.pendingScreenshotDataUrl = cropped.toDataURL();
    clipboard.writeImage(cropped);
    await this.openQuickAsk();
  }

  public cancelSnip(): void {
    if (this.snipWindow && !this.snipWindow.isDestroyed()) {
      this.snipWindow.close();
      this.snipWindow = null;
    }
    this.capturedScreenImage = null;
    this.capturedDisplaySize = null;
  }

  public dispose(): void {
    this.cancelSnip();
    if (this.quickAskWindow && !this.quickAskWindow.isDestroyed()) {
      this.quickAskWindow.destroy();
      this.quickAskWindow = null;
    }
    this.pendingScreenshot = null;
    this.pendingScreenshotDataUrl = null;
  }
}
