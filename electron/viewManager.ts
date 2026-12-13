import {
  BrowserWindow,
  type NativeImage,
  Notification,
  WebContentsView,
  app,
  nativeTheme,
  session,
  shell,
} from 'electron';
import crypto from 'node:crypto';
import type {
  AcceleratorCommand,
  Account,
  AccountDraft,
  AccountRuntimeState,
  AccountTab,
  AppSettings,
  AppSnapshot,
  BroadcastResult,
  BroadcastTargetResult,
  ContextCard,
  ContextCardDraft,
  DownloadItem,
  HandoffContextResult,
  HandoffRequest,
  QuickAskSubmitRequest,
  SharedExtension,
  SharedExtensionDraft,
  StageBounds,
} from '../src/types';
import {
  type AccountActivityTracker,
  createActivityTracker,
  evaluateActivityStep,
  probeAccountActivity,
} from './activityMonitor';
import { extractAccentFromDataUrl } from './colorExtract';
import {
  AUDIT_EXTENSIONS_PROMPT,
  buildBatchSyncPrompt,
  buildSyncPrompt,
  parseAuditReply,
} from './extensions';
import { showWebContextMenu } from './menu';
import { extractAndSyncProfile, isMuseHost } from './profileSync';
import { ConfigStore } from './store';
import {
  clickNewSideChat,
  extractLastAssistantReply,
  extractRecentAssistantReplies,
  extractRecentConversation,
  injectMessageUniversal,
  injectTheaterMessage,
  pasteImageIntoComposer,
  sendComposerSubmit,
  waitForComposerReady,
} from './theater';
import { configureSessionUserAgent, resolveUserAgentForUrl } from './userAgent';

interface TabInstance {
  id: string;
  view: WebContentsView;
  title: string;
  url: string;
  loading: boolean;
  hadAuthenticatedPage: boolean;
  lastBounds?: StageBounds;
  lastVisible?: boolean;
  lastThrottling?: boolean;
}

interface AccountTabGroup {
  tabs: TabInstance[];
  activeTabId: string;
}

function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return 'https://muse.ai';
  if (/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed)) return trimmed;
  if (trimmed.includes('.') && !trimmed.includes(' ')) {
    return `https://${trimmed}`;
  }
  return `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
}

function isLoginPageUrl(url: string): boolean {
  return /\/(login|signin|sign-in|auth\/login|passport)\b/i.test(url);
}

function isPlaceholderAccountName(name: string): boolean {
  const t = name.trim();
  return (
    /^(Muse\s+\d+|主力号|备用号|新\s*Muse\s*账号|整理邮件|conta\s*principal|conta\s*reserva|nova\s*conta\s*Muse|organizar\s*e-?mails)$/i.test(t) ||
    /^Muse[，,\-\s]/i.test(t) ||
    /助你办妥/i.test(t)
  );
}

export class ViewManager {
  private mainWindow: BrowserWindow;
  private store: ConfigStore;
  private accountTabs = new Map<string, AccountTabGroup>();
  private runtime = new Map<string, AccountRuntimeState>();
  private registeredSessions = new Set<string>();
  private appliedProxies = new Map<string, string>();
  private profileSyncTimers = new Map<string, NodeJS.Timeout[]>();
  private syncingProfiles = new Set<string>();
  private prewarmTimers: NodeJS.Timeout[] = [];
  private prewarmTriggered = false;
  private popoutWindows = new Set<BrowserWindow>();
  private stageBounds: StageBounds = { x: 0, y: 0, width: 0, height: 0 };
  private overlayVisible = false;
  private hibernateTimer: NodeJS.Timeout | null = null;
  private metricsTimer: NodeJS.Timeout | null = null;
  private cooldownTimer: NodeJS.Timeout | null = null;
  private profilePollTimer: NodeJS.Timeout | null = null;
  private profilePollTick = 0;
  private activityPollTimer: NodeJS.Timeout | null = null;
  private activityTick = 0;
  private activityTrackers = new Map<string, AccountActivityTracker>();
  private probingActivity = new Set<string>();
  private snapshotScheduled = false;
  private isDisposed = false;
  private lastTraySignature = '';
  private onStateChanged?: () => void;
  private getWindowFlags: () => {
    isAlwaysOnTop: boolean;
    isLocked: boolean;
    micaActive: boolean;
    isMiniMode: boolean;
  };

  constructor(
    mainWindow: BrowserWindow,
    store: ConfigStore,
    getWindowFlags: () => {
      isAlwaysOnTop: boolean;
      isLocked: boolean;
      micaActive: boolean;
      isMiniMode: boolean;
    },
    onStateChanged?: () => void
  ) {
    this.mainWindow = mainWindow;
    this.store = store;
    this.getWindowFlags = getWindowFlags;
    this.onStateChanged = onStateChanged;

    for (const acct of this.store.getAccounts()) {
      this.runtime.set(acct.id, this.createDefaultRuntime(acct));
      if (acct.avatarUrl && (!acct.accentHexLight || !acct.accentHexDark)) {
        const extracted = extractAccentFromDataUrl(acct.avatarUrl);
        if (extracted) {
          this.store.updateAccount(acct.id, {
            accentHexLight: extracted.lightHex,
            accentHexDark: extracted.darkHex,
          });
        }
      }
    }

    this.hibernateTimer = setInterval(() => this.runAutoHibernate(), 60_000);
    this.metricsTimer = setInterval(() => this.refreshMemoryMetrics(), 15_000);
    this.cooldownTimer = setInterval(() => this.checkCooldowns(), 15_000);
    this.profilePollTimer = setInterval(() => this.pollVisibleAccountProfiles(), 45_000);
    this.activityPollTimer = setInterval(() => void this.pollAccountActivity(), 2500);
    this.mainWindow.on('focus', () => {
      let cleared = false;
      for (const id of this.getVisibleIds()) {
        const rt = this.runtime.get(id);
        if (rt && rt.hasUnread) {
          rt.hasUnread = false;
          cleared = true;
        }
      }
      if (cleared) this.emitSnapshot();
    });
    nativeTheme.on('updated', () => {
      this.syncAllViewBackgrounds();
      this.emitSnapshot();
    });
  }

  private getResolvedBgColor(): string {
    const theme = this.store.getSettings().theme;
    const isDark =
      theme === 'system' ? nativeTheme.shouldUseDarkColors : theme === 'dark';
    return isDark ? '#150e07' : '#fbf6ec';
  }

  private syncAllViewBackgrounds(): void {
    const bg = this.getResolvedBgColor();
    for (const group of this.accountTabs.values()) {
      for (const tab of group.tabs) {
        try {
          tab.view.setBackgroundColor(bg);
        } catch {
          // Ignore view background errors during shutdown
        }
      }
    }
  }

  private focusActiveWebContents(): void {
    if (
      this.isDisposed ||
      this.overlayVisible ||
      this.mainWindow.isDestroyed() ||
      !this.mainWindow.isFocused()
    ) {
      return;
    }
    const focusedId = this.getFocusedAccountId();
    if (!focusedId) return;
    const activeTab = this.getActiveTab(focusedId);
    if (activeTab && !activeTab.view.webContents.isDestroyed()) {
      try {
        activeTab.view.webContents.focus();
      } catch {
        // Ignore focus errors
      }
    }
  }

  private createDefaultRuntime(account: Account): AccountRuntimeState {
    return {
      status: 'sleeping',
      currentUrl: account.url,
      pageTitle: account.name,
      canGoBack: false,
      canGoForward: false,
      hasUnread: false,
      isGenerating: false,
      lastActiveAt: Date.now(),
      tabs: [],
      activeTabId: null,
      authExpired: false,
    };
  }

  private getPartition(accountId: string): string {
    return `persist:muse-acct-${accountId}`;
  }

  private getOrInitRuntime(account: Account): AccountRuntimeState {
    let rt = this.runtime.get(account.id);
    if (!rt) {
      rt = this.createDefaultRuntime(account);
      this.runtime.set(account.id, rt);
    }
    return rt;
  }

  private syncTabListToRuntime(accountId: string): void {
    const rt = this.runtime.get(accountId);
    const group = this.accountTabs.get(accountId);
    if (!rt) return;
    if (!group) {
      rt.tabs = [];
      rt.activeTabId = null;
      return;
    }
    const serialized: AccountTab[] = group.tabs.map((t) => ({
      id: t.id,
      title: t.title,
      url: t.url,
      loading: t.loading,
    }));
    rt.tabs = serialized;
    rt.activeTabId = group.activeTabId;
  }

  private getActiveTab(accountId: string): TabInstance | null {
    const group = this.accountTabs.get(accountId);
    if (!group || group.tabs.length === 0) return null;
    return group.tabs.find((t) => t.id === group.activeTabId) ?? group.tabs[0];
  }

  private isAccountVisible(accountId: string): boolean {
    if (this.overlayVisible) return false;
    const split = this.store.getSplit();
    if (split.enabled) {
      return split.primaryId === accountId || split.secondaryId === accountId;
    }
    return this.store.getAll().activeAccountId === accountId;
  }

  private getVisibleIds(): string[] {
    const split = this.store.getSplit();
    if (split.enabled) {
      const ids: string[] = [];
      if (split.primaryId) ids.push(split.primaryId);
      if (split.secondaryId && split.secondaryId !== split.primaryId) {
        ids.push(split.secondaryId);
      }
      return ids;
    }
    const active = this.store.getAll().activeAccountId;
    return active ? [active] : [];
  }

  public getFocusedAccountId(): string | null {
    const split = this.store.getSplit();
    if (split.enabled) {
      return split.focusedPane === 'secondary' && split.secondaryId
        ? split.secondaryId
        : split.primaryId;
    }
    return this.store.getAll().activeAccountId;
  }

  private async applyProxyForAccount(account: Account): Promise<void> {
    const partition = this.getPartition(account.id);
    const effectiveProxy =
      account.proxyUrl.trim() || this.store.getSettings().globalProxyUrl.trim();
    if (this.appliedProxies.get(partition) === effectiveProxy) {
      return;
    }
    this.appliedProxies.set(partition, effectiveProxy);
    const ses = session.fromPartition(partition);
    if (effectiveProxy) {
      await ses.setProxy({ proxyRules: effectiveProxy });
    } else {
      await ses.setProxy({ mode: 'system' });
    }
  }

  private ensureSessionSetup(accountId: string): void {
    const partition = this.getPartition(accountId);
    const ses = session.fromPartition(partition);
    configureSessionUserAgent(ses, () => this.store.getAccount(accountId));
    if (this.registeredSessions.has(partition)) return;
    this.registeredSessions.add(partition);
    ses.on('will-download', (_event, item) => {
      const id = crypto.randomUUID();
      const sendUpdate = (state: DownloadItem['state']) => {
        if (this.mainWindow.isDestroyed()) return;
        const payload: DownloadItem = {
          id,
          accountId,
          filename: item.getFilename(),
          savePath: item.getSavePath(),
          receivedBytes: item.getReceivedBytes(),
          totalBytes: item.getTotalBytes(),
          state,
        };
        this.mainWindow.webContents.send('download:updated', payload);
      };

      item.on('updated', (_ev, state) => {
        sendUpdate(state === 'interrupted' ? 'interrupted' : 'progressing');
      });

      item.once('done', (_ev, state) => {
        sendUpdate(
          state === 'completed'
            ? 'completed'
            : state === 'cancelled'
              ? 'cancelled'
              : 'interrupted'
        );
      });
    });
  }

  private attachInputShortcuts(wc: Electron.WebContents, accountId: string): void {
    wc.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return;
      const isCtrl = (input.control || input.meta) && !input.alt;
      if (!isCtrl) return;

      const sendAccel = (cmd: AcceleratorCommand) => {
        event.preventDefault();
        if (!this.mainWindow.isDestroyed()) {
          this.mainWindow.webContents.send('app:accelerator', cmd);
        }
      };

      if (/^[1-9]$/.test(input.key) && !input.shift) {
        sendAccel({ type: 'switch-index', index: Number(input.key) - 1 });
        return;
      }

      const lower = input.key.toLowerCase();
      if (input.key === 'Tab') {
        sendAccel({ type: 'cycle-account', delta: input.shift ? -1 : 1 });
      } else if (lower === 'b' && input.shift) {
        sendAccel({ type: 'toggle-broadcast' });
      } else if (lower === 'h' && input.shift) {
        sendAccel({ type: 'open-handoff' });
      } else if (lower === 'k' && !input.shift) {
        sendAccel({ type: 'command-palette' });
      } else if (lower === 'f' && !input.shift) {
        sendAccel({ type: 'find' });
      } else if (lower === 't' && !input.shift) {
        sendAccel({ type: 'new-tab' });
      } else if (lower === 'w' && !input.shift) {
        sendAccel({ type: 'close-tab' });
      } else if (lower === 'l' && !input.shift) {
        sendAccel({ type: 'lock-app' });
      } else if (lower === 'm' && !input.shift) {
        sendAccel({ type: 'toggle-mini' });
      } else if (input.key === '\\' && !input.shift) {
        sendAccel({ type: 'toggle-split' });
      } else if (lower === 'r' && !input.shift) {
        event.preventDefault();
        this.reload(accountId, false);
      } else if (input.key === '=' || input.key === '+') {
        event.preventDefault();
        this.setZoom('in', accountId);
      } else if (input.key === '-') {
        event.preventDefault();
        this.setZoom('out', accountId);
      } else if (input.key === '0' && !input.shift) {
        event.preventDefault();
        this.setZoom('reset', accountId);
      } else if (lower === 'n' && !input.shift) {
        sendAccel({ type: 'new-account' });
      } else if (input.key === ',' && !input.shift) {
        sendAccel({ type: 'open-settings' });
      }
    });
  }

  private configurePopupRouting(
    wc: Electron.WebContents,
    partition: string,
    ownerWindow: BrowserWindow,
    accountId: string
  ): void {
    wc.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('mailto:') || url.startsWith('tel:')) {
        void shell.openExternal(url);
        return { action: 'deny' };
      }
      const isAuthLike =
        /oauth|login|signin|auth|accounts\.google|facebook|appleid|weixin|dingtalk|feishu/i.test(
          url
        );
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: isAuthLike ? 540 : 1120,
          height: isAuthLike ? 720 : 780,
          autoHideMenuBar: true,
          parent: ownerWindow,
          webPreferences: {
            partition,
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
          },
        },
      };
    });

    wc.on('did-create-window', (popupWindow, details) => {
      popupWindow.setMenuBarVisibility(false);
      const popWc = popupWindow.webContents;
      const acct = this.store.getAccount(accountId);
      popWc.setUserAgent(resolveUserAgentForUrl(acct, details.url));
      const syncPopUa = (_e: Electron.Event, navUrl: string) => {
        if (!popWc.isDestroyed()) {
          popWc.setUserAgent(
            resolveUserAgentForUrl(this.store.getAccount(accountId), navUrl)
          );
        }
      };
      popWc.on('will-navigate', syncPopUa);
      popWc.on('will-redirect', syncPopUa);
      this.configurePopupRouting(popWc, partition, popupWindow, accountId);
    });
  }

  private async spawnTabView(account: Account, targetUrl: string): Promise<TabInstance> {
    const partition = this.getPartition(account.id);
    this.ensureSessionSetup(account.id);
    await this.applyProxyForAccount(account);

    const view = new WebContentsView({
      webPreferences: {
        partition,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: true,
      },
    });
    try {
      view.setBackgroundColor(this.getResolvedBgColor());
    } catch {
      // Ignore if unsupported
    }

    const normalizedTarget = normalizeUrl(targetUrl);
    const tab: TabInstance = {
      id: crypto.randomUUID(),
      view,
      title: account.name,
      url: normalizedTarget,
      loading: true,
      hadAuthenticatedPage: false,
    };

    const wc = view.webContents;
    wc.setUserAgent(resolveUserAgentForUrl(account, normalizedTarget));
    const syncNavUa = (_e: Electron.Event, navUrl: string) => {
      if (!wc.isDestroyed()) {
        wc.setUserAgent(
          resolveUserAgentForUrl(this.store.getAccount(account.id), navUrl)
        );
      }
    };
    wc.on('will-navigate', syncNavUa);
    wc.on('will-redirect', syncNavUa);
    wc.setAudioMuted(account.muted);
    wc.setZoomFactor(account.zoomFactor || 1);
    wc.setBackgroundThrottling(!this.isAccountVisible(account.id));

    this.configurePopupRouting(wc, partition, this.mainWindow, account.id);
    this.attachInputShortcuts(wc, account.id);

    wc.on('context-menu', (_e, params) => {
      if (!this.mainWindow.isDestroyed()) {
        showWebContextMenu(this.mainWindow, this, account.id, wc, params, true);
      }
    });

    const isActiveTab = () => this.getActiveTab(account.id)?.id === tab.id;

    const syncNav = () => {
      if (wc.isDestroyed()) return;
      const currentUrl = wc.getURL() || tab.url;
      tab.url = currentUrl;

      const rt = this.runtime.get(account.id);
      if (!rt) return;

      if (currentUrl.startsWith('http')) {
        if (isLoginPageUrl(currentUrl)) {
          if (tab.hadAuthenticatedPage) {
            rt.authExpired = true;
          }
        } else {
          tab.hadAuthenticatedPage = true;
          rt.authExpired = false;
          if (isActiveTab()) {
            this.scheduleProfileSync(account.id);
          }
        }
      }

      if (isActiveTab()) {
        rt.currentUrl = currentUrl;
        rt.canGoBack = wc.navigationHistory.canGoBack();
        rt.canGoForward = wc.navigationHistory.canGoForward();
      }
      this.syncTabListToRuntime(account.id);
      this.emitSnapshot();
    };

    wc.on('did-start-loading', () => {
      tab.loading = true;
      this.activityTrackers.delete(account.id);
      const rt = this.runtime.get(account.id);
      if (rt && isActiveTab()) {
        rt.status = 'loading';
        rt.isGenerating = false;
        rt.errorMessage = undefined;
      }
      this.syncTabListToRuntime(account.id);
      this.emitSnapshot();
    });

    wc.on('did-stop-loading', () => {
      tab.loading = false;
      const tracker = this.activityTrackers.get(account.id);
      const keepWarm = Boolean(
        tracker?.wasGenerating || (tracker && Date.now() < tracker.watchBoostUntil)
      );
      wc.setBackgroundThrottling(!this.isAccountVisible(account.id) && !keepWarm);
      const rt = this.runtime.get(account.id);
      if (rt && isActiveTab() && rt.status !== 'error') {
        rt.status = 'active';
      }
      wc.setZoomFactor(this.store.getAccount(account.id)?.zoomFactor || 1);
      syncNav();
      if (isActiveTab()) {
        this.scheduleProfileSync(account.id);
      }
    });

    wc.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame || errorCode === -3) return;
      tab.loading = false;
      const rt = this.runtime.get(account.id);
      if (rt && isActiveTab()) {
        rt.status = 'error';
        rt.errorMessage = `${errorDescription} (${errorCode}) · ${validatedURL}`;
      }
      this.syncTabListToRuntime(account.id);
      this.emitSnapshot();
    });

    wc.on('did-navigate', () => {
      this.activityTrackers.delete(account.id);
      syncNav();
    });
    wc.on('did-navigate-in-page', () => syncNav());

    wc.on('page-title-updated', (_event, title) => {
      const changed = tab.title !== title;
      tab.title = title || account.name;
      const rt = this.runtime.get(account.id);
      if (rt && isActiveTab()) {
        rt.pageTitle = tab.title;
      }
      if (
        changed &&
        tab.hadAuthenticatedPage &&
        !tab.loading &&
        !this.isAccountVisible(account.id) &&
        !this.store.getSettings().muteNotifications
      ) {
        if (rt) rt.hasUnread = true;
      }
      this.syncTabListToRuntime(account.id);
      this.emitSnapshot();
    });

    wc.on('focus', () => {
      const split = this.store.getSplit();
      if (split.enabled) {
        if (split.primaryId === account.id && split.focusedPane !== 'primary') {
          this.store.updateSplit({ focusedPane: 'primary' });
          this.emitSnapshot();
        } else if (split.secondaryId === account.id && split.focusedPane !== 'secondary') {
          this.store.updateSplit({ focusedPane: 'secondary' });
          this.emitSnapshot();
        }
      }
    });

    wc.on('found-in-page', (_event, result) => {
      if (!this.mainWindow.isDestroyed()) {
        this.mainWindow.webContents.send('find:result', {
          activeMatchOrdinal: result.activeMatchOrdinal,
          matches: result.matches,
        });
      }
    });

    view.setVisible(false);
    this.mainWindow.contentView.addChildView(view);
    void wc.loadURL(tab.url);
    return tab;
  }

  private async ensureAccountHasTab(account: Account): Promise<TabInstance> {
    const existingGroup = this.accountTabs.get(account.id);
    if (existingGroup && existingGroup.tabs.length > 0) {
      return (
        existingGroup.tabs.find((t) => t.id === existingGroup.activeTabId) ??
        existingGroup.tabs[0]
      );
    }

    const rt = this.getOrInitRuntime(account);
    rt.status = 'loading';
    rt.errorMessage = undefined;
    rt.lastActiveAt = Date.now();

    const firstTab = await this.spawnTabView(account, account.url);
    this.accountTabs.set(account.id, {
      tabs: [firstTab],
      activeTabId: firstTab.id,
    });
    this.syncTabListToRuntime(account.id);
    this.emitSnapshot();
    return firstTab;
  }

  public schedulePrewarm(): void {
    if (this.prewarmTriggered || !this.store.getSettings().preloadAccounts) return;
    this.prewarmTriggered = true;

    const allAccounts = this.store.getAccounts();
    const maxActive = this.store.getSettings().maxActiveAccounts;
    const cap =
      maxActive > 0
        ? Math.max(0, maxActive - 1)
        : allAccounts.length >= 4
          ? 1
          : 2;
    const maxPrewarm = Math.min(allAccounts.length >= 4 ? 1 : 2, cap);
    if (maxPrewarm <= 0) return;

    const activeId = this.store.getAll().activeAccountId;
    const candidates = allAccounts
      .filter((a) => a.id !== activeId && !this.accountTabs.has(a.id))
      .slice(0, maxPrewarm);

    candidates.forEach((acct, idx) => {
      const timer = setTimeout(() => {
        if (this.mainWindow.isDestroyed()) return;
        if (!this.store.getSettings().preloadAccounts) return;
        if (!this.accountTabs.has(acct.id)) {
          void this.ensureAccountHasTab(acct);
        }
      }, 3500 + idx * 1200);
      this.prewarmTimers.push(timer);
    });
  }

  private clearProfileSyncTimers(accountId: string): void {
    const timers = this.profileSyncTimers.get(accountId);
    if (timers) {
      for (const t of timers) clearTimeout(t);
      this.profileSyncTimers.delete(accountId);
    }
  }

  private scheduleProfileSync(accountId: string): void {
    this.clearProfileSyncTimers(accountId);
    const t1 = setTimeout(() => void this.syncAccountProfile(accountId, false), 2200);
    const t2 = setTimeout(() => void this.syncAccountProfile(accountId, false), 6500);
    this.profileSyncTimers.set(accountId, [t1, t2]);
  }

  private pollVisibleAccountProfiles(): void {
    if (
      this.mainWindow.isDestroyed() ||
      !this.mainWindow.isVisible() ||
      this.mainWindow.isMinimized()
    ) {
      return;
    }
    this.profilePollTick += 1;
    for (const id of this.getVisibleIds()) {
      const acct = this.store.getAccount(id);
      if (!acct) continue;
      if (acct.customName && acct.customAvatar) continue;
      const alreadyHasSyncedProfile =
        !isPlaceholderAccountName(acct.name) && Boolean(acct.avatarUrl);
      if (alreadyHasSyncedProfile && this.profilePollTick % 4 !== 0) continue;
      const tab = this.getActiveTab(acct.id);
      if (!tab || tab.loading || tab.view.webContents.isDestroyed()) continue;
      if (!isMuseHost(tab.url)) continue;
      void this.syncAccountProfile(acct.id, false);
    }
  }

  public async syncAccountProfile(
    accountId: string,
    force = false
  ): Promise<{ name?: string; avatarUrl?: string } | null> {
    if (this.syncingProfiles.has(accountId)) return null;
    const account = this.store.getAccount(accountId);
    if (!account) return null;
    const activeTab = this.getActiveTab(accountId);
    if (!activeTab || activeTab.view.webContents.isDestroyed()) return null;

    const currentUrl = activeTab.view.webContents.getURL() || account.url;
    if (!force && isLoginPageUrl(currentUrl)) return null;

    this.syncingProfiles.add(accountId);
    try {
      const ses = session.fromPartition(this.getPartition(accountId));
      const profile = await extractAndSyncProfile(activeTab.view.webContents, ses);
      if (!profile) return null;

      const patch: Partial<Account> = {};
      if (
        profile.name &&
        (force || !account.customName || isPlaceholderAccountName(account.name)) &&
        profile.name !== account.name
      ) {
        patch.name = profile.name;
        patch.avatarText = profile.name.slice(0, 1).toUpperCase();
        if (force) patch.customName = false;
      }

      if (
        profile.avatarUrl &&
        (force || !account.customAvatar) &&
        profile.avatarUrl !== account.avatarUrl
      ) {
        patch.avatarUrl = profile.avatarUrl;
        if (force) patch.customAvatar = false;
        const extracted = extractAccentFromDataUrl(profile.avatarUrl);
        if (extracted) {
          patch.accentHexLight = extracted.lightHex;
          patch.accentHexDark = extracted.darkHex;
        }
      }

      if (profile.scheduledTasks) {
        const prevJson = JSON.stringify(account.scheduledTasks ?? []);
        const nextJson = JSON.stringify(profile.scheduledTasks);
        if (prevJson !== nextJson) {
          patch.scheduledTasks = profile.scheduledTasks;
        }
      }

      if (Object.keys(patch).length > 0) {
        this.store.updateAccount(accountId, patch);
        this.emitSnapshot();
      }

      return profile;
    } finally {
      this.syncingProfiles.delete(accountId);
    }
  }

  public async theaterExtractLastReply(accountId: string): Promise<string | null> {
    const tab = this.getActiveTab(accountId);
    if (!tab || tab.view.webContents.isDestroyed()) return null;
    return extractLastAssistantReply(tab.view.webContents);
  }

  public async theaterExtractRecentReplies(
    accountId: string,
    limit?: number
  ): Promise<string[]> {
    const tab = this.getActiveTab(accountId);
    if (!tab || tab.view.webContents.isDestroyed()) return [];
    return extractRecentAssistantReplies(tab.view.webContents, limit ?? 5);
  }

  public async theaterSendText(
    accountId: string,
    text: string,
    autoSend: boolean
  ): Promise<boolean> {
    const tab = this.getActiveTab(accountId);
    if (!tab || tab.view.webContents.isDestroyed()) return false;
    return injectTheaterMessage(tab.view.webContents, text, autoSend);
  }

  public async theaterNewSideChat(accountId: string): Promise<boolean> {
    const tab = this.getActiveTab(accountId);
    if (!tab || tab.view.webContents.isDestroyed()) return false;
    return clickNewSideChat(tab.view.webContents);
  }

  public async extractConversationContext(
    accountId: string,
    maxMessages = 6
  ): Promise<HandoffContextResult> {
    const tab = this.getActiveTab(accountId);
    if (!tab || tab.view.webContents.isDestroyed()) {
      return { messages: [], formatted: '' };
    }
    return extractRecentConversation(tab.view.webContents, maxMessages);
  }

  public async handoffConversation(
    req: HandoffRequest
  ): Promise<{ ok: boolean; error?: string }> {

    const sourceAcct = this.store.getAccount(req.sourceAccountId);
    const targetAcct = this.store.getAccount(req.targetAccountId);
    if (!sourceAcct || !targetAcct) {
      return { ok: false, error: 'Conta de origem ou destino não encontrada' };
    }
    if (!req.text.trim()) {
      return { ok: false, error: 'O texto de transferência não pode estar vazio' };
    }

    this.overlayVisible = false;
    await this.activateAccount(req.targetAccountId);
    this.syncLayout();

    const targetTab = this.getActiveTab(req.targetAccountId);
    if (!targetTab || targetTab.view.webContents.isDestroyed()) {
      return { ok: false, error: 'A página da conta destino ainda não está pronta' };
    }

    const wc = targetTab.view.webContents;
    wc.setBackgroundThrottling(false);

    const ready = await waitForComposerReady(wc, 15_000);
    if (!ready) {
      return {
        ok: false,
        error: `A caixa de mensagem de "${targetAcct.name}" demorou pra carregar. Confira se a conta está logada e numa conversa.`, 
      };
    }

    if (req.openNewSideChat && isMuseHost(targetTab.url)) {
      await clickNewSideChat(wc);
      await new Promise((r) => setTimeout(r, 450));
      await waitForComposerReady(wc, 4000);
    }

    const ok = await injectMessageUniversal(wc, req.text, req.autoSend, true);
    if (!ok) {
      return {
        ok: false,
        error: `Não consegui escrever o texto de transferência em "${targetAcct.name}"`, 
      };
    }

    if (req.autoSend) {
      const tracker = this.activityTrackers.get(req.targetAccountId) ?? createActivityTracker();
      tracker.watchBoostUntil = Date.now() + 90_000;
      this.activityTrackers.set(req.targetAccountId, tracker);
    }

    if (req.sourceCooldownMinutes && req.sourceCooldownMinutes > 0) {
      await this.setAccountCooldown(req.sourceAccountId, req.sourceCooldownMinutes);
    }

    return { ok: true };
  }

  public async broadcastPrompt(
    targetAccountIds: string[],
    text: string,
    options?: { openNewSideChat?: boolean; splitFirstTwo?: boolean }
  ): Promise<BroadcastResult> {
    const cleanText = text.trim();
    const uniqueIds = Array.from(new Set(targetAccountIds)).filter((id) =>
      Boolean(this.store.getAccount(id))
    );

    if (!cleanText || uniqueIds.length === 0) {
      return { results: [] };
    }

    const activeFirst = this.store.getAccount(uniqueIds[0]);
    if (options?.splitFirstTwo && uniqueIds.length >= 2) {
      this.store.setActiveAccountId(uniqueIds[0]);
      this.store.updateSplit({
        enabled: true,
        primaryId: uniqueIds[0],
        secondaryId: uniqueIds[1],
        focusedPane: 'primary',
      });
    } else if (activeFirst) {
      const visible = new Set(this.getVisibleIds());
      if (!visible.has(uniqueIds[0])) {
        await this.activateAccount(uniqueIds[0]);
      }
    }

    const protectedSet = new Set(uniqueIds);
    const results: BroadcastTargetResult[] = [];

    for (const id of uniqueIds) {
      const acct = this.store.getAccount(id);
      if (!acct) {
        results.push({ accountId: id, ok: false, error: 'Conta não encontrada' });
        continue;
      }

      const rt = this.getOrInitRuntime(acct);
      rt.lastActiveAt = Date.now();
      const tab = await this.ensureAccountHasTab(acct);
      this.enforceMaxActiveAccounts(protectedSet);

      if (tab.view.webContents.isDestroyed()) {
        results.push({ accountId: id, ok: false, error: 'A página da conta foi fechada' });
        continue;
      }

      const wc = tab.view.webContents;
      const bounds = tab.view.getBounds();
      if (bounds.width === 0 || bounds.height === 0) {
        const sw = this.stageBounds.width > 40 ? this.stageBounds.width : 900;
        const sh = this.stageBounds.height > 40 ? this.stageBounds.height : 700;
        tab.view.setBounds({
          x: this.stageBounds.x,
          y: this.stageBounds.y,
          width: sw,
          height: sh,
        });
      }

      wc.setBackgroundThrottling(false);
      const tracker = this.activityTrackers.get(id) ?? createActivityTracker();
      tracker.watchBoostUntil = Date.now() + 90_000;
      this.activityTrackers.set(id, tracker);

      const ready = await waitForComposerReady(wc, 12_000);
      if (!ready) {
        results.push({
          accountId: id,
          ok: false,
          error: 'Caixa de mensagem não pronta',
        });
        continue;
      }

      if (options?.openNewSideChat && isMuseHost(tab.url)) {
        await clickNewSideChat(wc);
        await new Promise((r) => setTimeout(r, 450));
        await waitForComposerReady(wc, 4000);
      }

      const visible = this.isAccountVisible(id);
      const ok = await injectMessageUniversal(wc, cleanText, true, visible);
      results.push({
        accountId: id,
        ok,
        error: ok ? undefined : 'Falhou o envio (caixa de mensagem não encontrada)',
      });

      await new Promise((r) => setTimeout(r, 150));
    }

    this.syncLayout();
    this.emitSnapshot();
    return { results };
  }

  public addContextCard(draft: ContextCardDraft): ContextCard {
    const card = this.store.addContextCard(draft);
    this.emitSnapshot();
    return card;
  }

  public updateContextCard(id: string, patch: Partial<ContextCard>): void {
    this.store.updateContextCard(id, patch);
    this.emitSnapshot();
  }

  public deleteContextCard(id: string): void {
    this.store.deleteContextCard(id);
    this.emitSnapshot();
  }

  public async injectContextCard(
    cardId: string,
    accountId: string,
    autoSend: boolean
  ): Promise<{ ok: boolean; error?: string }> {
    const card = this.store.getContextCard(cardId);
    const acct = this.store.getAccount(accountId);
    if (!card || !acct) {
      return { ok: false, error: 'Cartão ou conta não encontrados' };
    }
    this.overlayVisible = false;
    await this.activateAccount(accountId);
    this.syncLayout();

    const tab = this.getActiveTab(accountId);
    if (!tab || tab.view.webContents.isDestroyed()) {
      return { ok: false, error: 'Conta de destino não está pronta' };
    }
    const wc = tab.view.webContents;
    wc.setBackgroundThrottling(false);
    const ready = await waitForComposerReady(wc, 12_000);
    if (!ready) {
      return { ok: false, error: 'Caixa de mensagem não está pronta' };
    }
    const ok = await injectMessageUniversal(wc, card.content, autoSend, true);
    if (ok && autoSend) {
      const tracker = this.activityTrackers.get(accountId) ?? createActivityTracker();
      tracker.watchBoostUntil = Date.now() + 90_000;
      this.activityTrackers.set(accountId, tracker);
    }
    return {
      ok,
      error: ok ? undefined : 'Falha ao injetar o cartão de contexto',
    };
  }

  public async dispatchQuickAsk(
    req: QuickAskSubmitRequest,
    screenshot: NativeImage | null
  ): Promise<{ ok: boolean; error?: string }> {
    const cleanText = req.text.trim();
    const hasShot = Boolean(req.includeScreenshot && screenshot && !screenshot.isEmpty());
    if (!cleanText && !hasShot) {
      return { ok: false, error: 'Digite um texto ou anexe uma captura de tela' };
    }

    const uniqueIds = Array.from(new Set(req.accountIds)).filter((id) =>
      Boolean(this.store.getAccount(id))
    );
    if (uniqueIds.length === 0) {
      return { ok: false, error: 'Selecione pelo menos uma conta' };
    }

    if ((hasShot || req.focusMainWindow) && !this.mainWindow.isDestroyed()) {
      if (this.mainWindow.isMinimized()) this.mainWindow.restore();
      this.mainWindow.show();
      await this.activateAccount(uniqueIds[0]);
      if (uniqueIds.length >= 2) {
        this.store.updateSplit({
          enabled: true,
          primaryId: uniqueIds[0],
          secondaryId: uniqueIds[1],
          focusedPane: 'primary',
        });
      }
      this.syncLayout();
    }

    const protectedSet = new Set(uniqueIds);
    let anyOk = false;

    for (const id of uniqueIds) {
      const acct = this.store.getAccount(id);
      if (!acct) continue;
      const rt = this.getOrInitRuntime(acct);
      rt.lastActiveAt = Date.now();
      const tab = await this.ensureAccountHasTab(acct);
      this.enforceMaxActiveAccounts(protectedSet);

      if (tab.view.webContents.isDestroyed()) continue;
      const wc = tab.view.webContents;
      const bounds = tab.view.getBounds();
      if (bounds.width === 0 || bounds.height === 0) {
        const sw = this.stageBounds.width > 40 ? this.stageBounds.width : 900;
        const sh = this.stageBounds.height > 40 ? this.stageBounds.height : 700;
        tab.view.setBounds({ x: this.stageBounds.x, y: this.stageBounds.y, width: sw, height: sh });
      }

      wc.setBackgroundThrottling(false);
      const tracker = this.activityTrackers.get(id) ?? createActivityTracker();
      tracker.watchBoostUntil = Date.now() + 90_000;
      this.activityTrackers.set(id, tracker);

      const ready = await waitForComposerReady(wc, 12_000);
      if (!ready) continue;

      const visible = this.isAccountVisible(id);
      if (hasShot && screenshot) {
        await pasteImageIntoComposer(wc, screenshot);
      }

      let ok = false;
      if (cleanText) {
        ok = await injectMessageUniversal(wc, cleanText, req.autoSend, visible);
      } else if (hasShot) {
        ok = req.autoSend ? await sendComposerSubmit(wc, visible) : true;
      }

      if (ok) anyOk = true;
      await new Promise((r) => setTimeout(r, 150));
    }

    if (req.focusMainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.show();
      this.mainWindow.focus();
    }

    this.syncLayout();
    this.emitSnapshot();
    return {
      ok: anyOk,
      error: anyOk
        ? undefined
        : 'Falha ao enviar pra(s) conta(s) de destino',
    };
  }

  public async applyMergedSync(
    accounts: Account[],
    extensions: SharedExtension[],
    contextCards: ContextCard[],
    settingsPatch: Partial<AppSettings>
  ): Promise<void> {
    this.store.replaceMergedSyncData(accounts, extensions, contextCards, settingsPatch);
    for (const acct of this.store.getAccounts()) {
      this.getOrInitRuntime(acct);
    }
    this.syncLayout();
    this.emitSnapshot();
  }

  public addExtension(draft: SharedExtensionDraft): SharedExtension {
    const ext = this.store.addExtension(draft);
    this.emitSnapshot();
    return ext;
  }

  public updateExtension(id: string, patch: Partial<SharedExtension>): void {
    this.store.updateExtension(id, patch);
    this.emitSnapshot();
  }

  public deleteExtension(id: string): void {
    this.store.deleteExtension(id);
    this.emitSnapshot();
  }

  public async auditAccountExtensions(accountId: string): Promise<boolean> {
    if (!this.getActiveTab(accountId)) {
      await this.activateAccount(accountId);
    }
    const tab = this.getActiveTab(accountId);
    if (!tab || tab.view.webContents.isDestroyed()) return false;
    return injectTheaterMessage(tab.view.webContents, AUDIT_EXTENSIONS_PROMPT, true);
  }

  public async importExtensionsFromReply(
    accountId: string
  ): Promise<{ ok: boolean; imported: number; error?: string }> {
    const tab = this.getActiveTab(accountId);
    if (!tab || tab.view.webContents.isDestroyed()) {
      return { ok: false, imported: 0, error: 'A conta de destino ainda não carregou ou está hibernando' };
    }
    const reply = await extractLastAssistantReply(tab.view.webContents, 12000);
    if (!reply) {
      return { ok: false, imported: 0, error: 'Não consegui capturar a resposta do inventário; confirme se o Muse já terminou de responder' };
    }
    const items = parseAuditReply(reply, accountId);
    if (items.length === 0) {
      return {
        ok: false,
        imported: 0,
        error: 'Não achei dados JSON válidos de Skill ou MCP na resposta',
      };
    }
    const count = this.store.upsertExtensionsFromAudit(accountId, items);
    this.emitSnapshot();
    return { ok: true, imported: count };
  }

  public async syncExtensionToAccount(
    extensionId: string,
    targetAccountId: string
  ): Promise<{ ok: boolean; error?: string }> {
    const ext = this.store.getExtension(extensionId);
    if (!ext) return { ok: false, error: 'Registro de extensão não encontrado' };
    if (!this.getActiveTab(targetAccountId)) {
      await this.activateAccount(targetAccountId);
    }
    const tab = this.getActiveTab(targetAccountId);
    if (!tab || tab.view.webContents.isDestroyed()) {
      return { ok: false, error: 'A janela da conta de destino ainda não está pronta' };
    }
    const ok = await injectTheaterMessage(
      tab.view.webContents,
      buildSyncPrompt(ext),
      true
    );
    if (!ok) {
      return { ok: false, error: 'Não achei a caixa de mensagem da conta de destino; abra a conversa primeiro' };
    }
    this.store.updateExtension(ext.id, {
      installedAccountIds: Array.from(
        new Set([...ext.installedAccountIds, targetAccountId])
      ),
    });
    this.emitSnapshot();
    return { ok: true };
  }

  public async syncAllExtensionsToAccount(
    targetAccountId: string,
    kind: 'all' | 'mcp' | 'skill' = 'all'
  ): Promise<{ ok: boolean; count: number; error?: string }> {
    const pending = this.store.getExtensions().filter((ext) => {
      if (kind !== 'all' && ext.kind !== kind) return false;
      if (ext.installedAccountIds.includes(targetAccountId)) return false;
      return true;
    });
    if (pending.length === 0) {
      return {
        ok: false,
        count: 0,
        error: 'Esta conta já tem todos os itens da lista atual',
      };
    }

    if (!this.getActiveTab(targetAccountId)) {
      await this.activateAccount(targetAccountId);
    }
    const tab = this.getActiveTab(targetAccountId);
    if (!tab || tab.view.webContents.isDestroyed()) {
      return { ok: false, count: 0, error: 'A janela da conta de destino ainda não está pronta' };
    }

    const ok = await injectTheaterMessage(
      tab.view.webContents,
      buildBatchSyncPrompt(pending),
      true
    );
    if (!ok) {
      return {
        ok: false,
        count: 0,
        error: 'Não achei a caixa de mensagem da conta de destino; abra a conversa primeiro',
      };
    }

    for (const ext of pending) {
      this.store.updateExtension(ext.id, {
        installedAccountIds: Array.from(
          new Set([...ext.installedAccountIds, targetAccountId])
        ),
      });
    }
    this.emitSnapshot();
    return { ok: true, count: pending.length };
  }

  public async createTab(accountId?: string, url?: string): Promise<void> {
    const targetId = accountId ?? this.getFocusedAccountId();
    if (!targetId) return;
    const account = this.store.getAccount(targetId);
    if (!account) return;

    const group = this.accountTabs.get(account.id);
    if (!group || group.tabs.length === 0) {
      await this.activateAccount(account.id);
      if (url) {
        const active = this.getActiveTab(account.id);
        if (active && !active.view.webContents.isDestroyed()) {
          void active.view.webContents.loadURL(normalizeUrl(url));
        }
      }
      return;
    }

    const tab = await this.spawnTabView(account, url || account.url);
    group.tabs.push(tab);
    group.activeTabId = tab.id;

    const rt = this.getOrInitRuntime(account);
    rt.status = 'loading';
    rt.currentUrl = tab.url;
    rt.pageTitle = tab.title;
    rt.canGoBack = false;
    rt.canGoForward = false;
    rt.errorMessage = undefined;
    rt.lastActiveAt = Date.now();

    this.syncTabListToRuntime(account.id);
    this.syncLayout();
    this.emitSnapshot();
  }

  public async switchTab(accountId: string, tabId: string): Promise<void> {
    const group = this.accountTabs.get(accountId);
    if (!group) return;
    const target = group.tabs.find((t) => t.id === tabId);
    if (!target) return;

    group.activeTabId = target.id;
    const rt = this.runtime.get(accountId);
    if (rt && !target.view.webContents.isDestroyed()) {
      const wc = target.view.webContents;
      rt.status = target.loading ? 'loading' : 'active';
      rt.currentUrl = wc.getURL() || target.url;
      rt.pageTitle = target.title;
      rt.canGoBack = wc.navigationHistory.canGoBack();
      rt.canGoForward = wc.navigationHistory.canGoForward();
      rt.errorMessage = undefined;
      rt.lastActiveAt = Date.now();
    }

    this.syncTabListToRuntime(accountId);
    this.syncLayout();
    this.emitSnapshot();
  }

  public async closeTab(accountId: string, tabId: string): Promise<void> {
    const group = this.accountTabs.get(accountId);
    if (!group || group.tabs.length <= 1) return;

    const idx = group.tabs.findIndex((t) => t.id === tabId);
    if (idx === -1) return;
    const [removed] = group.tabs.splice(idx, 1);

    try {
      this.mainWindow.contentView.removeChildView(removed.view);
      if (!removed.view.webContents.isDestroyed()) {
        removed.view.webContents.close();
      }
    } catch {
      // Ignore cleanup errors
    }

    if (group.activeTabId === tabId) {
      const next = group.tabs[Math.min(idx, group.tabs.length - 1)];
      await this.switchTab(accountId, next.id);
    } else {
      this.syncTabListToRuntime(accountId);
      this.emitSnapshot();
    }
  }

  public syncLayout(): void {
    const visibleIds = new Set(this.getVisibleIds());
    const split = this.store.getSplit();
    const { x, y, width, height } = this.stageBounds;
    const canShow = !this.overlayVisible && width > 40 && height > 40;

    const setViewVisibility = (tab: TabInstance, vis: boolean) => {
      if (tab.lastVisible !== vis) {
        tab.view.setVisible(vis);
        tab.lastVisible = vis;
      }
    };

    const setViewBounds = (tab: TabInstance, b: StageBounds) => {
      if (
        !tab.lastBounds ||
        tab.lastBounds.x !== b.x ||
        tab.lastBounds.y !== b.y ||
        tab.lastBounds.width !== b.width ||
        tab.lastBounds.height !== b.height
      ) {
        tab.view.setBounds(b);
        tab.lastBounds = b;
      }
    };

    const setViewThrottling = (tab: TabInstance, throttle: boolean) => {
      if (tab.lastThrottling !== throttle && !tab.view.webContents.isDestroyed()) {
        tab.view.webContents.setBackgroundThrottling(throttle);
        tab.lastThrottling = throttle;
      }
    };

    for (const [acctId, group] of this.accountTabs.entries()) {
      const acctVisible = canShow && visibleIds.has(acctId);
      for (const tab of group.tabs) {
        const isActiveTab = tab.id === group.activeTabId;
        if (!acctVisible || !isActiveTab) {
          setViewVisibility(tab, false);
          if (!tab.view.webContents.isDestroyed()) {
            const tracker = this.activityTrackers.get(acctId);
            const keepWarm =
              isActiveTab &&
              Boolean(tracker?.wasGenerating || (tracker && Date.now() < tracker.watchBoostUntil));
            setViewThrottling(tab, !keepWarm);
          }
          continue;
        }

        setViewThrottling(tab, false);

        if (
          split.enabled &&
          split.primaryId &&
          split.secondaryId &&
          split.primaryId !== split.secondaryId
        ) {
          const dividerGap = 8;
          const leftWidth = Math.max(160, Math.floor((width - dividerGap) * split.ratio));
          const rightWidth = Math.max(160, width - dividerGap - leftWidth);
          if (acctId === split.primaryId) {
            setViewBounds(tab, { x, y, width: leftWidth, height });
          } else {
            setViewBounds(tab, {
              x: x + leftWidth + dividerGap,
              y,
              width: rightWidth,
              height,
            });
          }
        } else {
          setViewBounds(tab, { x, y, width, height });
        }
        setViewVisibility(tab, true);
      }
    }
  }

  public setStageBounds(bounds: StageBounds): void {
    const rx = Math.round(bounds.x);
    const ry = Math.round(bounds.y);
    const rw = Math.round(bounds.width);
    const rh = Math.round(bounds.height);
    if (
      this.stageBounds.x === rx &&
      this.stageBounds.y === ry &&
      this.stageBounds.width === rw &&
      this.stageBounds.height === rh
    ) {
      return;
    }
    this.stageBounds = { x: rx, y: ry, width: rw, height: rh };
    this.syncLayout();
  }

  public setOverlayVisible(visible: boolean): void {
    const wasVisible = this.overlayVisible;
    this.overlayVisible = visible;
    this.syncLayout();
    if (wasVisible && !visible) {
      this.focusActiveWebContents();
    }
  }

  public async captureStageSnapshot(): Promise<string | null> {
    const focusedId = this.getFocusedAccountId();
    if (!focusedId) return null;
    const activeTab = this.getActiveTab(focusedId);
    if (!activeTab || activeTab.view.webContents.isDestroyed()) return null;

    try {
      const img = await activeTab.view.webContents.capturePage();
      if (img.isEmpty()) return null;
      const resized = img.resize({ width: 640, quality: 'good' });
      const jpeg = resized.toJPEG(60);
      return `data:image/jpeg;base64,${jpeg.toString('base64')}`;
    } catch {
      return null;
    }
  }

  public async popOutAccount(accountId: string): Promise<void> {
    const account = this.store.getAccount(accountId);
    if (!account) return;
    const partition = this.getPartition(account.id);
    this.ensureSessionSetup(account.id);
    await this.applyProxyForAccount(account);

    const activeTab = this.getActiveTab(accountId);
    const targetUrl =
      activeTab && !activeTab.view.webContents.isDestroyed()
        ? activeTab.view.webContents.getURL() || account.url
        : account.url;

    const win = new BrowserWindow({
      width: 1160,
      height: 780,
      title: `MuseDesk · ${account.name}`,
      autoHideMenuBar: true,
      webPreferences: {
        partition,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: true,
      },
    });

    const wc = win.webContents;
    const resolvedTarget = normalizeUrl(targetUrl);
    wc.setUserAgent(resolveUserAgentForUrl(account, resolvedTarget));
    const syncPopoutUa = (_e: Electron.Event, navUrl: string) => {
      if (!wc.isDestroyed()) {
        wc.setUserAgent(
          resolveUserAgentForUrl(this.store.getAccount(accountId), navUrl)
        );
      }
    };
    wc.on('will-navigate', syncPopoutUa);
    wc.on('will-redirect', syncPopoutUa);
    wc.setAudioMuted(account.muted);
    wc.setZoomFactor(account.zoomFactor || 1);
    this.configurePopupRouting(wc, partition, win, account.id);

    wc.on('context-menu', (_e, params) => {
      if (!win.isDestroyed()) {
        showWebContextMenu(win, this, account.id, wc, params, false);
      }
    });

    this.popoutWindows.add(win);
    win.on('closed', () => this.popoutWindows.delete(win));
    void win.loadURL(normalizeUrl(targetUrl));
  }

  public async activateAccount(id: string, pane?: 'primary' | 'secondary'): Promise<void> {
    const account = this.store.getAccount(id);
    if (!account) return;

    const split = this.store.getSplit();
    if (pane === 'secondary') {
      const primaryId =
        split.primaryId && split.primaryId !== id
          ? split.primaryId
          : this.store.getAll().activeAccountId;
      this.store.updateSplit({
        enabled: true,
        primaryId: primaryId && primaryId !== id ? primaryId : id,
        secondaryId: id,
        focusedPane: 'secondary',
      });
    } else if (split.enabled) {
      if (split.secondaryId === id) {
        this.store.updateSplit({ focusedPane: 'secondary' });
      } else {
        this.store.updateSplit({ primaryId: id, focusedPane: 'primary' });
      }
      this.store.setActiveAccountId(id);
    } else {
      this.store.setActiveAccountId(id);
      this.store.updateSplit({ primaryId: id });
    }

    const rt = this.getOrInitRuntime(account);
    rt.hasUnread = false;
    rt.lastActiveAt = Date.now();

    await this.ensureAccountHasTab(account);
    this.enforceMaxActiveAccounts(new Set([id]));
    this.syncLayout();
    this.focusActiveWebContents();
    this.emitSnapshot();
  }

  private enforceMaxActiveAccounts(protectedIds?: Set<string>): void {
    const maxActive = this.store.getSettings().maxActiveAccounts;
    if (!maxActive || maxActive <= 0 || this.accountTabs.size <= maxActive) return;

    const visible = new Set(this.getVisibleIds());
    const candidates = this.store
      .getAccounts()
      .filter(
        (acct) =>
          this.accountTabs.has(acct.id) &&
          !visible.has(acct.id) &&
          !acct.pinned &&
          !this.runtime.get(acct.id)?.isGenerating &&
          !protectedIds?.has(acct.id)
      )
      .sort((a, b) => {
        const ta = this.runtime.get(a.id)?.lastActiveAt ?? 0;
        const tb = this.runtime.get(b.id)?.lastActiveAt ?? 0;
        return ta - tb;
      });

    for (const candidate of candidates) {
      if (this.accountTabs.size <= maxActive) break;
      this.hibernateAccount(candidate.id);
    }
  }

  public async setSplitEnabled(enabled: boolean, secondaryId?: string | null): Promise<void> {
    const accounts = this.store.getAccounts();
    const currentActive = this.store.getAll().activeAccountId ?? accounts[0]?.id ?? null;
    if (!enabled) {
      this.store.updateSplit({ enabled: false, focusedPane: 'primary' });
      this.syncLayout();
      this.emitSnapshot();
      return;
    }

    const primaryId = this.store.getSplit().primaryId ?? currentActive;
    const candidateSecondary =
      secondaryId && secondaryId !== primaryId
        ? secondaryId
        : this.store.getSplit().secondaryId && this.store.getSplit().secondaryId !== primaryId
          ? this.store.getSplit().secondaryId
          : accounts.find((a) => a.id !== primaryId)?.id ?? null;

    if (!primaryId || !candidateSecondary) {
      this.store.updateSplit({ enabled: false });
      this.emitSnapshot();
      return;
    }

    this.store.updateSplit({
      enabled: true,
      primaryId,
      secondaryId: candidateSecondary,
      focusedPane: 'primary',
    });

    const primaryAcct = this.store.getAccount(primaryId);
    const secondaryAcct = this.store.getAccount(candidateSecondary);
    if (primaryAcct) await this.ensureAccountHasTab(primaryAcct);
    if (secondaryAcct) await this.ensureAccountHasTab(secondaryAcct);
    this.enforceMaxActiveAccounts(new Set([primaryId, candidateSecondary]));
    this.syncLayout();
    this.emitSnapshot();
  }

  public async setFocusedPane(pane: 'primary' | 'secondary'): Promise<void> {
    this.store.updateSplit({ focusedPane: pane });
    const focusedId = this.getFocusedAccountId();
    if (focusedId) {
      const rt = this.runtime.get(focusedId);
      if (rt) {
        rt.hasUnread = false;
        rt.lastActiveAt = Date.now();
      }
    }
    this.emitSnapshot();
  }

  public async setSplitRatio(ratio: number, commit = true): Promise<void> {
    this.store.updateSplit({ ratio }, !commit);
    this.syncLayout();
    if (commit) {
      this.emitSnapshot();
    }
  }

  public hibernateAccount(id: string): void {
    const group = this.accountTabs.get(id);
    if (group) {
      for (const tab of group.tabs) {
        try {
          this.mainWindow.contentView.removeChildView(tab.view);
          if (!tab.view.webContents.isDestroyed()) {
            tab.view.webContents.close();
          }
        } catch {
          // Ignore cleanup errors during shutdown
        }
      }
      this.accountTabs.delete(id);
    }

    this.clearProfileSyncTimers(id);
    this.activityTrackers.delete(id);
    const account = this.store.getAccount(id);
    if (account) {
      const rt = this.getOrInitRuntime(account);
      rt.status = 'sleeping';
      rt.isGenerating = false;
      rt.canGoBack = false;
      rt.canGoForward = false;
      rt.tabs = [];
      rt.activeTabId = null;
      rt.memoryMB = undefined;
      rt.errorMessage = undefined;
    }

    const split = this.store.getSplit();
    if (split.enabled && (split.primaryId === id || split.secondaryId === id)) {
      const survivor = split.primaryId === id ? split.secondaryId : split.primaryId;
      this.store.updateSplit({ enabled: false, focusedPane: 'primary' });
      if (survivor) {
        this.store.setActiveAccountId(survivor);
      }
    }

    this.syncLayout();
    this.emitSnapshot();
  }

  public hibernateInactive(): void {
    const visible = new Set(this.getVisibleIds());
    for (const acct of this.store.getAccounts()) {
      if (
        !visible.has(acct.id) &&
        !acct.pinned &&
        !this.runtime.get(acct.id)?.isGenerating &&
        this.accountTabs.has(acct.id)
      ) {
        this.hibernateAccount(acct.id);
      }
    }
  }

  public hibernateGroup(groupName: string): void {
    const visible = new Set(this.getVisibleIds());
    const targetGroup = groupName.trim();
    for (const acct of this.store.getAccounts()) {
      const acctGroup = (acct.group ?? '').trim();
      if (acctGroup !== targetGroup) continue;
      if (
        !visible.has(acct.id) &&
        !acct.pinned &&
        !this.runtime.get(acct.id)?.isGenerating &&
        this.accountTabs.has(acct.id)
      ) {
        this.hibernateAccount(acct.id);
      }
    }
  }

  private runAutoHibernate(): void {
    const minutes = this.store.getSettings().autoHibernateMinutes;
    if (!minutes || minutes <= 0) return;
    const cutoff = Date.now() - minutes * 60_000;
    const visible = new Set(this.getVisibleIds());
    for (const acct of this.store.getAccounts()) {
      if (visible.has(acct.id) || acct.pinned || !this.accountTabs.has(acct.id)) continue;
      const rt = this.runtime.get(acct.id);
      if (rt?.isGenerating) continue;
      if (rt && rt.lastActiveAt < cutoff) {
        this.hibernateAccount(acct.id);
      }
    }
  }

  private async pollAccountActivity(): Promise<void> {
    if (this.mainWindow.isDestroyed()) return;
    this.activityTick += 1;
    const settings = this.store.getSettings();
    const now = Date.now();
    let changed = false;

    const windowHiddenOrMinimized =
      this.mainWindow.isDestroyed() ||
      !this.mainWindow.isVisible() ||
      this.mainWindow.isMinimized();

    const tasks: Promise<void>[] = [];
    for (const acct of this.store.getAccounts()) {
      const tab = this.getActiveTab(acct.id);
      if (!tab || tab.loading || tab.view.webContents.isDestroyed()) continue;
      if (isLoginPageUrl(tab.view.webContents.getURL() || acct.url)) continue;
      if (this.probingActivity.has(acct.id)) continue;

      const tracker = this.activityTrackers.get(acct.id) ?? createActivityTracker();
      this.activityTrackers.set(acct.id, tracker);

      const visible = this.isAccountVisible(acct.id);
      const isUrgent = tracker.wasGenerating || now < tracker.watchBoostUntil;
      if (!isUrgent) {
        if (!visible || windowHiddenOrMinimized) {
          if (this.activityTick % 5 !== 0) continue;
        } else if (this.activityTick % 2 !== 0) {
          continue;
        }
      }

      this.probingActivity.add(acct.id);
      tasks.push(
        (async () => {
          try {
            const probe = await probeAccountActivity(tab.view.webContents);
            if (!probe) return;
            const prevTracker = this.activityTrackers.get(acct.id) ?? tracker;
            const evalRes = evaluateActivityStep(prevTracker, probe, now);
            evalRes.nextTracker.watchBoostUntil = prevTracker.watchBoostUntil;
            if (evalRes.justCompleted) {
              evalRes.nextTracker.watchBoostUntil = 0;
            }
            this.activityTrackers.set(acct.id, evalRes.nextTracker);

            const rt = this.getOrInitRuntime(acct);
            if (rt.isGenerating !== evalRes.isGenerating) {
              rt.isGenerating = evalRes.isGenerating;
              changed = true;
            }

            const visible = this.isAccountVisible(acct.id);
            if (!visible && !evalRes.nextTracker.wasGenerating && now >= evalRes.nextTracker.watchBoostUntil) {
              if (!tab.view.webContents.isDestroyed()) {
                tab.view.webContents.setBackgroundThrottling(true);
              }
            }

            if (evalRes.justCompleted) {
              const windowFocused =
                !this.mainWindow.isDestroyed() &&
                this.mainWindow.isFocused() &&
                !this.mainWindow.isMinimized();
              if (!visible && !settings.muteNotifications) {
                if (!rt.hasUnread) {
                  rt.hasUnread = true;
                  changed = true;
                }
              }
              if (
                (!visible || !windowFocused) &&
                Notification.isSupported() &&
                settings.notifyOnReplyComplete &&
                !settings.muteNotifications &&
                !acct.muted
              ) {
                const n = new Notification({
                  title: `${acct.name} terminou de responder`,
                  body: evalRes.preview || 'Clique pra ver a resposta',
                });
                n.on('click', () => {
                  if (!this.mainWindow.isDestroyed()) {
                    if (this.mainWindow.isMinimized()) this.mainWindow.restore();
                    this.mainWindow.show();
                    this.mainWindow.focus();
                    void this.activateAccount(acct.id);
                  }
                });
                n.show();
              }
            }
          } finally {
            this.probingActivity.delete(acct.id);
          }
        })()
      );
    }

    await Promise.all(tasks);
    if (changed) {
      this.emitSnapshot();
    }
  }

  private refreshMemoryMetrics(): void {
    if (
      this.mainWindow.isDestroyed() ||
      !this.mainWindow.isVisible() ||
      this.mainWindow.isMinimized()
    ) {
      return;
    }
    if (this.accountTabs.size === 0) return;

    const metrics = app.getAppMetrics();
    const pidMemoryMap = new Map<number, number>();
    for (const proc of metrics) {
      pidMemoryMap.set(proc.pid, Math.round(proc.memory.workingSetSize / 1024));
    }

    let changed = false;
    for (const [acctId, group] of this.accountTabs.entries()) {
      const seenPids = new Set<number>();
      let totalMB = 0;
      for (const tab of group.tabs) {
        if (tab.view.webContents.isDestroyed()) continue;
        const pid = tab.view.webContents.getOSProcessId();
        if (pid > 0 && !seenPids.has(pid)) {
          seenPids.add(pid);
          totalMB += pidMemoryMap.get(pid) ?? 0;
        }
      }
      const rt = this.runtime.get(acctId);
      if (
        rt &&
        totalMB > 0 &&
        (rt.memoryMB === undefined || Math.abs(rt.memoryMB - totalMB) >= 10)
      ) {
        rt.memoryMB = totalMB;
        changed = true;
      }
    }

    if (changed) {
      this.emitSnapshot();
    }
  }

  private checkCooldowns(): void {
    const now = Date.now();
    let updated = false;
    for (const acct of this.store.getAccounts()) {
      if (acct.cooldownUntil && acct.cooldownUntil <= now) {
        this.store.updateAccount(acct.id, { cooldownUntil: null, cooldownLabel: '' });
        updated = true;

        if (Notification.isSupported()) {
          const n = new Notification({
            title: 'MuseDesk: cota liberada',
            body: `A espera de “${acct.name}” acabou. Clique para voltar a essa conta`,
          });
          n.on('click', () => {
            if (!this.mainWindow.isDestroyed()) {
              if (this.mainWindow.isMinimized()) this.mainWindow.restore();
              this.mainWindow.show();
              this.mainWindow.focus();
              void this.activateAccount(acct.id);
            }
          });
          n.show();
        }
      }
    }
    if (updated) {
      this.emitSnapshot();
    }
  }

  public async setAccountCooldown(
    accountId: string,
    minutes: number | null,
    label?: string
  ): Promise<void> {
    if (!minutes || minutes <= 0) {
      this.store.updateAccount(accountId, { cooldownUntil: null, cooldownLabel: '' });
    } else {
      this.store.updateAccount(accountId, {
        cooldownUntil: Date.now() + minutes * 60_000,
        cooldownLabel: label ?? `${minutes} min`,
      });
    }
    this.emitSnapshot();
  }

  public async clearAccountSession(id: string): Promise<void> {
    const account = this.store.getAccount(id);
    if (!account) return;
    const ses = session.fromPartition(this.getPartition(id));
    await ses.clearStorageData();
    await ses.clearCache();
    const rt = this.runtime.get(id);
    if (rt) rt.authExpired = false;
    const activeTab = this.getActiveTab(id);
    if (activeTab && !activeTab.view.webContents.isDestroyed()) {
      activeTab.hadAuthenticatedPage = false;
      void activeTab.view.webContents.loadURL(normalizeUrl(account.url));
    }
    this.emitSnapshot();
  }

  public async createAccount(draft: AccountDraft): Promise<Account> {
    const extracted = draft.avatarUrl
      ? extractAccentFromDataUrl(draft.avatarUrl)
      : null;
    const account = this.store.createAccount({
      ...draft,
      url: normalizeUrl(draft.url),
      ...(extracted
        ? { accentHexLight: extracted.lightHex, accentHexDark: extracted.darkHex }
        : {}),
    });
    this.runtime.set(account.id, this.createDefaultRuntime(account));
    await this.activateAccount(account.id);
    return account;
  }

  public async updateAccount(id: string, patch: Partial<Account>): Promise<void> {
    const prev = this.store.getAccount(id);
    const nextPatch: Partial<Account> = patch.url
      ? { ...patch, url: normalizeUrl(patch.url) }
      : { ...patch };
    if (patch.avatarUrl && patch.avatarUrl !== prev?.avatarUrl) {
      const extracted = extractAccentFromDataUrl(patch.avatarUrl);
      if (extracted) {
        nextPatch.accentHexLight = extracted.lightHex;
        nextPatch.accentHexDark = extracted.darkHex;
      }
    } else if (patch.avatarUrl === undefined && 'avatarUrl' in patch) {
      nextPatch.accentHexLight = undefined;
      nextPatch.accentHexDark = undefined;
    }
    const updated = this.store.updateAccount(id, nextPatch);
    if (!updated || !prev) return;

    const group = this.accountTabs.get(id);
    if (group) {
      const uaChanged =
        prev.userAgentMode !== updated.userAgentMode ||
        prev.customUserAgent !== updated.customUserAgent;
      if (uaChanged) {
        const ses = session.fromPartition(this.getPartition(id));
        ses.setUserAgent(resolveUserAgentForUrl(updated));
      }
      if (prev.proxyUrl !== updated.proxyUrl) {
        await this.applyProxyForAccount(updated);
      }
      for (const tab of group.tabs) {
        if (tab.view.webContents.isDestroyed()) continue;
        if (uaChanged) {
          tab.view.webContents.setUserAgent(
            resolveUserAgentForUrl(updated, tab.view.webContents.getURL() || updated.url)
          );
        }
        if (prev.muted !== updated.muted) {
          tab.view.webContents.setAudioMuted(updated.muted);
        }
        if (prev.zoomFactor !== updated.zoomFactor) {
          tab.view.webContents.setZoomFactor(updated.zoomFactor || 1);
        }
      }
      if (prev.url !== updated.url) {
        const active = this.getActiveTab(id);
        if (active && !active.view.webContents.isDestroyed()) {
          void active.view.webContents.loadURL(updated.url);
        }
      } else if (uaChanged) {
        const active = this.getActiveTab(id);
        if (active && !active.view.webContents.isDestroyed()) {
          active.view.webContents.reload();
        }
      }
    }
    this.emitSnapshot();
  }

  public deleteAccount(id: string): void {
    this.hibernateAccount(id);
    this.runtime.delete(id);
    this.activityTrackers.delete(id);
    this.store.deleteAccount(id);
    const nextActive = this.store.getAll().activeAccountId;
    if (nextActive) {
      void this.activateAccount(nextActive);
    } else {
      this.syncLayout();
      this.emitSnapshot();
    }
  }

  public reorderAccounts(orderedIds: string[]): void {
    this.store.reorderAccounts(orderedIds);
    this.emitSnapshot();
  }

  private resolveTargetView(accountId?: string): { id: string; view: WebContentsView } | null {
    const targetId = accountId ?? this.getFocusedAccountId();
    if (!targetId) return null;
    const activeTab = this.getActiveTab(targetId);
    if (!activeTab || activeTab.view.webContents.isDestroyed()) return null;
    return { id: targetId, view: activeTab.view };
  }

  public goBack(accountId?: string): void {
    const target = this.resolveTargetView(accountId);
    if (target && target.view.webContents.navigationHistory.canGoBack()) {
      target.view.webContents.navigationHistory.goBack();
    }
  }

  public goForward(accountId?: string): void {
    const target = this.resolveTargetView(accountId);
    if (target && target.view.webContents.navigationHistory.canGoForward()) {
      target.view.webContents.navigationHistory.goForward();
    }
  }

  public reload(accountId?: string, ignoreCache = false): void {
    const target = this.resolveTargetView(accountId);
    if (!target) {
      const targetId = accountId ?? this.getFocusedAccountId();
      if (targetId) void this.activateAccount(targetId);
      return;
    }
    if (ignoreCache) {
      target.view.webContents.reloadIgnoringCache();
    } else {
      target.view.webContents.reload();
    }
  }

  public navigate(url: string, accountId?: string): void {
    const targetId = accountId ?? this.getFocusedAccountId();
    if (!targetId) return;
    const normalized = normalizeUrl(url);
    const activeTab = this.getActiveTab(targetId);
    if (activeTab && !activeTab.view.webContents.isDestroyed()) {
      void activeTab.view.webContents.loadURL(normalized);
    } else {
      this.store.updateAccount(targetId, { url: normalized });
      void this.activateAccount(targetId);
    }
  }

  public setZoom(mode: 'in' | 'out' | 'reset', accountId?: string): void {
    const targetId = accountId ?? this.getFocusedAccountId();
    if (!targetId) return;
    const account = this.store.getAccount(targetId);
    if (!account) return;

    const current = account.zoomFactor || 1;
    const next =
      mode === 'reset'
        ? 1
        : mode === 'in'
          ? Math.min(2.0, Math.round((current + 0.1) * 10) / 10)
          : Math.max(0.5, Math.round((current - 0.1) * 10) / 10);

    this.store.updateAccount(targetId, { zoomFactor: next });
    const group = this.accountTabs.get(targetId);
    if (group) {
      for (const tab of group.tabs) {
        if (!tab.view.webContents.isDestroyed()) {
          tab.view.webContents.setZoomFactor(next);
        }
      }
    }
    this.emitSnapshot();
  }

  public toggleMute(accountId?: string): void {
    const targetId = accountId ?? this.getFocusedAccountId();
    if (!targetId) return;
    const account = this.store.getAccount(targetId);
    if (!account) return;
    const nextMuted = !account.muted;
    this.store.updateAccount(targetId, { muted: nextMuted });
    const group = this.accountTabs.get(targetId);
    if (group) {
      for (const tab of group.tabs) {
        if (!tab.view.webContents.isDestroyed()) {
          tab.view.webContents.setAudioMuted(nextMuted);
        }
      }
    }
    this.emitSnapshot();
  }

  public openDevTools(accountId?: string): void {
    const target = this.resolveTargetView(accountId);
    if (target) {
      target.view.webContents.openDevTools({ mode: 'detach' });
    }
  }

  public findInPage(text: string, options?: { forward?: boolean; findNext?: boolean }): void {
    const target = this.resolveTargetView();
    if (!target) return;
    if (!text) {
      target.view.webContents.stopFindInPage('clearSelection');
      return;
    }
    target.view.webContents.findInPage(text, {
      forward: options?.forward ?? true,
      findNext: options?.findNext ?? false,
    });
  }

  public stopFindInPage(): void {
    for (const group of this.accountTabs.values()) {
      for (const tab of group.tabs) {
        if (!tab.view.webContents.isDestroyed()) {
          tab.view.webContents.stopFindInPage('clearSelection');
        }
      }
    }
  }

  public async applyGlobalSettings(
    prevSettings: AppSettings,
    nextSettings: AppSettings
  ): Promise<void> {
    if (prevSettings.globalProxyUrl !== nextSettings.globalProxyUrl) {
      for (const acct of this.store.getAccounts()) {
        if (!acct.proxyUrl.trim() && this.accountTabs.has(acct.id)) {
          await this.applyProxyForAccount(acct);
        }
      }
    }
    if (prevSettings.maxActiveAccounts !== nextSettings.maxActiveAccounts) {
      this.enforceMaxActiveAccounts();
    }
    if (prevSettings.theme !== nextSettings.theme) {
      this.syncAllViewBackgrounds();
    }
    this.emitSnapshot();
  }

  public getSnapshot(): AppSnapshot {
    const all = this.store.getAll();
    const runtimeObj: Record<string, AccountRuntimeState> = {};
    for (const acct of all.accounts) {
      runtimeObj[acct.id] = this.getOrInitRuntime(acct);
    }
    const resolvedTheme: 'light' | 'dark' =
      all.settings.theme === 'system'
        ? nativeTheme.shouldUseDarkColors
          ? 'dark'
          : 'light'
        : all.settings.theme;

    const flags = this.getWindowFlags();

    return {
      accounts: all.accounts,
      runtime: runtimeObj,
      settings: all.settings,
      extensions: all.extensions ?? [],
      contextCards: all.contextCards ?? [],
      webdavStatus: this.store.getWebDavPublicStatus(),
      activeAccountId: all.activeAccountId,
      split: all.split,
      resolvedTheme,
      isMaximized: !this.mainWindow.isDestroyed() && this.mainWindow.isMaximized(),
      isAlwaysOnTop: flags.isAlwaysOnTop,
      isLocked: flags.isLocked,
      micaActive: flags.micaActive,
      isMiniMode: flags.isMiniMode,
      appVersion: app.getVersion(),
    };
  }

  private computeTraySignature(snapshot: AppSnapshot): string {
    const acctsSig = snapshot.accounts
      .map((a) => `${a.id}:${a.name}:${snapshot.runtime[a.id]?.status === 'sleeping' ? 'S' : 'L'}`)
      .join('|');
    return `${acctsSig}#${snapshot.activeAccountId ?? ''}#${snapshot.isLocked ? 1 : 0}#${snapshot.settings.pinHash ? 1 : 0}`;
  }

  public emitSnapshot(): void {
    if (this.isDisposed || this.snapshotScheduled || this.mainWindow.isDestroyed()) {
      return;
    }
    this.snapshotScheduled = true;
    queueMicrotask(() => {
      this.snapshotScheduled = false;
      if (this.isDisposed || this.mainWindow.isDestroyed()) return;
      const snapshot = this.getSnapshot();
      this.mainWindow.webContents.send('app:snapshot', snapshot);
      const nextSig = this.computeTraySignature(snapshot);
      if (nextSig !== this.lastTraySignature) {
        this.lastTraySignature = nextSig;
        this.onStateChanged?.();
      }
    });
  }

  public dispose(): void {
    this.isDisposed = true;
    this.snapshotScheduled = false;
    if (this.hibernateTimer) clearInterval(this.hibernateTimer);
    if (this.metricsTimer) clearInterval(this.metricsTimer);
    if (this.cooldownTimer) clearInterval(this.cooldownTimer);
    if (this.profilePollTimer) clearInterval(this.profilePollTimer);
    if (this.activityPollTimer) clearInterval(this.activityPollTimer);
    this.hibernateTimer = null;
    this.metricsTimer = null;
    this.cooldownTimer = null;
    this.profilePollTimer = null;
    this.activityPollTimer = null;
    for (const t of this.prewarmTimers) clearTimeout(t);
    this.prewarmTimers = [];
    for (const id of Array.from(this.profileSyncTimers.keys())) {
      this.clearProfileSyncTimers(id);
    }

    for (const group of this.accountTabs.values()) {
      for (const tab of group.tabs) {
        try {
          if (!tab.view.webContents.isDestroyed()) {
            tab.view.webContents.close();
          }
        } catch {
          // Ignore shutdown errors
        }
      }
    }
    this.accountTabs.clear();

    for (const win of this.popoutWindows) {
      try {
        if (!win.isDestroyed()) win.close();
      } catch {
        // Ignore
      }
    }
    this.popoutWindows.clear();
  }
}
