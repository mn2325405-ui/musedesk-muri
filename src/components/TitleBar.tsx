import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpCircle,
  Blocks,
  BookUser,
  CalendarClock,
  Camera,
  Columns2,
  Copy,
  Download,
  Globe,
  Lock,
  Maximize2,
  Minimize2,
  Minus,
  PanelLeft,
  Pin,
  Plus,
  RotateCw,
  Search,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { EDITORIAL_SWATCHES } from '../theme/tokens';
import type { Account, AccountRuntimeState, SplitState } from '../types';
import { DefaultMuseAvatar } from './DefaultMuseAvatar';

interface TitleBarProps {
  accounts: Account[];
  focusedAccount: Account | null;
  focusedRuntime: AccountRuntimeState | null;
  sidebarCollapsed: boolean;
  split: SplitState;
  isMaximized: boolean;
  isAlwaysOnTop: boolean;
  isMiniMode: boolean;
  hasPin: boolean;
  totalTaskCount: number;
  extensionsCount: number;
  contextCardsCount: number;
  updateDownloadedVersion?: string;
  hasDownloads: boolean;
  downloadsOpen: boolean;
  findOpen: boolean;
  onToggleSidebar: () => void;
  onSelectAccount: (id: string) => void;
  onToggleFind: () => void;
  onToggleDownloads: () => void;
  onOpenCommandPalette: () => void;
  onOpenTasks: () => void;
  onOpenExtensions: () => void;
  onOpenContextCards: () => void;
  onToggleSplit: (secondaryId?: string) => void;
  onCreateTab: () => void;
  onToggleAlwaysOnTop: () => void;
  onToggleMiniMode: () => void;
  onLockApp: () => void;
  onInstallUpdate: () => void;
}

function extractHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export const TitleBar: React.FC<TitleBarProps> = React.memo(({
  accounts,
  focusedAccount,
  focusedRuntime,
  sidebarCollapsed,
  split,
  isMaximized,
  isAlwaysOnTop,
  isMiniMode,
  hasPin,
  totalTaskCount,
  extensionsCount,
  contextCardsCount,
  updateDownloadedVersion,
  hasDownloads,
  downloadsOpen,
  findOpen,
  onToggleSidebar,
  onSelectAccount,
  onToggleFind,
  onToggleDownloads,
  onOpenCommandPalette,
  onOpenTasks,
  onOpenExtensions,
  onOpenContextCards,
  onToggleSplit,
  onCreateTab,
  onToggleAlwaysOnTop,
  onToggleMiniMode,
  onLockApp,
  onInstallUpdate,
}) => {
  const [urlInput, setUrlInput] = useState(
    focusedRuntime?.currentUrl || focusedAccount?.url || ''
  );
  const [isEditingUrl, setIsEditingUrl] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isEditingUrl) {
      setUrlInput(focusedRuntime?.currentUrl || focusedAccount?.url || '');
    }
  }, [focusedRuntime?.currentUrl, focusedAccount?.url, isEditingUrl]);

  const swatch = focusedAccount
    ? EDITORIAL_SWATCHES[focusedAccount.color] ?? EDITORIAL_SWATCHES.sage
    : null;
  const zoomPct = Math.round((focusedAccount?.zoomFactor ?? 1) * 100);
  const isLoading = focusedRuntime?.status === 'loading';

  const startEditingUrl = () => {
    if (!focusedAccount) return;
    setIsEditingUrl(true);
    setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 10);
  };

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!focusedAccount || !urlInput.trim()) return;
    window.museDesk.navigate(urlInput.trim(), focusedAccount.id);
    setIsEditingUrl(false);
    inputRef.current?.blur();
  };

  const handleSplitClick = () => {
    if (split.enabled) {
      void onToggleSplit();
      return;
    }
    const other = accounts.find((a) => a.id !== focusedAccount?.id);
    if (other) {
      void onToggleSplit(other.id);
    }
  };

  if (isMiniMode) {
    return (
      <header className="app-drag h-11 shrink-0 px-2.5 flex items-center justify-between gap-2">
        <div className="app-no-drag flex items-center gap-1 overflow-x-auto">
          {accounts.map((acct) => {
            const active = acct.id === focusedAccount?.id;
            return (
              <button
                key={acct.id}
                type="button"
                onClick={() => onSelectAccount(acct.id)}
                title={acct.name}
                className={`wf-press h-7 pl-1 pr-2 rounded-full flex items-center gap-1.5 text-[11.5px] shrink-0 transition-all ${
                  active
                    ? 'bg-[var(--wf-page)] text-[var(--wf-ink)] font-medium shadow-2xs border border-[var(--wf-accent)]'
                    : 'bg-[var(--wf-well)] text-[var(--wf-secondary)] hover:text-[var(--wf-ink)]'
                }`}
              >
                {acct.avatarUrl ? (
                  <img
                    src={acct.avatarUrl}
                    alt={acct.name}
                    className="w-5 h-5 rounded-full object-cover"
                  />
                ) : (
                  <DefaultMuseAvatar color={acct.color} size={20} className="rounded-full" />
                )}
                <span className="font-editorial max-w-[74px] truncate">{acct.name}</span>
              </button>
            );
          })}
        </div>

        <div className="app-no-drag flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleMiniMode}
            title="Restaurar janela principal (Ctrl+M)"
            className="wf-press h-7 px-2.5 rounded-full bg-[var(--wf-accent)] text-[var(--wf-on-accent)] hover:bg-[var(--wf-accent-hover)] inline-flex items-center gap-1 text-[11px] font-medium"
          >
            <Maximize2 className="w-3 h-3" />
            <span>Restaurar</span>
          </button>
          <button
            type="button"
            onClick={() => window.museDesk.windowMinimize()}
            title="Minimizar"
            className="h-7 w-7 rounded-full flex items-center justify-center text-[var(--wf-secondary)] hover:text-[var(--wf-ink)] hover:bg-[var(--wf-well)]"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => window.museDesk.windowClose()}
            title="Fechar"
            className="h-7 w-7 rounded-full flex items-center justify-center text-[var(--wf-secondary)] hover:text-white hover:bg-[var(--wf-flag)]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>
    );
  }

  return (
    <header className="app-drag h-12 shrink-0 px-3 flex items-center justify-between gap-2">
      {/* Left compact navigation well */}
      <div className="app-no-drag flex items-center gap-1">
        <button
          type="button"
          onClick={onToggleSidebar}
          title={sidebarCollapsed ? 'Expandir barra lateral' : 'Recolher barra lateral'}
          className="wf-press h-7 w-7 rounded-full flex items-center justify-center text-[var(--wf-secondary)] hover:text-[var(--wf-ink)] hover:bg-[var(--wf-well)]"
        >
          <PanelLeft className="w-4 h-4" />
        </button>

        <div className="flex items-center rounded-full bg-[var(--wf-well)] border border-[var(--wf-hairline)] p-0.5">
          <button
            type="button"
            disabled={!focusedRuntime?.canGoBack}
            onClick={() => window.museDesk.goBack(focusedAccount?.id)}
            title="Voltar"
            className="wf-press h-6 w-6 rounded-full flex items-center justify-center text-[var(--wf-secondary)] hover:text-[var(--wf-ink)] hover:bg-[var(--wf-page)] disabled:opacity-30 disabled:pointer-events-none"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={!focusedRuntime?.canGoForward}
            onClick={() => window.museDesk.goForward(focusedAccount?.id)}
            title="Avançar"
            className="wf-press h-6 w-6 rounded-full flex items-center justify-center text-[var(--wf-secondary)] hover:text-[var(--wf-ink)] hover:bg-[var(--wf-page)] disabled:opacity-30 disabled:pointer-events-none"
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={!focusedAccount}
            onClick={() => window.museDesk.reload(focusedAccount?.id, false)}
            title="Recarregar esta conta (Ctrl+R)"
            className="wf-press h-6 w-6 rounded-full flex items-center justify-center text-[var(--wf-secondary)] hover:text-[var(--wf-ink)] hover:bg-[var(--wf-page)] disabled:opacity-30 disabled:pointer-events-none"
          >
            <RotateCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Center: Editorial Active Muse Identity Pill (expands to URL input on click) */}
      <div className="flex-1 max-w-[460px] flex items-center justify-center px-2">
        {isEditingUrl ? (
          <form
            onSubmit={handleUrlSubmit}
            className="app-no-drag relative w-full h-8 rounded-full bg-[var(--wf-page)] border border-[var(--wf-accent)] shadow-[var(--wf-shadow-card)] flex items-center gap-2 px-3 overflow-hidden"
          >
            <Globe className="w-3.5 h-3.5 text-[var(--wf-accent)] shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={urlInput}
              onBlur={() => setIsEditingUrl(false)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setIsEditingUrl(false);
                }
              }}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Digite a URL do Muse ou busque…"
              className="flex-1 min-w-0 bg-transparent text-[12px] text-[var(--wf-ink)] placeholder:text-[var(--wf-tertiary)] outline-none select-text"
            />
            <span className="text-[10px] text-[var(--wf-tertiary)] shrink-0">Enter</span>
          </form>
        ) : (
          <div
            onClick={startEditingUrl}
            title="Clique para digitar ou alterar a URL desta conta"
            className="app-no-drag relative h-8 max-w-full rounded-full bg-[var(--wf-page)] border border-[var(--wf-hairline)] shadow-[0_1px_3px_rgba(0,0,0,0.25)] hover:border-[var(--wf-border-strong)] flex items-center gap-2 pl-1.5 pr-2 cursor-text overflow-hidden transition-colors"
          >
            {focusedAccount ? (
              <>
                {focusedAccount.avatarUrl ? (
                  <img
                    src={focusedAccount.avatarUrl}
                    alt={focusedAccount.name}
                    className="w-5 h-5 rounded-full object-cover border border-[var(--wf-hairline)] shrink-0"
                  />
                ) : (
                  <DefaultMuseAvatar
                    color={focusedAccount.color}
                    size={20}
                    className="rounded-full"
                  />
                )}

                <span className="font-editorial text-[13.5px] text-[var(--wf-ink)] truncate max-w-[160px]">
                  {focusedAccount.name}
                </span>

                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    isLoading ? 'animate-pulse' : ''
                  }`}
                  style={{ backgroundColor: swatch?.hex ?? 'var(--wf-accent)' }}
                />

                <span className="hidden sm:inline text-[11px] text-[var(--wf-tertiary)] truncate max-w-[110px]">
                  {extractHost(focusedRuntime?.currentUrl || focusedAccount.url)}
                </span>
              </>
            ) : (
              <span className="text-[12px] text-[var(--wf-tertiary)] px-2">
                MuseDesk Studio
              </span>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenCommandPalette();
              }}
              title="Paleta de comandos (Ctrl+K)"
              className="shrink-0 inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium text-[var(--wf-secondary)] bg-[var(--wf-well)] hover:bg-[var(--wf-well-hover)] transition-colors"
            >
              Ctrl K
            </button>

            {isLoading && (
              <div className="absolute bottom-0 left-3 right-3 h-[2px] overflow-hidden bg-transparent">
                <div
                  className="h-full w-1/3 rounded-full loading-shimmer"
                  style={{ backgroundColor: swatch?.hex ?? 'var(--wf-accent)' }}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right cohesive instrument capsule + window controls */}
      <div className="app-no-drag flex items-center gap-1.5">
        {zoomPct !== 100 && focusedAccount && (
          <button
            type="button"
            onClick={() => window.museDesk.setZoom('reset', focusedAccount.id)}
            title="Clique para redefinir o zoom (Ctrl+0)"
            className="wf-press h-7 px-2.5 rounded-full text-[11px] font-medium tabular-nums text-[var(--wf-secondary)] bg-[var(--wf-well)] border border-[var(--wf-hairline)] hover:bg-[var(--wf-well-hover)]"
          >
            {zoomPct}%
          </button>
        )}

        {updateDownloadedVersion && (
          <button
            type="button"
            onClick={onInstallUpdate}
            title={`v${updateDownloadedVersion} pronta — clique para reiniciar e instalar`}
            className="wf-press h-7 px-2.5 rounded-full inline-flex items-center gap-1 text-[11px] font-medium bg-[var(--wf-accent)] text-[var(--wf-on-accent)] hover:bg-[var(--wf-accent-hover)]"
          >
            <ArrowUpCircle className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Reiniciar p/ atualizar</span>
          </button>
        )}

        {/* Unified Warm Folio Instrument Capsule */}
        <div className="flex items-center rounded-full bg-[var(--wf-well)] border border-[var(--wf-hairline)] p-0.5 gap-0.5">
          <button
            type="button"
            disabled={!focusedAccount}
            onClick={onCreateTab}
            title="Nova subaba nesta conta (Ctrl+T)"
            className="wf-press h-6 w-6 rounded-full flex items-center justify-center text-[var(--wf-secondary)] hover:text-[var(--wf-ink)] hover:bg-[var(--wf-page)] disabled:opacity-30"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={!focusedAccount}
            onClick={onToggleFind}
            title="Buscar na página (Ctrl+F)"
            className={`wf-press h-6 w-6 rounded-full flex items-center justify-center disabled:opacity-30 ${
              findOpen
                ? 'text-[var(--wf-accent)] bg-[var(--wf-page)] shadow-2xs'
                : 'text-[var(--wf-secondary)] hover:text-[var(--wf-ink)] hover:bg-[var(--wf-page)]'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={accounts.length < 2}
            onClick={handleSplitClick}
            title={split.enabled ? 'Fechar tela dividida (Ctrl+\\)' : 'Tela dividida com duas contas (Ctrl+\\)'}
            className={`wf-press h-6 px-2 rounded-full flex items-center gap-1 text-[11px] font-medium disabled:opacity-30 ${
              split.enabled
                ? 'text-[var(--wf-accent)] bg-[var(--wf-page)] shadow-2xs'
                : 'text-[var(--wf-secondary)] hover:text-[var(--wf-ink)] hover:bg-[var(--wf-page)]'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">{split.enabled ? 'Dividida' : 'Dividir'}</span>
          </button>

          {focusedAccount && (
            <button
              type="button"
              onClick={() => window.museDesk.toggleMute(focusedAccount.id)}
              title={focusedAccount.muted ? 'Reativar som' : 'Silenciar esta conta'}
              className={`wf-press h-6 w-6 rounded-full flex items-center justify-center ${
                focusedAccount.muted
                  ? 'text-[var(--wf-flag)] bg-[var(--wf-page)]'
                  : 'text-[var(--wf-secondary)] hover:text-[var(--wf-ink)] hover:bg-[var(--wf-page)]'
              }`}
            >
              {focusedAccount.muted ? (
                <VolumeX className="w-3.5 h-3.5" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenTasks}
            title="Tarefas agendadas de todas as contas"
            className="wf-press relative h-6 px-2 rounded-full flex items-center gap-1 text-[11px] font-medium text-[var(--wf-secondary)] hover:text-[var(--wf-ink)] hover:bg-[var(--wf-page)]"
          >
            <CalendarClock className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Agenda</span>
            {totalTaskCount > 0 && (
              <span className="px-1 rounded-full text-[9.5px] font-semibold tabular-nums bg-[var(--wf-accent-soft)] text-[var(--wf-accent)]">
                {totalTaskCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenExtensions}
            title="Central de skills e MCP"
            className="wf-press relative h-6 px-2 rounded-full flex items-center gap-1 text-[11px] font-medium text-[var(--wf-secondary)] hover:text-[var(--wf-ink)] hover:bg-[var(--wf-page)]"
          >
            <Blocks className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Skills</span>
            {extensionsCount > 0 && (
              <span className="px-1 rounded-full text-[9.5px] font-semibold tabular-nums bg-[var(--wf-accent-soft)] text-[var(--wf-accent)]">
                {extensionsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenContextCards}
            title={'Cartões de contexto compartilhados'}
            className="wf-press relative h-6 px-2 rounded-full flex items-center gap-1 text-[11px] font-medium text-[var(--wf-secondary)] hover:text-[var(--wf-ink)] hover:bg-[var(--wf-page)]"
          >
            <BookUser className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">{'Cartões'}</span>
            {contextCardsCount > 0 && (
              <span className="px-1 rounded-full text-[9.5px] font-semibold tabular-nums bg-[var(--wf-accent-soft)] text-[var(--wf-accent)]">
                {contextCardsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            disabled={!focusedAccount}
            onClick={() => void window.museDesk.startRegionScreenshot()}
            title={'Capturar região da tela pro Muse'}
            className="wf-press h-6 w-6 rounded-full flex items-center justify-center text-[var(--wf-secondary)] hover:text-[var(--wf-accent)] hover:bg-[var(--wf-page)] disabled:opacity-30"
          >
            <Camera className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onToggleAlwaysOnTop}
            title={isAlwaysOnTop ? 'Desafixar janela do topo' : 'Fixar janela no topo'}
            className={`wf-press h-6 w-6 rounded-full flex items-center justify-center ${
              isAlwaysOnTop
                ? 'text-[var(--wf-accent)] bg-[var(--wf-page)] shadow-2xs'
                : 'text-[var(--wf-secondary)] hover:text-[var(--wf-ink)] hover:bg-[var(--wf-page)]'
            }`}
          >
            <Pin className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onToggleMiniMode}
            title="Mini-janela na área de trabalho (Ctrl+M)"
            className="wf-press h-6 w-6 rounded-full flex items-center justify-center text-[var(--wf-secondary)] hover:text-[var(--wf-accent)] hover:bg-[var(--wf-page)]"
          >
            <Minimize2 className="w-3.5 h-3.5" />
          </button>

          {hasPin && (
            <button
              type="button"
              onClick={onLockApp}
              title="Bloquear o MuseDesk agora (Ctrl+L)"
              className="wf-press h-6 w-6 rounded-full flex items-center justify-center text-[var(--wf-secondary)] hover:text-[var(--wf-ink)] hover:bg-[var(--wf-page)]"
            >
              <Lock className="w-3.5 h-3.5" />
            </button>
          )}

          {hasDownloads && (
            <button
              type="button"
              onClick={onToggleDownloads}
              title="Lista de downloads"
              className={`wf-press h-6 w-6 rounded-full flex items-center justify-center ${
                downloadsOpen
                  ? 'text-[var(--wf-accent)] bg-[var(--wf-page)] shadow-2xs'
                  : 'text-[var(--wf-secondary)] hover:text-[var(--wf-ink)] hover:bg-[var(--wf-page)]'
              }`}
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="w-px h-3.5 bg-[var(--wf-hairline)] mx-0.5" />

        <button
          type="button"
          onClick={() => window.museDesk.windowMinimize()}
          title="Minimizar"
          className="h-7 w-7 rounded-full flex items-center justify-center text-[var(--wf-secondary)] hover:text-[var(--wf-ink)] hover:bg-[var(--wf-well)] transition-colors"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => window.museDesk.windowToggleMaximize()}
          title={isMaximized ? 'Restaurar' : 'Maximizar'}
          className="h-7 w-7 rounded-full flex items-center justify-center text-[var(--wf-secondary)] hover:text-[var(--wf-ink)] hover:bg-[var(--wf-well)] transition-colors"
        >
          {isMaximized ? <Copy className="w-3 h-3" /> : <Square className="w-3 h-3" />}
        </button>

        <button
          type="button"
          onClick={() => window.museDesk.windowClose()}
          title="Fechar"
          className="h-7 w-7 rounded-full flex items-center justify-center text-[var(--wf-secondary)] hover:text-white hover:bg-[var(--wf-flag)] transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
});
