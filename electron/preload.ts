import { contextBridge, ipcRenderer } from 'electron';
import type {
  AcceleratorCommand,
  Account,
  AccountDraft,
  AppSettings,
  AppSnapshot,
  ContextActionEvent,
  ContextCard,
  ContextCardDraft,
  DownloadItem,
  HandoffRequest,
  MuseDeskAPI,
  QuickAskPayload,
  QuickAskSubmitRequest,
  SharedExtension,
  SharedExtensionDraft,
  SnipRect,
  StageBounds,
  UpdateState,
  WebDavUpdateInput,
} from '../src/types';

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const handler = (_event: Electron.IpcRendererEvent, payload: T) => cb(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

const api: MuseDeskAPI = {
  getInitialSnapshot: () => ipcRenderer.invoke('app:get-snapshot'),
  createAccount: (draft: AccountDraft) => ipcRenderer.invoke('account:create', draft),
  updateAccount: (id: string, patch: Partial<Account>) =>
    ipcRenderer.invoke('account:update', id, patch),
  deleteAccount: (id: string) => ipcRenderer.invoke('account:delete', id),
  reorderAccounts: (orderedIds: string[]) =>
    ipcRenderer.invoke('account:reorder', orderedIds),
  activateAccount: (id: string, pane?: 'primary' | 'secondary') =>
    ipcRenderer.invoke('account:activate', id, pane),
  hibernateAccount: (id: string) => ipcRenderer.invoke('account:hibernate', id),
  hibernateInactive: () => ipcRenderer.invoke('account:hibernate-inactive'),
  hibernateGroup: (groupName: string) =>
    ipcRenderer.invoke('account:hibernate-group', groupName),
  clearAccountSession: (id: string) => ipcRenderer.invoke('account:clear-session', id),
  syncAccountProfile: (accountId: string) =>
    ipcRenderer.invoke('account:sync-profile', accountId),

  setSplitEnabled: (enabled: boolean, secondaryId?: string | null) =>
    ipcRenderer.invoke('split:set-enabled', enabled, secondaryId),
  setFocusedPane: (pane: 'primary' | 'secondary') =>
    ipcRenderer.invoke('split:set-focused-pane', pane),
  setSplitRatio: (ratio: number, commit = true) =>
    ipcRenderer.invoke('split:set-ratio', ratio, commit),

  setStageBounds: (bounds: StageBounds) => ipcRenderer.send('stage:set-bounds', bounds),
  setOverlayVisible: (visible: boolean) =>
    ipcRenderer.send('stage:set-overlay-visible', visible),
  captureStageSnapshot: () => ipcRenderer.invoke('stage:capture-snapshot'),

  createTab: (accountId?: string, url?: string) =>
    ipcRenderer.invoke('tab:create', accountId, url),
  switchTab: (accountId: string, tabId: string) =>
    ipcRenderer.invoke('tab:switch', accountId, tabId),
  closeTab: (accountId: string, tabId: string) =>
    ipcRenderer.invoke('tab:close', accountId, tabId),

  toggleAlwaysOnTop: () => ipcRenderer.invoke('window:toggle-always-on-top'),
  toggleMiniMode: () => ipcRenderer.invoke('window:toggle-mini'),
  popOutAccount: (accountId: string) => ipcRenderer.invoke('account:popout', accountId),
  setAccountCooldown: (accountId: string, minutes: number | null, label?: string) =>
    ipcRenderer.invoke('account:set-cooldown', accountId, minutes, label),

  theaterExtractLastReply: (accountId: string) =>
    ipcRenderer.invoke('theater:extract-reply', accountId),
  theaterExtractRecentReplies: (accountId: string, limit?: number) =>
    ipcRenderer.invoke('theater:extract-recent-replies', accountId, limit),
  theaterSendText: (accountId: string, text: string, autoSend: boolean) =>
    ipcRenderer.invoke('theater:send-text', accountId, text, autoSend),
  theaterNewSideChat: (accountId: string) =>
    ipcRenderer.invoke('theater:new-side-chat', accountId),

  extractConversationContext: (accountId: string, maxMessages?: number) =>
    ipcRenderer.invoke('handoff:extract-context', accountId, maxMessages),
  handoffConversation: (req: HandoffRequest) =>
    ipcRenderer.invoke('handoff:execute', req),
  broadcastPrompt: (
    targetAccountIds: string[],
    text: string,
    options?: { openNewSideChat?: boolean; splitFirstTwo?: boolean }
  ) => ipcRenderer.invoke('broadcast:prompt', targetAccountIds, text, options),

  addContextCard: (draft: ContextCardDraft) =>
    ipcRenderer.invoke('context-cards:add', draft),
  updateContextCard: (id: string, patch: Partial<ContextCard>) =>
    ipcRenderer.invoke('context-cards:update', id, patch),
  deleteContextCard: (id: string) => ipcRenderer.invoke('context-cards:delete', id),
  injectContextCard: (cardId: string, accountId: string, autoSend: boolean) =>
    ipcRenderer.invoke('context-cards:inject', cardId, accountId, autoSend),

  openQuickAsk: () => ipcRenderer.invoke('quick-ask:open'),
  startRegionScreenshot: () => ipcRenderer.invoke('snip:start'),
  getQuickAskState: () => ipcRenderer.invoke('quick-ask:get-state'),
  submitQuickAsk: (req: QuickAskSubmitRequest) =>
    ipcRenderer.invoke('quick-ask:submit', req),
  clearQuickAskScreenshot: () => ipcRenderer.invoke('quick-ask:clear-screenshot'),
  closeQuickAsk: () => ipcRenderer.send('quick-ask:close'),
  onQuickAskUpdated: (cb: (payload: QuickAskPayload) => void) =>
    subscribe<QuickAskPayload>('quick-ask:updated', cb),

  getSnipCapture: () => ipcRenderer.invoke('snip:get-capture'),
  submitSnipRect: (rect: SnipRect) => ipcRenderer.invoke('snip:submit', rect),
  cancelSnip: () => ipcRenderer.send('snip:cancel'),

  saveWebDavConfig: (input: WebDavUpdateInput) =>
    ipcRenderer.invoke('webdav:save-config', input),
  testWebDavConnection: (input?: WebDavUpdateInput) =>
    ipcRenderer.invoke('webdav:test', input),
  pushWebDavSync: () => ipcRenderer.invoke('webdav:push'),
  pullWebDavSync: () => ipcRenderer.invoke('webdav:pull'),

  addExtension: (draft: SharedExtensionDraft) =>
    ipcRenderer.invoke('extensions:add', draft),
  updateExtension: (id: string, patch: Partial<SharedExtension>) =>
    ipcRenderer.invoke('extensions:update', id, patch),
  deleteExtension: (id: string) => ipcRenderer.invoke('extensions:delete', id),
  auditAccountExtensions: (accountId: string) =>
    ipcRenderer.invoke('extensions:audit', accountId),
  importExtensionsFromReply: (accountId: string) =>
    ipcRenderer.invoke('extensions:import-reply', accountId),
  syncExtensionToAccount: (extensionId: string, targetAccountId: string) =>
    ipcRenderer.invoke('extensions:sync', extensionId, targetAccountId),
  syncAllExtensionsToAccount: (
    targetAccountId: string,
    kind?: 'all' | 'mcp' | 'skill'
  ) => ipcRenderer.invoke('extensions:sync-all', targetAccountId, kind),

  testProxy: (proxyUrl: string) => ipcRenderer.invoke('proxy:test', proxyUrl),

  setPin: (pin: string) => ipcRenderer.invoke('privacy:set-pin', pin),
  clearPin: () => ipcRenderer.invoke('privacy:clear-pin'),
  lockApp: () => ipcRenderer.send('privacy:lock'),
  unlockApp: (pin: string) => ipcRenderer.invoke('privacy:unlock', pin),

  backupEnvironment: () => ipcRenderer.invoke('env:backup'),
  restoreEnvironment: () => ipcRenderer.invoke('env:restore'),

  goBack: (accountId?: string) => ipcRenderer.send('nav:back', accountId),
  goForward: (accountId?: string) => ipcRenderer.send('nav:forward', accountId),
  reload: (accountId?: string, ignoreCache = false) =>
    ipcRenderer.send('nav:reload', accountId, ignoreCache),
  navigate: (url: string, accountId?: string) =>
    ipcRenderer.send('nav:goto', url, accountId),
  setZoom: (mode: 'in' | 'out' | 'reset', accountId?: string) =>
    ipcRenderer.send('view:zoom', mode, accountId),
  toggleMute: (accountId?: string) => ipcRenderer.send('view:toggle-mute', accountId),
  openDevTools: (accountId?: string) => ipcRenderer.send('view:devtools', accountId),

  findInPage: (text: string, options?: { forward?: boolean; findNext?: boolean }) =>
    ipcRenderer.send('view:find', text, options),
  stopFindInPage: () => ipcRenderer.send('view:stop-find'),

  updateSettings: (patch: Partial<AppSettings>) =>
    ipcRenderer.invoke('settings:update', patch),
  exportConfig: () => ipcRenderer.invoke('config:export'),
  importConfig: (jsonText: string) => ipcRenderer.invoke('config:import', jsonText),

  getUpdateState: () => ipcRenderer.invoke('update:get-state'),
  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  installUpdate: () => ipcRenderer.send('update:install'),
  openReleasesPage: (url?: string) => ipcRenderer.send('update:open-releases', url),

  showAccountContextMenu: (accountId: string) =>
    ipcRenderer.send('context:account', accountId),
  openDownloadFile: (savePath: string) => ipcRenderer.send('download:open', savePath),
  showDownloadInFolder: (savePath: string) => ipcRenderer.send('download:show', savePath),

  windowMinimize: () => ipcRenderer.send('window:minimize'),
  windowToggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
  windowClose: () => ipcRenderer.send('window:close'),

  onSnapshot: (cb: (snapshot: AppSnapshot) => void) =>
    subscribe<AppSnapshot>('app:snapshot', cb),
  onDownloadUpdated: (cb: (item: DownloadItem) => void) =>
    subscribe<DownloadItem>('download:updated', cb),
  onAccelerator: (cb: (cmd: AcceleratorCommand) => void) =>
    subscribe<AcceleratorCommand>('app:accelerator', cb),
  onContextAction: (cb: (evt: ContextActionEvent) => void) =>
    subscribe<ContextActionEvent>('context:action', cb),
  onFindResult: (cb: (res: { activeMatchOrdinal: number; matches: number }) => void) =>
    subscribe<{ activeMatchOrdinal: number; matches: number }>('find:result', cb),
  onUpdateState: (cb: (state: UpdateState) => void) =>
    subscribe<UpdateState>('update:state', cb),
};

contextBridge.exposeInMainWorld('museDesk', api);
