import { BrowserWindow, app, shell } from 'electron';
import { autoUpdater } from 'electron-updater';
import type { UpdateState } from '../src/types';

/**
 * Auto-atualização da versão da MURIEL, a partir do GitHub DELA.
 *
 * O app verifica as releases de mn2325405-ui/musedesk-muri — nunca o
 * repositório do autor original. Quem publica lá é o Muhzinho, depois
 * de revisar o que o autor mudou e trazer pra versão dela preservando
 * as melhorias (pt-BR, tema preto/vermelho, só muse.ai, recursos
 * dela, pasta de dados fixa sem relogar). Havendo versão nova, o app
 * baixa em segundo plano e instala ao fechar (ou na hora, pelo botão
 * "Reiniciar e instalar agora"), sem ela trocar arquivo na mão.
 *
 * A configuração autoCheckUpdates continua mandando na verificação ao
 * abrir; a verificação manual em Configurações funciona sempre.
 * Na versão portátil não há auto-instalação (o instalador NSIS é quem
 * se atualiza sozinho): ela só avisa que saiu versão nova.
 */
const UPDATE_OWNER = 'mn2325405-ui';
const UPDATE_REPO = 'musedesk-muri';
const RELEASES_PAGE = `https://github.com/${UPDATE_OWNER}/${UPDATE_REPO}/releases`;

function formatReleaseNotes(raw: unknown): string | undefined {
  let text = '';
  if (typeof raw === 'string') {
    text = raw;
  } else if (Array.isArray(raw)) {
    text = raw
      .map((item) =>
        item && typeof item === 'object' && 'note' in item
          ? String((item as { note?: unknown }).note ?? '')
          : ''
      )
      .filter(Boolean)
      .join('\n\n');
  }
  text = text
    .replace(/<[^>]+>/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!text) return undefined;
  return text.length > 4000 ? `${text.slice(0, 4000)}…` : text;
}

export class UpdateService {
  private mainWindow: BrowserWindow;
  private onBeforeInstall: () => void;
  private startupTimer: NodeJS.Timeout | null = null;
  private state: UpdateState;
  private silentOnError = false;
  private checking = false;

  constructor(mainWindow: BrowserWindow, onBeforeInstall: () => void) {
    this.mainWindow = mainWindow;
    this.onBeforeInstall = onBeforeInstall;
    this.state = {
      status: 'idle',
      currentVersion: app.getVersion(),
      canAutoInstall: this.canAutoInstall(),
    };
    if (app.isPackaged) {
      this.configureAutoUpdater();
    }
  }

  /** Só a versão instalada (NSIS) se atualiza sozinha; a portátil, não. */
  private canAutoInstall(): boolean {
    return app.isPackaged && !process.env.PORTABLE_EXECUTABLE_FILE;
  }

  private configureAutoUpdater(): void {
    autoUpdater.autoDownload = this.canAutoInstall();
    autoUpdater.autoInstallOnAppQuit = this.canAutoInstall();
    autoUpdater.allowPrerelease = false;
    autoUpdater.allowDowngrade = false;
    autoUpdater.setFeedURL({
      provider: 'github',
      owner: UPDATE_OWNER,
      repo: UPDATE_REPO,
    });

    autoUpdater.on('checking-for-update', () => {
      this.emitState({ status: 'checking', errorMessage: undefined });
    });
    autoUpdater.on('update-available', (info) => {
      this.emitState({
        status: 'available',
        latestVersion: info.version,
        releaseNotes: formatReleaseNotes(info.releaseNotes),
        releaseUrl: `${RELEASES_PAGE}/tag/v${info.version}`,
        downloadPercent: 0,
        checkedAt: Date.now(),
        errorMessage: undefined,
      });
    });
    autoUpdater.on('update-not-available', (info) => {
      this.emitState({
        status: 'up-to-date',
        latestVersion: info.version,
        releaseNotes: formatReleaseNotes(info.releaseNotes),
        releaseUrl: `${RELEASES_PAGE}/tag/v${info.version}`,
        checkedAt: Date.now(),
        errorMessage: undefined,
      });
    });
    autoUpdater.on('download-progress', (progress) => {
      this.emitState({
        status: 'downloading',
        downloadPercent: Math.round(progress.percent),
        bytesPerSecond: progress.bytesPerSecond,
        errorMessage: undefined,
      });
    });
    autoUpdater.on('update-downloaded', (event) => {
      this.emitState({
        status: 'downloaded',
        latestVersion: event.version,
        releaseNotes: formatReleaseNotes(event.releaseNotes),
        releaseUrl: `${RELEASES_PAGE}/tag/v${event.version}`,
        downloadPercent: 100,
        checkedAt: Date.now(),
        errorMessage: undefined,
      });
    });
    autoUpdater.on('error', (err) => {
      if (this.silentOnError) {
        this.emitState({ status: 'idle', errorMessage: undefined });
        return;
      }
      this.emitState({
        status: 'error',
        errorMessage: `Não consegui verificar atualizações. Confira a conexão e tente de novo. (${err.message})`,
        checkedAt: Date.now(),
      });
    });
  }

  private emitState(patch: Partial<UpdateState>): UpdateState {
    this.state = { ...this.state, ...patch, canAutoInstall: this.canAutoInstall() };
    if (!this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send('update:state', this.state);
    }
    return this.state;
  }

  public getState(): UpdateState {
    return this.state;
  }

  public scheduleStartupCheck(enabled: boolean): void {
    if (!enabled) return;
    if (this.startupTimer) clearTimeout(this.startupTimer);
    this.startupTimer = setTimeout(() => {
      void this.checkForUpdates(true);
    }, 6000);
  }

  public async checkForUpdates(silentOnError = false): Promise<UpdateState> {
    if (!app.isPackaged) {
      // Desenvolvimento: sem app-update.yml, o updater fica desligado.
      return this.emitState({
        status: 'up-to-date',
        latestVersion: this.state.currentVersion,
        checkedAt: Date.now(),
        errorMessage: undefined,
      });
    }
    if (this.checking) return this.state;
    this.checking = true;
    this.silentOnError = silentOnError;
    try {
      await autoUpdater.checkForUpdates();
    } catch {
      // O evento 'error' já atualizou o estado (respeitando o silêncio).
    } finally {
      this.checking = false;
      this.silentOnError = false;
    }
    return this.state;
  }

  public async downloadUpdate(): Promise<void> {
    if (!this.canAutoInstall()) return;
    if (this.state.status !== 'available' && this.state.status !== 'error') return;
    this.silentOnError = false;
    try {
      await autoUpdater.downloadUpdate();
    } catch {
      // O evento 'error' já atualizou o estado.
    }
  }

  public installUpdate(): void {
    if (!this.canAutoInstall() || this.state.status !== 'downloaded') return;
    this.onBeforeInstall();
    // Instala em silêncio e reabre o app já na versão nova.
    autoUpdater.quitAndInstall(true, true);
  }

  public openReleasesPage(url?: string): void {
    const target =
      url && url.startsWith(`${RELEASES_PAGE}/`) ? url : RELEASES_PAGE;
    void shell.openExternal(target);
  }

  public dispose(): void {
    if (this.startupTimer) {
      clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }
    autoUpdater.removeAllListeners();
  }
}
