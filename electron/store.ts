import { app, safeStorage } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  Account,
  AccountDraft,
  AppSettings,
  ContextCard,
  ContextCardDraft,
  SharedExtension,
  SharedExtensionDraft,
  SplitState,
  WebDavSettingsPublic,
  WindowBounds,
} from '../src/types';

export interface WebDavSecretBlob {
  passwordEnc?: string;
  passphraseEnc?: string;
}

export interface PersistedConfig {
  version: number;
  accounts: Account[];
  settings: AppSettings;
  extensions: SharedExtension[];
  contextCards: ContextCard[];
  webdavSecrets?: WebDavSecretBlob;
  activeAccountId: string | null;
  split: SplitState;
  windowBounds: WindowBounds;
}

function encodeSecret(plaintext: string): string {
  if (!plaintext) return '';
  try {
    if (safeStorage.isEncryptionAvailable()) {
      return `enc:${safeStorage.encryptString(plaintext).toString('base64')}`;
    }
  } catch {
    // Fallback to obfuscated base64 if OS keystore is unavailable
  }
  return `plain:${Buffer.from(plaintext, 'utf-8').toString('base64')}`;
}

function decodeSecret(encoded?: string): string {
  if (!encoded) return '';
  try {
    if (encoded.startsWith('enc:')) {
      const buf = Buffer.from(encoded.slice(4), 'base64');
      if (safeStorage.isEncryptionAvailable()) {
        return safeStorage.decryptString(buf);
      }
      return '';
    }
    if (encoded.startsWith('plain:')) {
      return Buffer.from(encoded.slice(6), 'base64').toString('utf-8');
    }
  } catch {
    return '';
  }
  return '';
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  sidebarCollapsed: false,
  defaultUrl: 'https://muse.ai',
  globalProxyUrl: '',
  autoHibernateMinutes: 30,
  minimizeToTray: true,
  globalShortcut: 'Alt+Shift+M',
  quickAskShortcut: 'Alt+Shift+Q',
  screenshotShortcut: 'Alt+Shift+S',
  muteNotifications: false,
  notifyOnReplyComplete: true,
  autoCheckUpdates: true,
  enableMica: true,
  pinHash: '',
  autoLockMinutes: 0,
  preloadAccounts: true,
  maxActiveAccounts: 3,
  dynamicAccent: false,
  webdavUrl: '',
  webdavUsername: '',
};

export const DEFAULT_SPLIT: SplitState = {
  enabled: false,
  primaryId: null,
  secondaryId: null,
  focusedPane: 'primary',
  ratio: 0.5,
};

function createStarterAccounts(): Account[] {
  const now = Date.now();
  return [
    {
      id: crypto.randomUUID(),
      name: 'Muse 1',
      url: 'https://muse.ai',
      color: 'rose',
      avatarText: '1',
      note: '',
      pinned: true,
      proxyUrl: '',
      zoomFactor: 1,
      muted: false,
      createdAt: now,
    },
    {
      id: crypto.randomUUID(),
      name: 'Muse 2',
      url: 'https://muse.ai',
      color: 'slate',
      avatarText: '2',
      note: '',
      pinned: false,
      proxyUrl: '',
      zoomFactor: 1,
      muted: false,
      createdAt: now + 1,
    },
  ];
}

export class ConfigStore {
  private filePath: string;
  private data: PersistedConfig;
  private persistTimer: NodeJS.Timeout | null = null;
  private writeInFlight = false;
  private writeQueued = false;

  constructor() {
    this.filePath = path.join(app.getPath('userData'), 'musedesk-config.json');
    this.data = this.load();
  }

  private load(): PersistedConfig {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<PersistedConfig>;
        const accounts = Array.isArray(parsed.accounts) ? parsed.accounts : [];
        const settings: AppSettings = { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) };
        // Migração única (v1 -> v2): tema preto com vermelho vira o padrão.
        // Depois disso, a escolha da usuária nas Configurações é respeitada.
        if ((parsed.version ?? 1) < 2) {
          settings.theme = 'dark';
          settings.dynamicAccent = false;
        }
        const extensions: SharedExtension[] = Array.isArray(parsed.extensions)
          ? parsed.extensions
          : [];
        const contextCards: ContextCard[] = Array.isArray(parsed.contextCards)
          ? parsed.contextCards
          : [];
        const webdavSecrets: WebDavSecretBlob | undefined =
          parsed.webdavSecrets && typeof parsed.webdavSecrets === 'object'
            ? parsed.webdavSecrets
            : undefined;
        const split: SplitState = { ...DEFAULT_SPLIT, ...(parsed.split ?? {}) };
        const windowBounds: WindowBounds = {
          width: 1320,
          height: 840,
          ...(parsed.windowBounds ?? {}),
        };
        const activeAccountId =
          parsed.activeAccountId && accounts.some((a) => a.id === parsed.activeAccountId)
            ? parsed.activeAccountId
            : (accounts[0]?.id ?? null);
        return {
          version: 2,
          accounts,
          settings,
          extensions,
          contextCards,
          webdavSecrets,
          activeAccountId,
          split,
          windowBounds,
        };
      }
    } catch {
      // Fall through to clean starter state if file is unreadable or corrupt
    }

    const starter = createStarterAccounts();
    const initial: PersistedConfig = {
      version: 2,
      accounts: starter,
      settings: { ...DEFAULT_SETTINGS },
      extensions: [],
      contextCards: [],
      activeAccountId: starter[0].id,
      split: { ...DEFAULT_SPLIT, primaryId: starter[0].id, secondaryId: starter[1].id },
      windowBounds: { width: 1320, height: 840 },
    };
    this.flushSync(initial);
    return initial;
  }

  private persist(target: PersistedConfig = this.data): void {
    this.data = target;
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
    }
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      void this.flushAsync();
    }, 350);
  }

  private async flushAsync(): Promise<void> {
    if (this.writeInFlight) {
      this.writeQueued = true;
      return;
    }
    this.writeInFlight = true;
    try {
      const payload = JSON.stringify(this.data, null, 2);
      const dir = path.dirname(this.filePath);
      await fs.promises.mkdir(dir, { recursive: true });
      const tmpPath = `${this.filePath}.tmp`;
      await fs.promises.writeFile(tmpPath, payload, 'utf-8');
      await fs.promises.rename(tmpPath, this.filePath);
    } catch (err) {
      console.error('Failed to persist MuseDesk config:', err);
    } finally {
      this.writeInFlight = false;
      if (this.writeQueued) {
        this.writeQueued = false;
        void this.flushAsync();
      }
    }
  }

  public flushSync(target: PersistedConfig = this.data): void {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    this.writeQueued = false;
    try {
      const dir = path.dirname(this.filePath);
      fs.mkdirSync(dir, { recursive: true });
      const tmpPath = `${this.filePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(target, null, 2), 'utf-8');
      fs.renameSync(tmpPath, this.filePath);
    } catch (err) {
      console.error('Failed to flush MuseDesk config synchronously:', err);
    }
  }

  getAll(): PersistedConfig {
    return this.data;
  }

  getAccounts(): Account[] {
    return this.data.accounts;
  }

  getAccount(id: string): Account | undefined {
    return this.data.accounts.find((a) => a.id === id);
  }

  createAccount(draft: AccountDraft): Account {
    const account: Account = {
      ...draft,
      id: crypto.randomUUID(),
      createdAt: Date.now(),
    };
    this.data.accounts = [...this.data.accounts, account];
    this.persist();
    return account;
  }

  updateAccount(id: string, patch: Partial<Account>): Account | undefined {
    let updated: Account | undefined;
    this.data.accounts = this.data.accounts.map((a) => {
      if (a.id !== id) return a;
      updated = { ...a, ...patch, id: a.id, createdAt: a.createdAt };
      return updated;
    });
    if (updated) this.persist();
    return updated;
  }

  deleteAccount(id: string): boolean {
    const prevLen = this.data.accounts.length;
    this.data.accounts = this.data.accounts.filter((a) => a.id !== id);
    if (this.data.accounts.length === prevLen) return false;

    if (this.data.activeAccountId === id) {
      this.data.activeAccountId = this.data.accounts[0]?.id ?? null;
    }
    if (this.data.split.primaryId === id) {
      this.data.split.primaryId = this.data.accounts[0]?.id ?? null;
    }
    if (this.data.split.secondaryId === id) {
      this.data.split.secondaryId =
        this.data.accounts.find((a) => a.id !== this.data.split.primaryId)?.id ?? null;
      if (!this.data.split.secondaryId) {
        this.data.split.enabled = false;
      }
    }
    this.data.extensions = (this.data.extensions ?? []).map((ext) => ({
      ...ext,
      installedAccountIds: ext.installedAccountIds.filter((aid) => aid !== id),
    }));
    this.persist();
    return true;
  }

  reorderAccounts(orderedIds: string[]): void {
    const map = new Map(this.data.accounts.map((a) => [a.id, a]));
    const reordered: Account[] = [];
    for (const id of orderedIds) {
      const item = map.get(id);
      if (item) {
        reordered.push(item);
        map.delete(id);
      }
    }
    for (const remaining of map.values()) {
      reordered.push(remaining);
    }
    this.data.accounts = reordered;
    this.persist();
  }

  setActiveAccountId(id: string | null): void {
    this.data.activeAccountId = id;
    this.persist();
  }

  getSettings(): AppSettings {
    return this.data.settings;
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    this.data.settings = { ...this.data.settings, ...patch };
    this.persist();
    return this.data.settings;
  }

  getSplit(): SplitState {
    return this.data.split;
  }

  updateSplit(patch: Partial<SplitState>, skipPersist = false): SplitState {
    const nextRatio =
      typeof patch.ratio === 'number'
        ? Math.min(0.75, Math.max(0.25, patch.ratio))
        : this.data.split.ratio;
    this.data.split = { ...this.data.split, ...patch, ratio: nextRatio };
    if (!skipPersist) {
      this.persist();
    }
    return this.data.split;
  }

  getWindowBounds(): WindowBounds {
    return this.data.windowBounds;
  }

  setWindowBounds(bounds: WindowBounds): void {
    this.data.windowBounds = bounds;
    this.persist();
  }

  exportConfig(): string {
    return JSON.stringify(
      {
        version: 1,
        accounts: this.data.accounts,
        settings: this.data.settings,
        extensions: this.data.extensions ?? [],
        contextCards: this.data.contextCards ?? [],
      },
      null,
      2
    );
  }

  getContextCards(): ContextCard[] {
    return this.data.contextCards ?? [];
  }

  getContextCard(id: string): ContextCard | undefined {
    return (this.data.contextCards ?? []).find((c) => c.id === id);
  }

  addContextCard(draft: ContextCardDraft): ContextCard {
    const now = Date.now();
    const card: ContextCard = {
      ...draft,
      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now,
    };
    this.data.contextCards = [card, ...(this.data.contextCards ?? [])];
    this.persist();
    return card;
  }

  updateContextCard(id: string, patch: Partial<ContextCard>): ContextCard | undefined {
    let updated: ContextCard | undefined;
    this.data.contextCards = (this.data.contextCards ?? []).map((card) => {
      if (card.id !== id) return card;
      updated = {
        ...card,
        ...patch,
        id: card.id,
        createdAt: card.createdAt,
        updatedAt: Date.now(),
      };
      return updated;
    });
    if (updated) this.persist();
    return updated;
  }

  deleteContextCard(id: string): boolean {
    const prev = this.data.contextCards?.length ?? 0;
    this.data.contextCards = (this.data.contextCards ?? []).filter((c) => c.id !== id);
    if (this.data.contextCards.length === prev) return false;
    this.persist();
    return true;
  }

  getWebDavSecrets(): { password: string; passphrase: string } {
    return {
      password: decodeSecret(this.data.webdavSecrets?.passwordEnc),
      passphrase: decodeSecret(this.data.webdavSecrets?.passphraseEnc),
    };
  }

  setWebDavSecrets(input: { password?: string; passphrase?: string }): void {
    const current = { ...(this.data.webdavSecrets ?? {}) };
    if (typeof input.password === 'string') {
      current.passwordEnc = input.password ? encodeSecret(input.password) : undefined;
    }
    if (typeof input.passphrase === 'string') {
      current.passphraseEnc = input.passphrase ? encodeSecret(input.passphrase) : undefined;
    }
    this.data.webdavSecrets = current;
    this.persist();
  }

  getWebDavPublicStatus(): WebDavSettingsPublic {
    return {
      url: this.data.settings.webdavUrl || '',
      username: this.data.settings.webdavUsername || '',
      hasPassword: Boolean(this.data.webdavSecrets?.passwordEnc),
      hasPassphrase: Boolean(this.data.webdavSecrets?.passphraseEnc),
      lastSyncAt: this.data.settings.webdavLastSyncAt,
    };
  }

  replaceMergedSyncData(
    accounts: Account[],
    extensions: SharedExtension[],
    contextCards: ContextCard[],
    settingsPatch: Partial<AppSettings>
  ): void {
    this.data.accounts = accounts;
    this.data.extensions = extensions;
    this.data.contextCards = contextCards;
    this.data.settings = {
      ...this.data.settings,
      ...settingsPatch,
      pinHash: this.data.settings.pinHash,
      webdavUrl: this.data.settings.webdavUrl,
      webdavUsername: this.data.settings.webdavUsername,
    };
    if (!this.data.activeAccountId || !accounts.some((a) => a.id === this.data.activeAccountId)) {
      this.data.activeAccountId = accounts[0]?.id ?? null;
    }
    this.persist();
  }

  getExtensions(): SharedExtension[] {
    return this.data.extensions ?? [];
  }

  getExtension(id: string): SharedExtension | undefined {
    return (this.data.extensions ?? []).find((e) => e.id === id);
  }

  addExtension(draft: SharedExtensionDraft): SharedExtension {
    const now = Date.now();
    const ext: SharedExtension = {
      ...draft,
      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now,
    };
    this.data.extensions = [...(this.data.extensions ?? []), ext];
    this.persist();
    return ext;
  }

  updateExtension(
    id: string,
    patch: Partial<SharedExtension>
  ): SharedExtension | undefined {
    let updated: SharedExtension | undefined;
    this.data.extensions = (this.data.extensions ?? []).map((ext) => {
      if (ext.id !== id) return ext;
      updated = {
        ...ext,
        ...patch,
        id: ext.id,
        createdAt: ext.createdAt,
        updatedAt: Date.now(),
      };
      return updated;
    });
    if (updated) this.persist();
    return updated;
  }

  deleteExtension(id: string): boolean {
    const prev = this.data.extensions?.length ?? 0;
    this.data.extensions = (this.data.extensions ?? []).filter((e) => e.id !== id);
    if (this.data.extensions.length === prev) return false;
    this.persist();
    return true;
  }

  upsertExtensionsFromAudit(
    accountId: string,
    items: SharedExtensionDraft[]
  ): number {
    if (items.length === 0) return 0;
    const current = [...(this.data.extensions ?? [])];
    const now = Date.now();
    let count = 0;

    for (const draft of items) {
      const idx = current.findIndex(
        (e) =>
          e.kind === draft.kind &&
          e.name.trim().toLowerCase() === draft.name.trim().toLowerCase()
      );
      if (idx >= 0) {
        const existing = current[idx];
        const mergedIds = Array.from(
          new Set([...existing.installedAccountIds, accountId])
        );
        current[idx] = {
          ...existing,
          description: draft.description || existing.description,
          mcpUrl: draft.mcpUrl || existing.mcpUrl,
          mcpTransport: draft.mcpTransport || existing.mcpTransport,
          mcpAuth: draft.mcpAuth || existing.mcpAuth,
          mcpCommand: draft.mcpCommand || existing.mcpCommand,
          skillContent: draft.skillContent || existing.skillContent,
          installedAccountIds: mergedIds,
          updatedAt: now,
        };
      } else {
        current.push({
          ...draft,
          id: crypto.randomUUID(),
          installedAccountIds: [accountId],
          sourceAccountId: accountId,
          createdAt: now,
          updatedAt: now,
        });
      }
      count += 1;
    }

    this.data.extensions = current;
    this.persist();
    return count;
  }

  importConfig(jsonText: string): { ok: boolean; count?: number; error?: string } {
    try {
      const parsed = JSON.parse(jsonText) as {
        accounts?: Partial<Account>[];
        settings?: Partial<AppSettings>;
        extensions?: SharedExtension[];
        contextCards?: ContextCard[];
      };
      if (!Array.isArray(parsed.accounts)) {
        return { ok: false, error: 'Falta o array accounts no arquivo de configuração' };
      }
      const imported: Account[] = parsed.accounts.map((item, idx) => ({
        id: typeof item.id === 'string' && item.id ? item.id : crypto.randomUUID(),
        name: typeof item.name === 'string' && item.name ? item.name : `Muse ${idx + 1}`,
        url: typeof item.url === 'string' && item.url ? item.url : DEFAULT_SETTINGS.defaultUrl,
        color: (item.color as Account['color']) ?? 'sage',
        avatarText:
          typeof item.avatarText === 'string' && item.avatarText
            ? item.avatarText.slice(0, 2)
            : String(idx + 1),
        avatarUrl: typeof item.avatarUrl === 'string' ? item.avatarUrl : undefined,
        accentHexLight:
          typeof item.accentHexLight === 'string' ? item.accentHexLight : undefined,
        accentHexDark:
          typeof item.accentHexDark === 'string' ? item.accentHexDark : undefined,
        scheduledTasks: Array.isArray(item.scheduledTasks)
          ? item.scheduledTasks
          : undefined,
        customName: Boolean(item.customName),
        customAvatar: Boolean(item.customAvatar),
        note: typeof item.note === 'string' ? item.note : '',
        group: typeof item.group === 'string' && item.group.trim() ? item.group.trim() : undefined,
        pinned: Boolean(item.pinned),
        proxyUrl: typeof item.proxyUrl === 'string' ? item.proxyUrl : '',
        userAgentMode:
          item.userAgentMode === 'auto' ||
          item.userAgentMode === 'chrome' ||
          item.userAgentMode === 'firefox' ||
          item.userAgentMode === 'custom'
            ? item.userAgentMode
            : undefined,
        customUserAgent:
          typeof item.customUserAgent === 'string' ? item.customUserAgent : undefined,
        zoomFactor: typeof item.zoomFactor === 'number' ? item.zoomFactor : 1,
        muted: Boolean(item.muted),
        createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now() + idx,
      }));
      this.data.accounts = imported;
      if (parsed.settings && typeof parsed.settings === 'object') {
        this.data.settings = { ...this.data.settings, ...parsed.settings };
      }
      if (Array.isArray(parsed.extensions)) {
        this.data.extensions = parsed.extensions;
      }
      if (Array.isArray(parsed.contextCards)) {
        this.data.contextCards = parsed.contextCards;
      }
      this.data.activeAccountId = imported[0]?.id ?? null;
      this.data.split = {
        ...DEFAULT_SPLIT,
        primaryId: imported[0]?.id ?? null,
        secondaryId: imported[1]?.id ?? null,
      };
      this.persist();
      return { ok: true, count: imported.length };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Falha ao analisar o JSON',
      };
    }
  }
}
