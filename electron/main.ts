import {
  BrowserWindow,
  Tray,
  app,
  globalShortcut,
  ipcMain,
  nativeImage,
  nativeTheme,
  powerMonitor,
  screen,
  shell,
} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type {
  Account,
  AccountDraft,
  AppSettings,
  ContextCard,
  ContextCardDraft,
  HandoffRequest,
  QuickAskSubmitRequest,
  SharedExtension,
  SharedExtensionDraft,
  SnipRect,
  StageBounds,
  WebDavUpdateInput,
} from '../src/types';
import { buildTrayMenu, showAccountContextMenu } from './menu';
import {
  backupEnvironment,
  hashPin,
  restoreEnvironment,
  verifyPin,
} from './privacy';
import { testProxy } from './proxyTest';
import { QuickCaptureManager } from './quickCapture';
import { ConfigStore } from './store';
import { UpdateService } from './updater';
import { ViewManager } from './viewManager';
import { clampWindowBoundsToDisplays } from './windowBounds';
import {
  extractPortableSettings,
  mergeSyncBundle,
  pullWebDav,
  pushWebDav,
  testWebDav,
} from './webdavSync';

/**
 * Contas logadas sobrevivem a qualquer atualização.
 *
 * Os cookies/sessões de cada conta (Partitions/) e o
 * musedesk-config.json ficam FORA do .exe, numa pasta fixa dentro do
 * AppData do Windows. Fixamos essa pasta explicitamente — em vez de
 * deixar o Electron derivá-la do nome do app — pra que trocar de
 * versão, de nome ou de portátil pra instalador nunca mude o lugar
 * dos dados e nunca peça login de novo.
 *
 * Se os dados estiverem numa pasta antiga com outro nome (ex.:
 * "MuseDesk da MURIEL"), eles são copiados pra pasta fixa na primeira
 * abertura da versão nova. Se a cópia falhar, o app usa a pasta antiga
 * mesmo — preservar o login vale mais que padronizar a pasta.
 */
const USER_DATA_DIR_NAME = 'musedesk-muriel';
const LEGACY_USER_DATA_DIR_NAMES = ['MuseDesk da MURIEL', 'MuseDesk', 'muse-desk'];

function pinUserDataDirectory(): void {
  try {
    const appData = app.getPath('appData');
    const target = path.join(appData, USER_DATA_DIR_NAME);
    const hasConfig = (dir: string): boolean =>
      fs.existsSync(path.join(dir, 'musedesk-config.json'));

    if (!hasConfig(target)) {
      const legacy = LEGACY_USER_DATA_DIR_NAMES.map((name) =>
        path.join(appData, name)
      )
        .filter((dir) => dir !== target && hasConfig(dir))
        .sort(
          (a, b) =>
            fs.statSync(path.join(b, 'musedesk-config.json')).mtimeMs -
            fs.statSync(path.join(a, 'musedesk-config.json')).mtimeMs
        )[0];
      if (legacy) {
        try {
          fs.cpSync(legacy, target, { recursive: true, force: false });
        } catch {
          app.setPath('userData', legacy);
          return;
        }
      }
    }
    fs.mkdirSync(target, { recursive: true });
    app.setPath('userData', target);
  } catch {
    // Nunca travar a abertura por causa disso: sem fixar, o Electron
    // usa a pasta padrão dele, que é onde os dados já estavam.
  }
}

pinUserDataDirectory();

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let store: ConfigStore;
let viewManager: ViewManager;
let updateService: UpdateService;
let quickCapture: QuickCaptureManager | null = null;
let idleLockTimer: NodeJS.Timeout | null = null;
let isQuitting = false;
let isLocked = false;
let micaActive = false;
let isMiniMode = false;
let preMiniState: {
  bounds: Electron.Rectangle;
  isMaximized: boolean;
  alwaysOnTop: boolean;
  splitEnabled: boolean;
  splitSecondaryId: string | null;
} | null = null;
let registeredShortcuts: string[] = [];

function resolveAssetPath(filename: string): string {
  const candidates = [
    path.join(app.getAppPath(), 'assets', filename),
    path.join(process.resourcesPath ?? '', 'assets', filename),
    path.join(__dirname, '..', 'assets', filename),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return candidates[0];
}

function registerAllGlobalShortcuts(
  settings: Pick<AppSettings, 'globalShortcut' | 'quickAskShortcut' | 'screenshotShortcut'>
): { ok: boolean; error?: string } {
  const specs = [
    { key: settings.globalShortcut.trim() },
    { key: settings.quickAskShortcut.trim() },
    { key: settings.screenshotShortcut.trim() },
  ];

  const seen = new Set<string>();
  for (const s of specs) {
    if (!s.key) continue;
    const norm = s.key.toLowerCase();
    if (seen.has(norm)) {
      return {
        ok: false,
        error: `Conflito de atalho duplicado: ${s.key}`,
      };
    }
    seen.add(norm);
  }

  for (const prev of registeredShortcuts) {
    try {
      globalShortcut.unregister(prev);
    } catch {
      // Ignore unregister errors
    }
  }
  registeredShortcuts = [];

  const registerOne = (accel: string, handler: () => void): boolean => {
    if (!accel) return true;
    try {
      const ok = globalShortcut.register(accel, handler);
      if (ok) registeredShortcuts.push(accel);
      return ok;
    } catch {
      return false;
    }
  };

  if (
    !registerOne(specs[0].key, () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (mainWindow.isVisible() && mainWindow.isFocused()) {
        mainWindow.hide();
      } else {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
      }
    })
  ) {
    return {
      ok: false,
      error: `Falha ao registrar o atalho: ${specs[0].key}`,
    };
  }

  if (
    !registerOne(specs[1].key, () => {
      void quickCapture?.openQuickAsk();
    })
  ) {
    return {
      ok: false,
      error: `Falha ao registrar o atalho: ${specs[1].key}`,
    };
  }

  if (
    !registerOne(specs[2].key, () => {
      void quickCapture?.startRegionScreenshot();
    })
  ) {
    return {
      ok: false,
      error: `Falha ao registrar o atalho: ${specs[2].key}`,
    };
  }

  return { ok: true };
}

function lockMainApp(): void {
  if (!store?.getSettings().pinHash || isLocked) return;
  isLocked = true;
  viewManager?.setOverlayVisible(true);
  viewManager?.emitSnapshot();
}

function applyMicaToWindow(win: BrowserWindow, enable: boolean): boolean {
  if (process.platform !== 'win32') return false;
  try {
    if (enable) {
      win.setBackgroundColor('#00000000');
      win.setBackgroundMaterial('mica');
      return true;
    }
    win.setBackgroundMaterial('none');
    const settings = store.getSettings();
    const isDark =
      settings.theme === 'dark' ||
      (settings.theme === 'system' && nativeTheme.shouldUseDarkColors);
    win.setBackgroundColor(isDark ? '#0A0A0B' : '#F7F7F8');
    return false;
  } catch {
    return false;
  }
}

function updateTray(): void {
  if (!tray || !mainWindow || mainWindow.isDestroyed()) return;
  tray.setContextMenu(
    buildTrayMenu(
      mainWindow,
      store,
      viewManager,
      () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          if (mainWindow.isMinimized()) mainWindow.restore();
          mainWindow.show();
          mainWindow.focus();
          lockMainApp();
        }
      },
      () => {
        isQuitting = true;
        app.quit();
      }
    )
  );
}

function createWindow(): void {
  store = new ConfigStore();
  const savedBounds = clampWindowBoundsToDisplays(
    store.getWindowBounds(),
    screen.getAllDisplays().map((d) => d.workArea),
    screen.getPrimaryDisplay().workArea
  );
  const settings = store.getSettings();
  const isDark =
    settings.theme === 'dark' ||
    (settings.theme === 'system' && nativeTheme.shouldUseDarkColors);

  const iconPath = resolveAssetPath('icon.png');
  const appIcon = fs.existsSync(iconPath) ? nativeImage.createFromPath(iconPath) : undefined;

  mainWindow = new BrowserWindow({
    width: savedBounds.width || 1320,
    height: savedBounds.height || 840,
    x: savedBounds.x,
    y: savedBounds.y,
    minWidth: 960,
    minHeight: 620,
    frame: false,
    show: false,
    icon: appIcon,
    backgroundColor: isDark ? '#0A0A0B' : '#F7F7F8',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (savedBounds.isMaximized) {
    mainWindow.maximize();
  }

  micaActive = applyMicaToWindow(mainWindow, settings.enableMica);
  isLocked = Boolean(settings.pinHash);

  viewManager = new ViewManager(
    mainWindow,
    store,
    () => ({
      isAlwaysOnTop: !mainWindow || mainWindow.isDestroyed() ? false : mainWindow.isAlwaysOnTop(),
      isLocked,
      micaActive,
      isMiniMode,
    }),
    () => updateTray()
  );
  quickCapture = new QuickCaptureManager(mainWindow, store, viewManager);
  if (isLocked) {
    viewManager.setOverlayVisible(true);
  }
  updateService = new UpdateService(mainWindow, () => {
    isQuitting = true;
  });

  idleLockTimer = setInterval(() => {
    const cur = store.getSettings();
    if (!cur.pinHash || cur.autoLockMinutes <= 0 || isLocked) return;
    if (powerMonitor.getSystemIdleTime() >= cur.autoLockMinutes * 60) {
      lockMainApp();
    }
  }, 30_000);

  let boundsSaveTimer: NodeJS.Timeout | null = null;
  const saveBoundsImmediate = () => {
    if (boundsSaveTimer) {
      clearTimeout(boundsSaveTimer);
      boundsSaveTimer = null;
    }
    if (!mainWindow || mainWindow.isDestroyed() || isMiniMode) return;
    const maximized = mainWindow.isMaximized();
    const bounds = maximized ? mainWindow.getNormalBounds() : mainWindow.getBounds();
    store.setWindowBounds({ ...bounds, isMaximized: maximized });
  };
  const saveBounds = () => {
    if (boundsSaveTimer) clearTimeout(boundsSaveTimer);
    boundsSaveTimer = setTimeout(() => {
      boundsSaveTimer = null;
      saveBoundsImmediate();
    }, 400);
  };

  mainWindow.on('resize', saveBounds);
  mainWindow.on('move', saveBounds);
  mainWindow.on('maximize', () => {
    saveBoundsImmediate();
    viewManager.emitSnapshot();
  });
  mainWindow.on('unmaximize', () => {
    saveBoundsImmediate();
    viewManager.emitSnapshot();
  });

  mainWindow.on('close', (event) => {
    saveBoundsImmediate();
    if (!isQuitting && store.getSettings().minimizeToTray) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
    const activeId = store.getAll().activeAccountId;
    if (activeId) {
      void viewManager.activateAccount(activeId);
    }
    const split = store.getSplit();
    if (split.enabled && split.primaryId && split.secondaryId) {
      void viewManager.setSplitEnabled(true, split.secondaryId);
    }
    viewManager.schedulePrewarm();
    updateService.scheduleStartupCheck(settings.autoCheckUpdates);
  });

  // Tray icon
  const trayPath = resolveAssetPath('tray-icon.png');
  const trayImg = fs.existsSync(trayPath)
    ? nativeImage.createFromPath(trayPath)
    : appIcon ?? nativeImage.createEmpty();
  tray = new Tray(trayImg);
  tray.setToolTip('MuseDesk — central Muse AI de várias contas');
  tray.on('click', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isVisible()) {
      mainWindow.focus();
    } else {
      mainWindow.show();
      mainWindow.focus();
    }
  });
  updateTray();

  registerAllGlobalShortcuts(settings);

  const devServerUrl = process.env.VITE_DEV_SERVER_URL || 'http://127.0.0.1:5173';
  const distIndex = path.join(__dirname, '..', 'dist', 'index.html');
  if (!app.isPackaged && !fs.existsSync(distIndex)) {
    void mainWindow.loadURL(devServerUrl);
  } else if (!app.isPackaged && process.argv.includes('--dev')) {
    void mainWindow.loadURL(devServerUrl);
  } else {
    void mainWindow.loadFile(distIndex);
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle('app:get-snapshot', () => viewManager.getSnapshot());

  ipcMain.handle('account:create', (_e, draft: AccountDraft) =>
    viewManager.createAccount(draft)
  );
  ipcMain.handle('account:update', (_e, id: string, patch: Partial<Account>) =>
    viewManager.updateAccount(id, patch)
  );
  ipcMain.handle('account:delete', (_e, id: string) =>
    viewManager.deleteAccount(id)
  );
  ipcMain.handle('account:reorder', (_e, orderedIds: string[]) =>
    viewManager.reorderAccounts(orderedIds)
  );
  ipcMain.handle('account:activate', (_e, id: string, pane?: 'primary' | 'secondary') =>
    viewManager.activateAccount(id, pane)
  );
  ipcMain.handle('account:hibernate', (_e, id: string) =>
    viewManager.hibernateAccount(id)
  );
  ipcMain.handle('account:hibernate-inactive', () =>
    viewManager.hibernateInactive()
  );
  ipcMain.handle('account:hibernate-group', (_e, groupName: string) =>
    viewManager.hibernateGroup(groupName)
  );
  ipcMain.handle('account:clear-session', (_e, id: string) =>
    viewManager.clearAccountSession(id)
  );
  ipcMain.handle('account:sync-profile', (_e, accountId: string) =>
    viewManager.syncAccountProfile(accountId, true)
  );

  ipcMain.handle('split:set-enabled', (_e, enabled: boolean, secondaryId?: string | null) =>
    viewManager.setSplitEnabled(enabled, secondaryId)
  );
  ipcMain.handle('split:set-focused-pane', (_e, pane: 'primary' | 'secondary') =>
    viewManager.setFocusedPane(pane)
  );
  ipcMain.handle('split:set-ratio', (_e, ratio: number, commit = true) =>
    viewManager.setSplitRatio(ratio, commit)
  );

  ipcMain.on('stage:set-bounds', (_e, bounds: StageBounds) =>
    viewManager.setStageBounds(bounds)
  );
  ipcMain.on('stage:set-overlay-visible', (_e, visible: boolean) =>
    viewManager.setOverlayVisible(visible || isLocked)
  );
  ipcMain.handle('stage:capture-snapshot', () => viewManager.captureStageSnapshot());

  ipcMain.handle('tab:create', (_e, accountId?: string, url?: string) =>
    viewManager.createTab(accountId, url)
  );
  ipcMain.handle('tab:switch', (_e, accountId: string, tabId: string) =>
    viewManager.switchTab(accountId, tabId)
  );
  ipcMain.handle('tab:close', (_e, accountId: string, tabId: string) =>
    viewManager.closeTab(accountId, tabId)
  );

  ipcMain.handle('window:toggle-always-on-top', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    const next = !mainWindow.isAlwaysOnTop();
    mainWindow.setAlwaysOnTop(next);
    viewManager.emitSnapshot();
    return next;
  });
  ipcMain.handle('window:toggle-mini', async () => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    if (!isMiniMode) {
      const wasMaximized = mainWindow.isMaximized();
      const normalBounds = wasMaximized
        ? mainWindow.getNormalBounds()
        : mainWindow.getBounds();
      const split = store.getSplit();
      preMiniState = {
        bounds: normalBounds,
        isMaximized: wasMaximized,
        alwaysOnTop: mainWindow.isAlwaysOnTop(),
        splitEnabled: split.enabled,
        splitSecondaryId: split.secondaryId,
      };
      if (wasMaximized) mainWindow.unmaximize();
      if (split.enabled) {
        await viewManager.setSplitEnabled(false);
      }
      const display = screen.getDisplayMatching(normalBounds);
      const wa = display.workArea;
      const miniW = Math.min(420, wa.width - 24);
      const miniH = Math.min(680, wa.height - 24);
      const miniX = wa.x + wa.width - miniW - 18;
      const miniY = wa.y + Math.round((wa.height - miniH) / 2);

      isMiniMode = true;
      mainWindow.setMinimumSize(360, 500);
      mainWindow.setBounds({ x: miniX, y: miniY, width: miniW, height: miniH });
      mainWindow.setAlwaysOnTop(true);
      viewManager.emitSnapshot();
      return true;
    }

    isMiniMode = false;
    const saved = preMiniState;
    preMiniState = null;
    mainWindow.setMinimumSize(960, 620);
    if (saved) {
      mainWindow.setAlwaysOnTop(saved.alwaysOnTop);
      mainWindow.setBounds(saved.bounds);
      if (saved.isMaximized) mainWindow.maximize();
      if (saved.splitEnabled) {
        await viewManager.setSplitEnabled(true, saved.splitSecondaryId);
      }
    } else {
      mainWindow.setAlwaysOnTop(false);
      mainWindow.setSize(1320, 840);
    }
    viewManager.emitSnapshot();
    return false;
  });
  ipcMain.handle('theater:extract-reply', (_e, accountId: string) =>
    viewManager.theaterExtractLastReply(accountId)
  );
  ipcMain.handle(
    'theater:extract-recent-replies',
    (_e, accountId: string, limit?: number) =>
      viewManager.theaterExtractRecentReplies(accountId, limit)
  );
  ipcMain.handle(
    'theater:send-text',
    (_e, accountId: string, text: string, autoSend: boolean) =>
      viewManager.theaterSendText(accountId, text, autoSend)
  );
  ipcMain.handle('theater:new-side-chat', (_e, accountId: string) =>
    viewManager.theaterNewSideChat(accountId)
  );
  ipcMain.handle(
    'handoff:extract-context',
    (_e, accountId: string, maxMessages?: number) =>
      viewManager.extractConversationContext(accountId, maxMessages)
  );
  ipcMain.handle('handoff:execute', (_e, req: HandoffRequest) =>
    viewManager.handoffConversation(req)
  );
  ipcMain.handle(
    'broadcast:prompt',
    (
      _e,
      targetAccountIds: string[],
      text: string,
      options?: { openNewSideChat?: boolean; splitFirstTwo?: boolean }
    ) => viewManager.broadcastPrompt(targetAccountIds, text, options)
  );
  ipcMain.handle('context-cards:add', (_e, draft: ContextCardDraft) =>
    viewManager.addContextCard(draft)
  );
  ipcMain.handle(
    'context-cards:update',
    (_e, id: string, patch: Partial<ContextCard>) =>
      viewManager.updateContextCard(id, patch)
  );
  ipcMain.handle('context-cards:delete', (_e, id: string) =>
    viewManager.deleteContextCard(id)
  );
  ipcMain.handle(
    'context-cards:inject',
    (_e, cardId: string, accountId: string, autoSend: boolean) =>
      viewManager.injectContextCard(cardId, accountId, autoSend)
  );

  ipcMain.handle('quick-ask:open', () => quickCapture?.openQuickAsk());
  ipcMain.handle('quick-ask:get-state', () => quickCapture?.getQuickAskPayload());
  ipcMain.handle('quick-ask:submit', (_e, req: QuickAskSubmitRequest) =>
    quickCapture
      ? quickCapture.submitQuickAsk(req)
      : { ok: false, error: 'Quick Ask not ready' }
  );
  ipcMain.handle('quick-ask:clear-screenshot', () =>
    quickCapture?.clearQuickAskScreenshot()
  );
  ipcMain.on('quick-ask:close', () => quickCapture?.closeQuickAsk());

  ipcMain.handle('snip:start', () => quickCapture?.startRegionScreenshot());
  ipcMain.handle('snip:get-capture', () => quickCapture?.getSnipCapture() ?? null);
  ipcMain.handle('snip:submit', (_e, rect: SnipRect) =>
    quickCapture?.submitSnipRect(rect)
  );
  ipcMain.on('snip:cancel', () => quickCapture?.cancelSnip());

  ipcMain.handle('webdav:save-config', (_e, input: WebDavUpdateInput) => {
    if (input.url.trim()) {
      try {
        const parsed = new URL(input.url.trim());
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          return {
            ok: false,
            error: 'A URL precisa começar com http:// ou https://',
          };
        }
      } catch {
        return {
          ok: false,
          error: 'URL do WebDAV inválida',
        };
      }
    }
    store.updateSettings({
      webdavUrl: input.url.trim(),
      webdavUsername: input.username.trim(),
    });
    store.setWebDavSecrets({
      password: input.password !== undefined ? input.password : undefined,
      passphrase: input.passphrase !== undefined ? input.passphrase : undefined,
    });
    viewManager.emitSnapshot();
    return { ok: true };
  });

  ipcMain.handle('webdav:test', (_e, input?: WebDavUpdateInput) => {
    const savedSettings = store.getSettings();
    const savedSecrets = store.getWebDavSecrets();
    const url = (input?.url ?? savedSettings.webdavUrl).trim();
    const username = (input?.username ?? savedSettings.webdavUsername).trim();
    const password = input?.password ? input.password : savedSecrets.password;
    if (!url) {
      return {
        ok: false,
        error: 'Preencha a URL do WebDAV primeiro',
      };
    }
    return testWebDav(url, username, password);
  });

  ipcMain.handle('webdav:push', async () => {
    const s = store.getSettings();
    const secrets = store.getWebDavSecrets();
    if (!s.webdavUrl.trim()) {
      return { ok: false, error: 'Configure a URL do WebDAV primeiro' };
    }
    const all = store.getAll();
    const res = await pushWebDav(
      s.webdavUrl,
      s.webdavUsername,
      secrets.password,
      secrets.passphrase,
      {
        version: 1,
        accounts: all.accounts,
        extensions: all.extensions ?? [],
        contextCards: all.contextCards ?? [],
        settings: extractPortableSettings(all.settings),
        exportedAt: Date.now(),
      }
    );
    if (res.ok && res.syncedAt) {
      store.updateSettings({ webdavLastSyncAt: res.syncedAt });
      viewManager.emitSnapshot();
    }
    return res;
  });

  ipcMain.handle('webdav:pull', async () => {
    const s = store.getSettings();
    const secrets = store.getWebDavSecrets();
    if (!s.webdavUrl.trim()) {
      return { ok: false, error: 'Configure a URL do WebDAV primeiro' };
    }
    const res = await pullWebDav(
      s.webdavUrl,
      s.webdavUsername,
      secrets.password,
      secrets.passphrase
    );
    if (!res.ok || !res.bundle) {
      return { ok: false, error: res.error };
    }
    const all = store.getAll();
    const { merged, counts } = mergeSyncBundle(
      {
        version: 1,
        accounts: all.accounts,
        extensions: all.extensions ?? [],
        contextCards: all.contextCards ?? [],
        settings: extractPortableSettings(all.settings),
        exportedAt: Date.now(),
      },
      res.bundle
    );
    await viewManager.applyMergedSync(
      merged.accounts,
      merged.extensions,
      merged.contextCards,
      { ...merged.settings, webdavLastSyncAt: Date.now() }
    );
    return {
      ok: true,
      accountsMerged: counts.accounts,
      extensionsMerged: counts.extensions,
      cardsMerged: counts.cards,
    };
  });
  ipcMain.handle('extensions:add', (_e, draft: SharedExtensionDraft) =>
    viewManager.addExtension(draft)
  );
  ipcMain.handle(
    'extensions:update',
    (_e, id: string, patch: Partial<SharedExtension>) =>
      viewManager.updateExtension(id, patch)
  );
  ipcMain.handle('extensions:delete', (_e, id: string) =>
    viewManager.deleteExtension(id)
  );
  ipcMain.handle('extensions:audit', (_e, accountId: string) =>
    viewManager.auditAccountExtensions(accountId)
  );
  ipcMain.handle('extensions:import-reply', (_e, accountId: string) =>
    viewManager.importExtensionsFromReply(accountId)
  );
  ipcMain.handle(
    'extensions:sync',
    (_e, extensionId: string, targetAccountId: string) =>
      viewManager.syncExtensionToAccount(extensionId, targetAccountId)
  );
  ipcMain.handle(
    'extensions:sync-all',
    (_e, targetAccountId: string, kind?: 'all' | 'mcp' | 'skill') =>
      viewManager.syncAllExtensionsToAccount(targetAccountId, kind)
  );
  ipcMain.handle('account:popout', (_e, accountId: string) =>
    viewManager.popOutAccount(accountId)
  );
  ipcMain.handle(
    'account:set-cooldown',
    (_e, accountId: string, minutes: number | null, label?: string) =>
      viewManager.setAccountCooldown(accountId, minutes, label)
  );

  ipcMain.handle('proxy:test', (_e, proxyUrl: string) => testProxy(proxyUrl));

  ipcMain.handle('privacy:set-pin', (_e, pin: string) => {
    const clean = pin.trim();
    if (!clean) return;
    store.updateSettings({ pinHash: hashPin(clean) });
    viewManager.emitSnapshot();
  });
  ipcMain.handle('privacy:clear-pin', () => {
    isLocked = false;
    store.updateSettings({ pinHash: '' });
    viewManager.setOverlayVisible(false);
    viewManager.emitSnapshot();
  });
  ipcMain.on('privacy:lock', () => lockMainApp());
  ipcMain.handle('privacy:unlock', (_e, pin: string) => {
    const ok = verifyPin(pin.trim(), store.getSettings().pinHash);
    if (ok) {
      isLocked = false;
      viewManager.setOverlayVisible(false);
      viewManager.emitSnapshot();
    }
    return ok;
  });

  ipcMain.handle('env:backup', () =>
    mainWindow ? backupEnvironment(mainWindow) : { ok: false, error: 'Janela ainda não está pronta' }
  );
  ipcMain.handle('env:restore', () =>
    mainWindow ? restoreEnvironment(mainWindow) : { ok: false, error: 'Janela ainda não está pronta' }
  );

  ipcMain.on('nav:back', (_e, accountId?: string) => viewManager.goBack(accountId));
  ipcMain.on('nav:forward', (_e, accountId?: string) => viewManager.goForward(accountId));
  ipcMain.on('nav:reload', (_e, accountId?: string, ignoreCache?: boolean) =>
    viewManager.reload(accountId, Boolean(ignoreCache))
  );
  ipcMain.on('nav:goto', (_e, url: string, accountId?: string) =>
    viewManager.navigate(url, accountId)
  );
  ipcMain.on('view:zoom', (_e, mode: 'in' | 'out' | 'reset', accountId?: string) =>
    viewManager.setZoom(mode, accountId)
  );
  ipcMain.on('view:toggle-mute', (_e, accountId?: string) =>
    viewManager.toggleMute(accountId)
  );
  ipcMain.on('view:devtools', (_e, accountId?: string) =>
    viewManager.openDevTools(accountId)
  );

  ipcMain.on(
    'view:find',
    (_e, text: string, options?: { forward?: boolean; findNext?: boolean }) =>
      viewManager.findInPage(text, options)
  );
  ipcMain.on('view:stop-find', () => viewManager.stopFindInPage());

  ipcMain.handle('settings:update', async (_e, patch: Partial<AppSettings>) => {
    const prev = store.getSettings();
    const next = store.updateSettings(patch);

    const shortcutsChanged =
      (typeof patch.globalShortcut === 'string' && patch.globalShortcut !== prev.globalShortcut) ||
      (typeof patch.quickAskShortcut === 'string' && patch.quickAskShortcut !== prev.quickAskShortcut) ||
      (typeof patch.screenshotShortcut === 'string' && patch.screenshotShortcut !== prev.screenshotShortcut);

    if (shortcutsChanged) {
      const res = registerAllGlobalShortcuts(next);
      if (!res.ok) {
        store.updateSettings({
          globalShortcut: prev.globalShortcut,
          quickAskShortcut: prev.quickAskShortcut,
          screenshotShortcut: prev.screenshotShortcut,
        });
        registerAllGlobalShortcuts(prev);
        viewManager.emitSnapshot();
        return {
          ok: false,
          error: res.error,
        };
      }
    }

    if (typeof patch.enableMica === 'boolean' && mainWindow && !mainWindow.isDestroyed()) {
      micaActive = applyMicaToWindow(mainWindow, patch.enableMica);
    }

    await viewManager.applyGlobalSettings(prev, next);
    return { ok: true };
  });

  ipcMain.handle('config:export', () => store.exportConfig());
  ipcMain.handle('config:import', (_e, jsonText: string) => {
    const res = store.importConfig(jsonText);
    if (res.ok) {
      const nextActive = store.getAll().activeAccountId;
      if (nextActive) {
        void viewManager.activateAccount(nextActive);
      } else {
        viewManager.emitSnapshot();
      }
    }
    return res;
  });

  ipcMain.handle('update:get-state', () => updateService.getState());
  ipcMain.handle('update:check', () => updateService.checkForUpdates(false));
  ipcMain.handle('update:download', () => updateService.downloadUpdate());
  ipcMain.on('update:install', () => updateService.installUpdate());
  ipcMain.on('update:open-releases', (_e, url?: string) =>
    updateService.openReleasesPage(url)
  );

  ipcMain.on('context:account', (_e, accountId: string) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      showAccountContextMenu(mainWindow, store, viewManager, accountId);
    }
  });

  ipcMain.on('download:open', (_e, savePath: string) => {
    if (savePath) void shell.openPath(savePath);
  });
  ipcMain.on('download:show', (_e, savePath: string) => {
    if (savePath) shell.showItemInFolder(savePath);
  });

  ipcMain.on('window:minimize', () => mainWindow?.minimize());
  ipcMain.on('window:toggle-maximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.on('window:close', () => mainWindow?.close());
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    registerIpcHandlers();
    createWindow();
  });

  app.on('before-quit', () => {
    isQuitting = true;
    globalShortcut.unregisterAll();
    if (idleLockTimer) {
      clearInterval(idleLockTimer);
      idleLockTimer = null;
    }
    store?.flushSync();
    updateService?.dispose();
    quickCapture?.dispose();
    viewManager?.dispose();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
