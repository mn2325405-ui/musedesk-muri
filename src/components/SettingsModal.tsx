import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Archive,
  ArrowUpCircle,
  CheckCircle2,
  Cloud,
  Download,
  ExternalLink,
  FolderArchive,
  Lock,
  MoonStar,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  ProxyTestResult,
  ThemeMode,
  UpdateState,
  WebDavSettingsPublic,
} from '../types';

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  webdavStatus: WebDavSettingsPublic;
  appVersion: string;
  totalMemoryMB: number;
  updateState: UpdateState;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<{ ok: boolean; error?: string }>;
  onHibernateInactive: () => Promise<void>;
  onCheckUpdates: () => Promise<void>;
  onInstallUpdate: () => void;
}

function formatSpeed(bytesPerSecond?: number): string {
  if (!bytesPerSecond || bytesPerSecond <= 0) return '';
  if (bytesPerSecond >= 1024 * 1024) {
    return `${(bytesPerSecond / (1024 * 1024)).toFixed(1)} MB/s`;
  }
  return `${Math.round(bytesPerSecond / 1024)} KB/s`;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  webdavStatus,
  appVersion,
  totalMemoryMB,
  updateState,
  onClose,
  onUpdateSettings,
  onHibernateInactive,
  onCheckUpdates,
  onInstallUpdate,
}) => {
  const [shortcutDraft, setShortcutDraft] = useState(settings.globalShortcut);
  const [quickAskShortcutDraft, setQuickAskShortcutDraft] = useState(settings.quickAskShortcut);
  const [screenshotShortcutDraft, setScreenshotShortcutDraft] = useState(
    settings.screenshotShortcut
  );
  const [proxyDraft, setProxyDraft] = useState(settings.globalProxyUrl);
  const [defaultUrlDraft, setDefaultUrlDraft] = useState(settings.defaultUrl);
  const [pinDraft, setPinDraft] = useState('');
  const [testingProxy, setTestingProxy] = useState(false);
  const [proxyResult, setProxyResult] = useState<ProxyTestResult | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [webdavUrlDraft, setWebdavUrlDraft] = useState(webdavStatus.url);
  const [webdavUserDraft, setWebdavUserDraft] = useState(webdavStatus.username);
  const [webdavPassDraft, setWebdavPassDraft] = useState('');
  const [webdavPassphraseDraft, setWebdavPassphraseDraft] = useState('');
  const [webdavStatusMsg, setWebdavStatusMsg] = useState<string | null>(null);
  const [webdavBusy, setWebdavBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setShortcutDraft(settings.globalShortcut);
    setQuickAskShortcutDraft(settings.quickAskShortcut);
    setScreenshotShortcutDraft(settings.screenshotShortcut);
    setProxyDraft(settings.globalProxyUrl);
    setDefaultUrlDraft(settings.defaultUrl);
    setWebdavUrlDraft(webdavStatus.url);
    setWebdavUserDraft(webdavStatus.username);
    setFeedback(null);
    setWebdavStatusMsg(null);
    // Sync drafts only when modal opens so typing doesn't get overwritten.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const handleSaveNetworkAndShortcut = async () => {
    const res = await onUpdateSettings({
      globalShortcut: shortcutDraft.trim(),
      quickAskShortcut: quickAskShortcutDraft.trim(),
      screenshotShortcut: screenshotShortcutDraft.trim(),
      globalProxyUrl: proxyDraft.trim(),
      defaultUrl: defaultUrlDraft.trim() || 'https://muse.ai',
    });
    if (res.ok) {
      setFeedback('Configurações salvas e aplicadas');
      setTimeout(() => setFeedback(null), 2500);
    } else {
      setFeedback(res.error || 'Falha ao salvar');
    }
  };

  const saveWebDavFromDrafts = async (): Promise<boolean> => {
    const res = await window.museDesk.saveWebDavConfig({
      url: webdavUrlDraft.trim(),
      username: webdavUserDraft.trim(),
      password: webdavPassDraft ? webdavPassDraft : undefined,
      passphrase: webdavPassphraseDraft ? webdavPassphraseDraft : undefined,
    });
    if (!res.ok) {
      setWebdavStatusMsg(res.error || 'Falha ao salvar a configuração do WebDAV');
      return false;
    }
    if (webdavPassDraft) setWebdavPassDraft('');
    if (webdavPassphraseDraft) setWebdavPassphraseDraft('');
    return true;
  };

  const handleExport = async () => {
    const json = await window.museDesk.exportConfig();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `musedesk-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = await window.museDesk.importConfig(text);
    setFeedback(
      res.ok ? `${res.count ?? 0} conta(s) importada(s) com sucesso` : res.error || 'Falha ao importar'
    );
    e.target.value = '';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[2px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[540px] max-h-[86vh] flex flex-col rounded-[22px] bg-[var(--wf-page)] border border-[var(--wf-hairline)] shadow-[var(--wf-shadow-page)] overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--wf-hairline)] flex items-center justify-between shrink-0">
          <div>
            <h2 className="font-editorial text-[19px] text-[var(--wf-ink)]">
              Muse<em className="italic text-[var(--wf-accent)]">Desk</em> Preferências
            </h2>
            <p className="text-[11.5px] text-[var(--wf-secondary)] mt-0.5">
              Atualizações, aparência, pré-carregamento, proxy e privacidade
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="wf-press w-8 h-8 rounded-full flex items-center justify-center text-[var(--wf-secondary)] hover:text-[var(--wf-ink)] hover:bg-[var(--wf-well)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          {/* Software Updates */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-semibold uppercase tracking-[1.2px] text-[var(--wf-accent)]">
                Atualização do app
              </h3>
              <span className="text-[11px] tabular-nums text-[var(--wf-tertiary)]">
                Versão atual v{appVersion}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 py-1">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-editorial text-[15.5px] text-[var(--wf-ink)]">
                    {updateState.status === 'checking'
                      ? 'Verificando nova versão…'
                      : updateState.status === 'available'
                        ? `Nova versão v${updateState.latestVersion} disponível`
                        : updateState.status === 'downloading'
                          ? `Baixando atualização (${updateState.downloadPercent ?? 0}%)`
                          : updateState.status === 'downloaded'
                            ? `v${updateState.latestVersion} baixada e pronta`
                            : updateState.status === 'up-to-date'
                              ? 'Você já está na versão mais recente'
                              : updateState.status === 'error'
                                ? 'Falha ao verificar atualizações'
                                : `MuseDesk v${appVersion}`}
                  </span>
                  {updateState.status === 'up-to-date' && (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--wf-accent)] shrink-0" />
                  )}
                  {(updateState.status === 'available' ||
                    updateState.status === 'downloaded') && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--wf-accent-soft)] text-[var(--wf-accent)]">
                      NEW
                    </span>
                  )}
                </div>
                {updateState.status === 'error' && updateState.errorMessage && (
                  <p className="text-[11px] text-[var(--wf-flag)] mt-0.5 break-all">
                    {updateState.errorMessage}
                  </p>
                )}
              </div>

              <div className="shrink-0 flex items-center gap-1.5">
                {updateState.status === 'available' && (
                  <button
                    type="button"
                    onClick={() =>
                      window.museDesk.openReleasesPage(updateState.releaseUrl)
                    }
                    className="wf-press h-8 px-3.5 rounded-full text-[12px] font-medium text-[var(--wf-on-accent)] bg-[var(--wf-accent)] hover:bg-[var(--wf-accent-hover)] inline-flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    {updateState.canAutoInstall
                      ? 'Baixando em segundo plano…'
                      : 'Ver a nova versão no GitHub'}
                  </button>
                )}

                {updateState.status === 'downloaded' && (
                  <button
                    type="button"
                    onClick={onInstallUpdate}
                    className="wf-press h-8 px-3.5 rounded-full text-[12px] font-medium text-[var(--wf-on-accent)] bg-[var(--wf-accent)] hover:bg-[var(--wf-accent-hover)] inline-flex items-center gap-1.5"
                  >
                    <ArrowUpCircle className="w-3.5 h-3.5" />
                    Reiniciar e instalar agora
                  </button>
                )}

                {(updateState.status === 'idle' ||
                  updateState.status === 'up-to-date' ||
                  updateState.status === 'error' ||
                  updateState.status === 'checking') && (
                  <button
                    type="button"
                    disabled={updateState.status === 'checking'}
                    onClick={() => void onCheckUpdates()}
                    className="wf-press h-8 px-3.5 rounded-full text-[12px] font-medium bg-[var(--wf-well)] hover:bg-[var(--wf-well-hover)] text-[var(--wf-ink)] inline-flex items-center gap-1.5 disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${
                        updateState.status === 'checking' ? 'animate-spin' : ''
                      }`}
                    />
                    {updateState.status === 'checking' ? 'Verificando…' : 'Verificar atualizações'}
                  </button>
                )}
              </div>
            </div>

            {updateState.status === 'downloading' && (
              <div className="space-y-1">
                <div className="h-1.5 w-full rounded-full bg-[var(--wf-well)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[var(--wf-accent)] transition-all duration-200"
                    style={{ width: `${updateState.downloadPercent ?? 0}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10.5px] text-[var(--wf-tertiary)] tabular-nums">
                  <span>{formatSpeed(updateState.bytesPerSecond)}</span>
                  <span>{updateState.downloadPercent ?? 0}%</span>
                </div>
              </div>
            )}

            {updateState.releaseNotes &&
              (updateState.status === 'available' ||
                updateState.status === 'downloading' ||
                updateState.status === 'downloaded' ||
                updateState.status === 'up-to-date') && (
                <div className="p-3 rounded-xl bg-[var(--wf-well)] border border-[var(--wf-hairline)] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[var(--wf-ink)]">
                      v{updateState.latestVersion || updateState.currentVersion} Novidades
                    </span>
                    <button
                      type="button"
                      onClick={() => window.museDesk.openReleasesPage(updateState.releaseUrl)}
                      className="inline-flex items-center gap-1 text-[10.5px] text-[var(--wf-accent)] hover:underline"
                    >
                      <ExternalLink className="w-3 h-3" />
                      Ver página de lançamento
                    </button>
                  </div>
                  <div className="text-[11.5px] text-[var(--wf-secondary)] whitespace-pre-wrap max-h-40 overflow-y-auto leading-relaxed select-text">
                    {updateState.releaseNotes}
                  </div>
                </div>
              )}

            {updateState.status === 'error' && (
              <button
                type="button"
                onClick={() => window.museDesk.openReleasesPage()}
                className="inline-flex items-center gap-1 text-[11px] text-[var(--wf-accent)] hover:underline"
              >
                <ExternalLink className="w-3 h-3" />
                Abrir GitHub Releases no navegador
              </button>
            )}

            <label className="flex items-center justify-between py-1 cursor-pointer">
              <span className="text-[12.5px] text-[var(--wf-ink)]">
                Verificar e baixar atualizações ao abrir
              </span>
              <input
                type="checkbox"
                checked={settings.autoCheckUpdates}
                onChange={(e) =>
                  void onUpdateSettings({ autoCheckUpdates: e.target.checked })
                }
                className="w-4 h-4 accent-[var(--wf-accent)]"
              />
            </label>
          </section>

          {/* Appearance */}
          <section className="space-y-3 pt-4 border-t border-[var(--wf-hairline)]">
            <h3 className="text-[11px] font-semibold uppercase tracking-[1.2px] text-[var(--wf-accent)]">
              Aparência e material
            </h3>

            {/* Warm Folio Segmented Well Capsule */}
            <div className="p-1 rounded-full bg-[var(--wf-well)] grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'light', label: 'Claro (papel)' },
                  { id: 'dark', label: 'Escuro' },
                  { id: 'system', label: 'Seguir o sistema' },
                ] as { id: ThemeMode; label: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void onUpdateSettings({ theme: item.id })}
                  className={`h-8 rounded-full text-[12.5px] transition-all ${
                    settings.theme === item.id
                      ? 'bg-[var(--wf-page)] text-[var(--wf-ink)] font-semibold shadow-xs'
                      : 'text-[var(--wf-secondary)] hover:text-[var(--wf-ink)]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-[12px] text-[var(--wf-secondary)] mb-1">
                URL padrão para novas contas
              </label>
              <input
                type="text"
                value={defaultUrlDraft}
                onChange={(e) => setDefaultUrlDraft(e.target.value)}
                className="w-full h-9 px-3.5 rounded-xl bg-[var(--wf-well)] text-[12.5px] text-[var(--wf-ink)] outline-none select-text"
              />
            </div>

            <label className="flex items-center justify-between py-1 cursor-pointer">
              <div>
                <div className="text-[12.5px] text-[var(--wf-ink)]">
                  Adaptar cor de destaque ao avatar do Muse
                </div>
                <div className="text-[11px] text-[var(--wf-tertiary)]">
                  Muda a fita e os detalhes conforme a cor principal do personagem atual
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.dynamicAccent}
                onChange={(e) => void onUpdateSettings({ dynamicAccent: e.target.checked })}
                className="w-4 h-4 accent-[var(--wf-accent)]"
              />
            </label>

            <label className="flex items-center justify-between py-1 cursor-pointer">
              <div>
                <div className="text-[12.5px] text-[var(--wf-ink)]">
                  Material translúcido Mica do Windows 11
                </div>
                <div className="text-[11px] text-[var(--wf-tertiary)]">
                  Deixa a barra lateral e o título translúcidos, mostrando o papel de parede
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.enableMica}
                onChange={(e) => void onUpdateSettings({ enableMica: e.target.checked })}
                className="w-4 h-4 accent-[var(--wf-accent)]"
              />
            </label>
          </section>

          {/* Speed & Memory Optimization */}
          <section className="space-y-3 pt-4 border-t border-[var(--wf-hairline)]">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-[11px] font-semibold uppercase tracking-[1.2px] text-[var(--wf-accent)]">
                  Velocidade e hibernação de memória
                </h3>
                {totalMemoryMB > 0 && (
                  <p className="text-[11px] text-[var(--wf-tertiary)] tabular-nums mt-0.5">
                    Contas ativas usando cerca de {totalMemoryMB} MB no total
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => void onHibernateInactive()}
                className="wf-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11.5px] font-medium bg-[var(--wf-well)] hover:bg-[var(--wf-well-hover)] text-[var(--wf-ink)]"
              >
                <MoonStar className="w-3.5 h-3.5 text-[var(--wf-accent)]" />
                Hibernar contas em segundo plano agora
              </button>
            </div>

            <label className="flex items-center justify-between py-1 cursor-pointer">
              <div>
                <div className="text-[12.5px] text-[var(--wf-ink)]">
                  Pré-carregar as outras contas em segundo plano (recomendado)
                </div>
                <div className="text-[11px] text-[var(--wf-tertiary)]">
                  Ao abrir a conta principal, pré-carrega as demais contas Muse para trocar sem espera
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.preloadAccounts}
                onChange={(e) =>
                  void onUpdateSettings({ preloadAccounts: e.target.checked })
                }
                className="w-4 h-4 accent-[var(--wf-accent)]"
              />
            </label>

            <div className="flex items-center justify-between py-1">
              <span className="text-[12.5px] text-[var(--wf-ink)]">
                Hibernar contas ociosas automaticamente (exceto fixadas)
              </span>
              <select
                value={settings.autoHibernateMinutes}
                onChange={(e) =>
                  void onUpdateSettings({ autoHibernateMinutes: Number(e.target.value) })
                }
                className="h-8 px-3 rounded-full bg-[var(--wf-well)] border border-[var(--wf-hairline)] text-[12px] text-[var(--wf-ink)] outline-none"
              >
                <option value={0}>Desligado</option>
                <option value={5}>5 minutos</option>
                <option value={10}>10 minutos</option>
                <option value={15}>15 minutos</option>
                <option value={30}>30 minutos</option>
                <option value={60}>60 minutos</option>
              </select>
            </div>

            <div className="flex items-center justify-between py-1">
              <div>
                <div className="text-[12.5px] text-[var(--wf-ink)]">
                  Máximo de contas ativas ao mesmo tempo
                </div>
                <div className="text-[11px] text-[var(--wf-tertiary)]">
                  Acima do limite, hiberna sozinho as contas em segundo plano menos usadas (exceto fixadas) e alivia o travamento com várias contas
                </div>
              </div>
              <select
                value={settings.maxActiveAccounts ?? 3}
                onChange={(e) =>
                  void onUpdateSettings({ maxActiveAccounts: Number(e.target.value) })
                }
                className="h-8 px-3 rounded-full bg-[var(--wf-well)] border border-[var(--wf-hairline)] text-[12px] text-[var(--wf-ink)] outline-none"
              >
                <option value={2}>Até 2 (mais leve)</option>
                <option value={3}>Até 3 (recomendado)</option>
                <option value={4}>Até 4</option>
                <option value={0}>Sem limite</option>
              </select>
            </div>
          </section>

          {/* Desktop & Proxy */}
          <section className="space-y-3 pt-4 border-t border-[var(--wf-hairline)]">
            <h3 className="text-[11px] font-semibold uppercase tracking-[1.2px] text-[var(--wf-accent)]">
              Comportamento no desktop e proxy global
            </h3>

            <label className="flex items-center justify-between py-1 cursor-pointer">
              <span className="text-[12.5px] text-[var(--wf-ink)]">
                Ao fechar a janela, minimizar para a bandeja do sistema
              </span>
              <input
                type="checkbox"
                checked={settings.minimizeToTray}
                onChange={(e) => void onUpdateSettings({ minimizeToTray: e.target.checked })}
                className="w-4 h-4 accent-[var(--wf-accent)]"
              />
            </label>

            <label className="flex items-center justify-between py-1 cursor-pointer">
              <span className="text-[12.5px] text-[var(--wf-ink)]">
                Avisar no Windows quando uma conta terminar de responder
              </span>
              <input
                type="checkbox"
                checked={settings.notifyOnReplyComplete}
                onChange={(e) =>
                  void onUpdateSettings({ notifyOnReplyComplete: e.target.checked })
                }
                className="w-4 h-4 accent-[var(--wf-accent)]"
              />
            </label>

            <label className="flex items-center justify-between py-1 cursor-pointer">
              <span className="text-[12.5px] text-[var(--wf-ink)]">
                Silenciar o alerta de não lidas das contas em segundo plano
              </span>
              <input
                type="checkbox"
                checked={settings.muteNotifications}
                onChange={(e) => void onUpdateSettings({ muteNotifications: e.target.checked })}
                className="w-4 h-4 accent-[var(--wf-accent)]"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] text-[var(--wf-secondary)] mb-1">
                  Atalho global para abrir
                </label>
                <input
                  type="text"
                  value={shortcutDraft}
                  onChange={(e) => setShortcutDraft(e.target.value)}
                  placeholder="Alt+Shift+M"
                  className="w-full h-9 px-3.5 rounded-xl bg-[var(--wf-well)] text-[12.5px] text-[var(--wf-ink)] outline-none select-text"
                />
              </div>
              <div>
                <label className="block text-[12px] text-[var(--wf-secondary)] mb-1">
                  {'Atalho da pergunta rápida (Quick Ask)'}
                </label>
                <input
                  type="text"
                  value={quickAskShortcutDraft}
                  onChange={(e) => setQuickAskShortcutDraft(e.target.value)}
                  placeholder="Alt+Shift+Q"
                  className="w-full h-9 px-3.5 rounded-xl bg-[var(--wf-well)] text-[12.5px] text-[var(--wf-ink)] outline-none select-text"
                />
              </div>
              <div>
                <label className="block text-[12px] text-[var(--wf-secondary)] mb-1">
                  {'Atalho da captura de tela'}
                </label>
                <input
                  type="text"
                  value={screenshotShortcutDraft}
                  onChange={(e) => setScreenshotShortcutDraft(e.target.value)}
                  placeholder="Alt+Shift+S"
                  className="w-full h-9 px-3.5 rounded-xl bg-[var(--wf-well)] text-[12.5px] text-[var(--wf-ink)] outline-none select-text"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[12px] text-[var(--wf-secondary)]">
                    Proxy padrão global (vazio = usar o do sistema)
                  </label>
                  <button
                    type="button"
                    disabled={testingProxy}
                    onClick={async () => {
                      setTestingProxy(true);
                      try {
                        const res = await window.museDesk.testProxy(proxyDraft);
                        setProxyResult(res);
                      } finally {
                        setTestingProxy(false);
                      }
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--wf-accent)] hover:underline disabled:opacity-50"
                  >
                    <Activity className="w-3 h-3" />
                    {testingProxy ? 'Testando…' : 'Testar'}
                  </button>
                </div>
                <input
                  type="text"
                  value={proxyDraft}
                  onChange={(e) => {
                    setProxyDraft(e.target.value);
                    setProxyResult(null);
                  }}
                  placeholder="http://127.0.0.1:7890"
                  className="w-full h-9 px-3.5 rounded-xl bg-[var(--wf-well)] text-[12.5px] text-[var(--wf-ink)] outline-none select-text"
                />
                {proxyResult && (
                  <p
                    className={`text-[10.5px] mt-1 ${
                      proxyResult.ok ? 'text-[var(--wf-accent)]' : 'text-[var(--wf-flag)]'
                    }`}
                  >
                    {proxyResult.ok
                      ? `✓ ${proxyResult.latencyMs}ms${proxyResult.region ? ` · ${proxyResult.region}` : ''}${proxyResult.ip ? ` (${proxyResult.ip})` : ''}`
                      : `✗ ${proxyResult.error || 'Falha de conexão'}`}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11.5px] text-[var(--wf-accent)]">{feedback ?? ''}</span>
              <button
                type="button"
                onClick={() => void handleSaveNetworkAndShortcut()}
                className="wf-press h-8 px-4 rounded-full text-[12px] font-medium text-[var(--wf-on-accent)] bg-[var(--wf-accent)] hover:bg-[var(--wf-accent-hover)]"
              >
                Aplicar rede e atalho
              </button>
            </div>
          </section>

          {/* Privacy Lock */}
          <section className="space-y-3 pt-4 border-t border-[var(--wf-hairline)]">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-semibold uppercase tracking-[1.2px] text-[var(--wf-accent)]">
                Bloqueio de privacidade (PIN)
              </h3>
              {settings.pinHash && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--wf-accent)]">
                  <Lock className="w-3 h-3" />
                  Ativado
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="password"
                value={pinDraft}
                onChange={(e) => setPinDraft(e.target.value)}
                placeholder={settings.pinHash ? 'Digite o novo PIN para alterar…' : 'Defina o PIN de bloqueio…'}
                className="flex-1 h-9 px-3.5 rounded-xl bg-[var(--wf-well)] text-[12.5px] text-[var(--wf-ink)] outline-none select-text"
              />
              <button
                type="button"
                disabled={!pinDraft.trim()}
                onClick={async () => {
                  await window.museDesk.setPin(pinDraft);
                  setPinDraft('');
                  setFeedback('PIN de bloqueio salvo');
                }}
                className="wf-press h-9 px-4 rounded-full text-[12px] font-medium text-[var(--wf-on-accent)] bg-[var(--wf-accent)] hover:bg-[var(--wf-accent-hover)] disabled:opacity-40"
              >
                {settings.pinHash ? 'Atualizar PIN' : 'Ativar bloqueio'}
              </button>
              {settings.pinHash && (
                <button
                  type="button"
                  onClick={async () => {
                    await window.museDesk.clearPin();
                    setFeedback('Bloqueio de privacidade desativado');
                  }}
                  className="wf-press h-9 px-3.5 rounded-full text-[12px] font-medium bg-[var(--wf-well)] hover:bg-[var(--wf-flag)]/12 hover:text-[var(--wf-flag)] text-[var(--wf-secondary)]"
                >
                  Remover
                </button>
              )}
            </div>

            {settings.pinHash && (
              <div className="flex items-center justify-between py-1">
                <span className="text-[12.5px] text-[var(--wf-ink)]">
                  Bloquear automaticamente quando o PC ficar ocioso
                </span>
                <select
                  value={settings.autoLockMinutes}
                  onChange={(e) =>
                    void onUpdateSettings({ autoLockMinutes: Number(e.target.value) })
                  }
                  className="h-8 px-3 rounded-full bg-[var(--wf-well)] border border-[var(--wf-hairline)] text-[12px] text-[var(--wf-ink)] outline-none"
                >
                  <option value={0}>Desligado</option>
                  <option value={5}>5 minutos</option>
                  <option value={15}>15 minutos</option>
                  <option value={30}>30 minutos</option>
                </select>
              </div>
            )}
          </section>

          {/* Encrypted WebDAV Sync */}
          <section className="space-y-2.5 pt-4 border-t border-[var(--wf-hairline)]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Cloud className="w-3.5 h-3.5 text-[var(--wf-accent)]" />
                <h3 className="text-[11px] font-semibold uppercase tracking-[1.2px] text-[var(--wf-accent)]">
                  {'Sincronização WebDAV criptografada (AES-256)'}
                </h3>
              </div>
              {webdavStatus.lastSyncAt && (
                <span className="text-[10.5px] text-[var(--wf-tertiary)] tabular-nums">
                  {'Última sincronização: '}
                  {new Date(webdavStatus.lastSyncAt).toLocaleString()}
                </span>
              )}
            </div>

            <p className="text-[11px] text-[var(--wf-tertiary)]">
              {'Sincroniza contas, biblioteca de Skills/MCP e cartões de contexto com criptografia AES-256-GCM feita no seu computador (não sobe cookies de login nem o PIN; a URL de proxy das contas vai dentro do pacote criptografado).'}
            </p>

            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="text"
                value={webdavUrlDraft}
                onChange={(e) => setWebdavUrlDraft(e.target.value)}
                placeholder="https://seu-nextcloud.exemplo/remote.php/dav/files/usuario/MuseDesk/"
                className="col-span-2 h-8.5 px-3 rounded-xl bg-[var(--wf-well)] text-[12px] text-[var(--wf-ink)] outline-none select-text"
              />
              <input
                type="text"
                value={webdavUserDraft}
                onChange={(e) => setWebdavUserDraft(e.target.value)}
                placeholder={'Usuário do WebDAV'}
                className="h-8.5 px-3 rounded-xl bg-[var(--wf-well)] text-[12px] text-[var(--wf-ink)] outline-none select-text"
              />
              <input
                type="password"
                value={webdavPassDraft}
                onChange={(e) => setWebdavPassDraft(e.target.value)}
                placeholder={
                  webdavStatus.hasPassword
                    ? 'Senha de aplicativo (já salva; deixe vazio pra manter)'
                    : 'Senha de aplicativo do WebDAV'
                }
                className="h-8.5 px-3 rounded-xl bg-[var(--wf-well)] text-[12px] text-[var(--wf-ink)] outline-none select-text"
              />
              <input
                type="password"
                value={webdavPassphraseDraft}
                onChange={(e) => setWebdavPassphraseDraft(e.target.value)}
                placeholder={
                  webdavStatus.hasPassphrase
                    ? 'Senha de criptografia (já salva; deixe vazio pra manter)'
                    : 'Senha de criptografia (você inventa; igual em todos os aparelhos)'
                }
                className="col-span-2 h-8.5 px-3 rounded-xl bg-[var(--wf-well)] text-[12px] text-[var(--wf-ink)] outline-none select-text"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                disabled={webdavBusy}
                onClick={async () => {
                  setWebdavBusy(true);
                  setWebdavStatusMsg(null);
                  try {
                    const ok = await saveWebDavFromDrafts();
                    if (!ok) return;
                    const res = await window.museDesk.testWebDavConnection();
                    setWebdavStatusMsg(
                      res.ok
                        ? res.error || 'Conexão com o WebDAV OK'
                        : res.error || 'Falha na conexão'
                    );
                  } finally {
                    setWebdavBusy(false);
                  }
                }}
                className="wf-press h-8 px-3 rounded-full bg-[var(--wf-well)] hover:bg-[var(--wf-well-hover)] text-[11.5px] font-medium text-[var(--wf-ink)] disabled:opacity-40"
              >
                {'Testar'}
              </button>
              <button
                type="button"
                disabled={webdavBusy}
                onClick={async () => {
                  setWebdavBusy(true);
                  setWebdavStatusMsg(null);
                  try {
                    const ok = await saveWebDavFromDrafts();
                    if (!ok) return;
                    const res = await window.museDesk.pushWebDavSync();
                    setWebdavStatusMsg(
                      res.ok
                        ? 'Criptografado e enviado pro WebDAV'
                        : res.error || 'Falha no envio'
                    );
                  } finally {
                    setWebdavBusy(false);
                  }
                }}
                className="wf-press h-8 px-3.5 rounded-full bg-[var(--wf-accent)] hover:bg-[var(--wf-accent-hover)] text-[11.5px] font-medium text-[var(--wf-page)] disabled:opacity-40"
              >
                {'Salvar e enviar'}
              </button>
              <button
                type="button"
                disabled={webdavBusy}
                onClick={async () => {
                  setWebdavBusy(true);
                  setWebdavStatusMsg(null);
                  try {
                    const ok = await saveWebDavFromDrafts();
                    if (!ok) return;
                    const res = await window.museDesk.pullWebDavSync();
                    setWebdavStatusMsg(
                      res.ok
                        ? `Mesclado: ${res.accountsMerged ?? 0} conta(s), ${res.extensionsMerged ?? 0} skill/MCP, ${res.cardsMerged ?? 0} cartão(ões)`
                        : res.error || 'Falha ao baixar'
                    );
                  } finally {
                    setWebdavBusy(false);
                  }
                }}
                className="wf-press h-8 px-3.5 rounded-full bg-[var(--wf-well)] hover:bg-[var(--wf-well-hover)] text-[11.5px] font-medium text-[var(--wf-ink)] disabled:opacity-40"
              >
                {'Baixar e mesclar'}
              </button>
            </div>

            {webdavStatusMsg && (
              <p className="text-[11px] text-[var(--wf-accent)]">{webdavStatusMsg}</p>
            )}
          </section>

          {/* Backup */}
          <section className="space-y-2.5 pt-4 border-t border-[var(--wf-hairline)]">
            <h3 className="text-[11px] font-semibold uppercase tracking-[1.2px] text-[var(--wf-accent)]">
              Backup de configurações e migração
            </h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleExport()}
                className="wf-press flex-1 h-9 rounded-full bg-[var(--wf-well)] hover:bg-[var(--wf-well-hover)] text-[12px] font-medium text-[var(--wf-ink)] flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Exportar configurações (JSON)
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="wf-press flex-1 h-9 rounded-full bg-[var(--wf-well)] hover:bg-[var(--wf-well-hover)] text-[12px] font-medium text-[var(--wf-ink)] flex items-center justify-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                Importar configurações (JSON)
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={(e) => void handleImportFile(e)}
                className="hidden"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  const res = await window.museDesk.backupEnvironment();
                  if (res.ok) setFeedback(`Ambiente completo salvo em ${res.path}`);
                  else if (res.error) setFeedback(res.error);
                }}
                className="wf-press flex-1 h-9 rounded-full bg-[var(--wf-well)] hover:bg-[var(--wf-well-hover)] text-[12px] font-medium text-[var(--wf-ink)] flex items-center justify-center gap-1.5"
              >
                <Archive className="w-3.5 h-3.5 text-[var(--wf-accent)]" />
                Empacotar ambiente completo (.zip, com logins)
              </button>
              <button
                type="button"
                onClick={async () => {
                  const res = await window.museDesk.restoreEnvironment();
                  if (res.error) setFeedback(res.error);
                }}
                className="wf-press flex-1 h-9 rounded-full bg-[var(--wf-well)] hover:bg-[var(--wf-well-hover)] text-[12px] font-medium text-[var(--wf-ink)] flex items-center justify-center gap-1.5"
              >
                <FolderArchive className="w-3.5 h-3.5" />
                Restaurar ambiente de um .zip
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
