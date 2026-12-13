import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Clock,
  Columns2,
  Moon,
  MoonStar,
  MoreHorizontal,
  Pin,
  Plus,
  Radio,
  Settings,
  Sun,
  SunMoon,
  VolumeX,
} from 'lucide-react';
import { EDITORIAL_SWATCHES } from '../theme/tokens';
import type {
  Account,
  AccountRuntimeState,
  SplitState,
  ThemeMode,
} from '../types';
import { DefaultMuseAvatar } from './DefaultMuseAvatar';

interface SidebarProps {
  accounts: Account[];
  runtime: Record<string, AccountRuntimeState>;
  activeAccountId: string | null;
  split: SplitState;
  collapsed: boolean;
  theme: ThemeMode;
  totalMemoryMB: number;
  hasUpdateAvailable: boolean;
  onSelectAccount: (id: string) => void;
  onOpenInSplit: (id: string) => void;
  onReorderAccounts: (orderedIds: string[]) => void;
  onAddAccount: () => void;
  onHibernateInactive: () => void;
  onOpenHandoff: () => void;
  broadcastOpen: boolean;
  onToggleBroadcast: () => void;
  onHibernateGroup: (groupName: string) => void;
  onSetTheme: (mode: ThemeMode) => void;
  onOpenSettings: () => void;
}

function extractHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function formatRemaining(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const Sidebar: React.FC<SidebarProps> = React.memo(({
  accounts,
  runtime,
  activeAccountId,
  split,
  collapsed,
  theme,
  totalMemoryMB,
  hasUpdateAvailable,
  onSelectAccount,
  onOpenInSplit,
  onReorderAccounts,
  onAddAccount,
  onHibernateInactive,
  onOpenHandoff,
  broadcastOpen,
  onToggleBroadcast,
  onHibernateGroup,
  onSetTheme,
  onOpenSettings,
}) => {
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [groupFilter, setGroupFilter] = useState<string>('__ALL__');
  const [now, setNow] = useState(() => Date.now());

  const hasCooldown = accounts.some(
    (a) => typeof a.cooldownUntil === 'number' && a.cooldownUntil > now
  );

  useEffect(() => {
    if (!hasCooldown) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [hasCooldown]);

  const activeCount = Object.values(runtime).filter(
    (r) => r.status === 'active' || r.status === 'loading'
  ).length;

  const groupNames = Array.from(
    new Set(accounts.map((a) => (a.group ?? '').trim()).filter(Boolean))
  );
  const hasUngrouped = accounts.some((a) => !(a.group ?? '').trim());
  const effectiveFilter =
    groupFilter !== '__ALL__' &&
    groupFilter !== '__UNGROUPED__' &&
    !groupNames.includes(groupFilter)
      ? '__ALL__'
      : groupFilter;

  const visibleAccounts = accounts
    .map((acct, index) => ({ acct, index }))
    .filter(({ acct }) => {
      if (effectiveFilter === '__ALL__' || groupNames.length === 0) return true;
      const g = (acct.group ?? '').trim();
      if (effectiveFilter === '__UNGROUPED__') return !g;
      return g === effectiveFilter;
    });

  const handleDrop = (targetId: string) => {
    if (!dragId || dragId === targetId) {
      setDragId(null);
      setDragOverId(null);
      return;
    }
    const ids = accounts.map((a) => a.id);
    const fromIdx = ids.indexOf(dragId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx !== -1 && toIdx !== -1) {
      ids.splice(fromIdx, 1);
      ids.splice(toIdx, 0, dragId);
      onReorderAccounts(ids);
    }
    setDragId(null);
    setDragOverId(null);
  };

  return (
    <aside
      className={`shrink-0 flex flex-col justify-between pb-3 transition-[width] duration-200 ease-out ${
        collapsed ? 'w-[74px] px-2' : 'w-[258px] px-3'
      }`}
    >
      {/* Editorial Masthead + Companion Cards */}
      <div className="flex flex-col min-h-0 flex-1">
        <div
          className={`flex items-end mb-3 ${
            collapsed ? 'justify-center pt-1' : 'justify-between px-1.5 pt-0.5'
          }`}
        >
          {collapsed ? (
            <div
              className="w-9 h-9 rounded-[12px] bg-[var(--wf-accent)] text-[var(--wf-on-accent)] font-editorial text-[17px] flex items-center justify-center shadow-xs"
              title="MuseDesk"
            >
              M
            </div>
          ) : (
            <>
              <div className="min-w-0">
                <div className="text-[9.5px] font-semibold uppercase tracking-[1.4px] text-[var(--wf-accent)] leading-none mb-1">
                  COMPANION STUDIO
                </div>
                <div className="font-editorial text-[21px] leading-none tracking-[-0.02em] text-[var(--wf-ink)]">
                  Muse<em className="italic text-[var(--wf-accent)]">Desk</em>
                </div>
              </div>
              <span
                title="Contas ativas na memória agora"
                className="text-[10.5px] font-medium tabular-nums px-2 py-0.5 rounded-full bg-[var(--wf-chip)] text-[var(--wf-secondary)]"
              >
                {activeCount}/{accounts.length} online
              </span>
            </>
          )}
        </div>

        {/* Workspace Group Filter Strip */}
        {!collapsed && groupNames.length > 0 && (
          <div className="mb-2 flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
            <button
              type="button"
              onClick={() => setGroupFilter('__ALL__')}
              className={`h-6 px-2.5 rounded-full text-[11px] shrink-0 transition-colors ${
                effectiveFilter === '__ALL__'
                  ? 'bg-[var(--wf-page)] text-[var(--wf-ink)] font-medium shadow-2xs border border-[var(--wf-hairline)]'
                  : 'text-[var(--wf-secondary)] hover:text-[var(--wf-ink)]'
              }`}
            >
              {'Todas'}
            </button>
            {groupNames.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGroupFilter(g)}
                className={`h-6 px-2.5 rounded-full text-[11px] shrink-0 transition-colors ${
                  effectiveFilter === g
                    ? 'bg-[var(--wf-accent-soft)] text-[var(--wf-accent)] font-medium'
                    : 'text-[var(--wf-secondary)] hover:text-[var(--wf-ink)]'
                }`}
              >
                {g}
              </button>
            ))}
            {hasUngrouped && (
              <button
                type="button"
                onClick={() => setGroupFilter('__UNGROUPED__')}
                className={`h-6 px-2.5 rounded-full text-[11px] shrink-0 transition-colors ${
                  effectiveFilter === '__UNGROUPED__'
                    ? 'bg-[var(--wf-page)] text-[var(--wf-ink)] font-medium shadow-2xs border border-[var(--wf-hairline)]'
                    : 'text-[var(--wf-secondary)] hover:text-[var(--wf-ink)]'
                }`}
              >
                {'Sem grupo'}
              </button>
            )}
            {effectiveFilter !== '__ALL__' && (
              <button
                type="button"
                onClick={() =>
                  onHibernateGroup(
                    effectiveFilter === '__UNGROUPED__' ? '' : effectiveFilter
                  )
                }
                title={'Hibernar as contas em segundo plano deste grupo'}
                className="ml-auto h-6 w-6 rounded-full flex items-center justify-center text-[var(--wf-tertiary)] hover:text-[var(--wf-accent)] hover:bg-[var(--wf-well)] shrink-0"
              >
                <MoonStar className="w-3 h-3" />
              </button>
            )}
          </div>
        )}

        {/* Hero Companion Cards */}
        <div className="flex-1 overflow-y-auto pr-0.5 space-y-1.5">
          {visibleAccounts.map(({ acct, index }) => {
            const rt = runtime[acct.id];
            const swatch = EDITORIAL_SWATCHES[acct.color] ?? EDITORIAL_SWATCHES.sage;
            const isPrimary = split.enabled
              ? split.primaryId === acct.id
              : activeAccountId === acct.id;
            const isSecondary = split.enabled && split.secondaryId === acct.id;
            const isSelected = isPrimary || isSecondary;
            const isFocused = split.enabled
              ? (split.focusedPane === 'primary' && isPrimary) ||
                (split.focusedPane === 'secondary' && isSecondary)
              : isPrimary;

            const statusColor =
              rt?.status === 'active'
                ? '#2F855A'
                : rt?.status === 'loading'
                  ? '#E8A33D'
                  : rt?.status === 'error'
                    ? '#FF2E3F'
                    : '#77777F';

            return (
              <div
                key={acct.id}
                draggable
                onDragStart={() => setDragId(acct.id)}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverId !== acct.id) setDragOverId(acct.id);
                }}
                onDragLeave={() => {
                  if (dragOverId === acct.id) setDragOverId(null);
                }}
                onDrop={() => handleDrop(acct.id)}
                onDragEnd={() => {
                  setDragId(null);
                  setDragOverId(null);
                }}
                onClick={() => onSelectAccount(acct.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  window.museDesk.showAccountContextMenu(acct.id);
                }}
                title={
                  collapsed
                    ? `${acct.name}${index < 9 ? ` (Ctrl+${index + 1})` : ''}`
                    : `${acct.name} · clique direito p/ mais opções`
                }
                className={`group relative flex items-center cursor-pointer transition-all duration-150 ${
                  collapsed ? 'justify-center py-2 px-1' : 'gap-3 px-3 py-3'
                } ${
                  isSelected
                    ? 'rounded-[16px] bg-[var(--wf-accent-soft)] shadow-[var(--wf-shadow-card)] border border-[var(--wf-bar-muted)]'
                    : 'rounded-[15px] border border-transparent hover:bg-[var(--wf-page)]/55 hover:border-[var(--wf-hairline)]'
                } ${
                  dragOverId === acct.id ? 'ring-2 ring-[var(--wf-accent)]/50' : ''
                }`}
              >
                {/* Warm Folio V-notch bookmark ribbon on active card */}
                {isSelected && !collapsed && (
                  <svg
                    viewBox="0 0 12 18"
                    className="absolute -top-[1px] right-3.5 w-2.5 h-3.5 pointer-events-none"
                    style={{ opacity: isFocused ? 1 : 0.45 }}
                    aria-hidden="true"
                  >
                    <path d="M0 0H12V17L6 12.5L0 17V0Z" fill={swatch.hex} />
                  </svg>
                )}

                {/* Framed 52x52 Hero Muse Portrait */}
                <div className="relative shrink-0">
                  {acct.avatarUrl ? (
                    <img
                      src={acct.avatarUrl}
                      alt={acct.name}
                      className={`rounded-[13px] object-cover ring-2 ring-[var(--wf-page)] bg-[var(--wf-well)] shadow-xs transition-transform duration-150 group-hover:scale-[1.03] ${
                        collapsed ? 'w-10 h-10' : 'w-[50px] h-[50px]'
                      }`}
                    />
                  ) : (
                    <DefaultMuseAvatar
                      color={acct.color}
                      size={collapsed ? 40 : 50}
                      className="rounded-[13px] ring-2 ring-[var(--wf-page)] shadow-xs transition-transform duration-150 group-hover:scale-[1.03]"
                    />
                  )}
                  {rt?.isGenerating && (
                    <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-[#C8641E] animate-ping opacity-75 pointer-events-none" />
                  )}
                  <span
                    className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full ring-2 ring-[var(--wf-canvas)] ${
                      rt?.status === 'loading' || rt?.isGenerating ? 'animate-pulse' : ''
                    }`}
                    style={{
                      backgroundColor: rt?.isGenerating ? '#C8641E' : statusColor,
                    }}
                  />
                  {rt?.hasUnread && !rt?.isGenerating && (
                    <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[var(--wf-flag)] ring-2 ring-[var(--wf-canvas)]" />
                  )}
                </div>

                {!collapsed && (
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1 pr-2">
                      <span className="font-editorial text-[16px] leading-snug text-[var(--wf-ink)] truncate">
                        {acct.name}
                      </span>
                      {acct.pinned && (
                        <Pin className="w-2.5 h-2.5 text-[var(--wf-tertiary)] shrink-0" />
                      )}
                      {acct.muted && (
                        <VolumeX className="w-2.5 h-2.5 text-[var(--wf-flag)] shrink-0" />
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px] mt-0.5 truncate">
                      {isPrimary && split.enabled && (
                        <span className="px-1.5 py-0.2 rounded-full text-[9.5px] font-semibold bg-[var(--wf-accent-soft)] text-[var(--wf-accent)] shrink-0">
                          Esq.
                        </span>
                      )}
                      {isSecondary && split.enabled && (
                        <span className="px-1.5 py-0.2 rounded-full text-[9.5px] font-semibold bg-[var(--wf-accent-soft)] text-[var(--wf-accent-text)] shrink-0">
                          Dir.
                        </span>
                      )}
                      {rt?.authExpired && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full text-[9.5px] font-medium bg-[var(--wf-flag)]/12 text-[var(--wf-flag)] shrink-0">
                          <AlertTriangle className="w-2.5 h-2.5" />
                          Relogar
                        </span>
                      )}
                      {rt?.isGenerating ? (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-full text-[9.5px] font-medium bg-[#C8641E]/15 text-[#C8641E] shrink-0">
                          Respondendo…
                        </span>
                      ) : acct.cooldownUntil && acct.cooldownUntil > now ? (
                        <span className="inline-flex items-center gap-0.5 text-[10.5px] font-medium text-[var(--wf-accent-text)] tabular-nums shrink-0">
                          <Clock className="w-2.5 h-2.5" />
                          {formatRemaining(acct.cooldownUntil - now)}
                        </span>
                      ) : rt?.memoryMB ? (
                        <span className="text-[10.5px] tabular-nums text-[var(--wf-tertiary)] shrink-0">
                          {rt.memoryMB} MB
                        </span>
                      ) : (
                        <span className="text-[10.5px] text-[var(--wf-tertiary)] shrink-0">
                          Em espera
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-1 mt-0.5">
                      <span className="text-[11px] text-[var(--wf-secondary)] truncate">
                        {acct.note || extractHost(rt?.currentUrl || acct.url)}
                      </span>

                      <div className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5 shrink-0 transition-opacity">
                        {accounts.length > 1 && !isSecondary && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenInSplit(acct.id);
                            }}
                            title="Abrir à direita (tela dividida)"
                            className="w-5 h-5 rounded-full flex items-center justify-center text-[var(--wf-tertiary)] hover:text-[var(--wf-accent)] hover:bg-[var(--wf-well)]"
                          >
                            <Columns2 className="w-3 h-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            window.museDesk.showAccountContextMenu(acct.id);
                          }}
                          title="Mais opções"
                          className="w-5 h-5 rounded-full flex items-center justify-center text-[var(--wf-tertiary)] hover:text-[var(--wf-ink)] hover:bg-[var(--wf-well)]"
                        >
                          <MoreHorizontal className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Structured Studio Dock */}
      <div className="pt-3 mt-2 border-t border-[var(--wf-hairline)] flex flex-col gap-2">
        <button
          type="button"
          onClick={onOpenHandoff}
          disabled={accounts.length < 2}
          title={
            accounts.length < 2
              ? 'Adicione outra conta pra continuar a conversa nela'
              : 'Continuar em outra conta levando o contexto recente (ex.: quando a cota acabar)'
          }
          className={`wf-press h-8 rounded-full bg-[var(--wf-well)]/85 hover:bg-[var(--wf-well)] border border-[var(--wf-hairline)] flex items-center text-[11.5px] font-medium text-[var(--wf-secondary)] hover:text-[var(--wf-ink)] disabled:opacity-40 ${
            collapsed ? 'justify-center px-0' : 'justify-between px-3'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <ArrowRightLeft className="w-3.5 h-3.5 text-[var(--wf-accent)] shrink-0" />
            {!collapsed && <span>Continuar em outra conta</span>}
          </span>
          {!collapsed && (
            <span className="text-[10.5px] text-[var(--wf-tertiary)]">levar contexto</span>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleBroadcast}
          disabled={accounts.length < 2}
          title={
            accounts.length < 2
              ? 'Adicione outra conta pra perguntar pra várias ao mesmo tempo'
              : 'Perguntar a mesma coisa pra várias contas e comparar as respostas (Ctrl+Shift+B). Cada conta gasta a própria cota.'
          }
          className={`wf-press h-8 rounded-full border flex items-center text-[11.5px] font-medium disabled:opacity-40 ${
            broadcastOpen
              ? 'bg-[var(--wf-accent)] text-[var(--wf-on-accent)] border-transparent'
              : 'bg-[var(--wf-well)]/85 hover:bg-[var(--wf-well)] border-[var(--wf-hairline)] text-[var(--wf-secondary)] hover:text-[var(--wf-ink)]'
          } ${collapsed ? 'justify-center px-0' : 'justify-between px-3'}`}
        >
          <span className="inline-flex items-center gap-1.5">
            <Radio
              className={`w-3.5 h-3.5 shrink-0 ${broadcastOpen ? '' : 'text-[var(--wf-accent)]'}`}
            />
            {!collapsed && <span>Perguntar pra várias</span>}
          </span>
          {!collapsed && (
            <span
              className={`text-[10.5px] ${broadcastOpen ? 'opacity-80' : 'text-[var(--wf-tertiary)]'}`}
            >
              comparar
            </span>
          )}
        </button>

        {!collapsed && (
          <button
            type="button"
            onClick={onHibernateInactive}
            title="Hibernar contas em 2º plano que não estão visíveis"
            className="wf-press h-8 px-3 rounded-full bg-[var(--wf-well)]/85 hover:bg-[var(--wf-well)] border border-[var(--wf-hairline)] flex items-center justify-between text-[11.5px] font-medium text-[var(--wf-secondary)] hover:text-[var(--wf-ink)]"
          >
            <span className="inline-flex items-center gap-1.5">
              <MoonStar className="w-3.5 h-3.5 text-[var(--wf-accent)] shrink-0" />
              <span>Hibernar 2º plano</span>
            </span>
            <span className="tabular-nums text-[10.5px] text-[var(--wf-tertiary)]">
              {totalMemoryMB > 0 ? `${totalMemoryMB} MB` : 'Economia'}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onAddAccount}
          title="Adicionar conta Muse (Ctrl+N)"
          className={`wf-press h-9.5 rounded-full flex items-center justify-center gap-1.5 text-[12.5px] font-medium text-[var(--wf-on-accent)] bg-[var(--wf-accent)] hover:bg-[var(--wf-accent-hover)] shadow-xs ${
            collapsed ? 'w-full px-0' : 'px-4'
          }`}
        >
          <Plus className="w-4 h-4" />
          {!collapsed && <span>Novo Muse</span>}
        </button>

        {/* Warm Folio Floating Segmented Capsule Dock */}
        <div
          className={`flex items-center gap-1.5 ${
            collapsed ? 'flex-col' : 'justify-between'
          }`}
        >
          {collapsed ? (
            <button
              type="button"
              onClick={() =>
                onSetTheme(
                  theme === 'light' ? 'dark' : theme === 'dark' ? 'system' : 'light'
                )
              }
              title="Alternar tema"
              className="wf-press w-full h-8 rounded-full flex items-center justify-center text-[var(--wf-secondary)] hover:text-[var(--wf-ink)] bg-[var(--wf-well)]"
            >
              {theme === 'light' ? (
                <Sun className="w-3.5 h-3.5" />
              ) : theme === 'dark' ? (
                <Moon className="w-3.5 h-3.5" />
              ) : (
                <SunMoon className="w-3.5 h-3.5" />
              )}
            </button>
          ) : (
            <div className="flex-1 p-0.5 rounded-full bg-[var(--wf-well)] border border-[var(--wf-hairline)] grid grid-cols-3 gap-0.5">
              {(
                [
                  { id: 'light', icon: Sun, title: 'Claro papel' },
                  { id: 'dark', icon: Moon, title: 'Escuro espresso' },
                  { id: 'system', icon: SunMoon, title: 'Sistema' },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = theme === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSetTheme(item.id)}
                    title={item.title}
                    className={`h-7 rounded-full flex items-center justify-center gap-1 text-[11px] transition-all ${
                      active
                        ? 'bg-[var(--wf-page)] text-[var(--wf-ink)] font-medium shadow-2xs'
                        : 'text-[var(--wf-secondary)] hover:text-[var(--wf-ink)]'
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    <span>{item.id === 'light' ? 'Claro' : item.id === 'dark' ? 'Escuro' : 'Sistema'}</span>
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            title={
              hasUpdateAvailable
                ? 'Nova versão disponível — clique para atualizar nas configurações (Ctrl+,)'
                : 'Configurações do app (Ctrl+,)'
            }
            className={`wf-press relative h-8 rounded-full flex items-center justify-center bg-[var(--wf-well)] border border-[var(--wf-hairline)] text-[var(--wf-secondary)] hover:text-[var(--wf-ink)] ${
              collapsed ? 'w-full' : 'w-9 shrink-0'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            {hasUpdateAvailable && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[var(--wf-accent)] ring-2 ring-[var(--wf-canvas)]" />
            )}
          </button>
        </div>
      </div>
    </aside>
  );
});
