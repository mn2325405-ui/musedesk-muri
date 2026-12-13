import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Blocks,
  BookUser,
  CalendarClock,
  Camera,
  Columns2,
  ExternalLink,
  Lock,
  MessageSquarePlus,
  Minimize2,
  MoonStar,
  Pin,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Settings,
  SunMoon,
} from 'lucide-react';
import { EDITORIAL_SWATCHES } from '../theme/tokens';
import type { Account, SplitState } from '../types';

interface CommandItem {
  id: string;
  label: string;
  sublabel?: string;
  badge?: string;
  colorHex?: string;
  icon?: React.ReactNode;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  accounts: Account[];
  split: SplitState;
  hasFocusedAccount: boolean;
  hasPin: boolean;
  isAlwaysOnTop: boolean;
  onClose: () => void;
  onSelectAccount: (id: string) => void;
  onOpenInSplit: (id: string) => void;
  onAddAccount: () => void;
  onCreateTab: () => void;
  onToggleAlwaysOnTop: () => void;
  onToggleMiniMode: () => void;
  onOpenTasks: () => void;
  onOpenExtensions: () => void;
  onOpenContextCards: () => void;
  onPopOutFocused: () => void;
  onLockApp: () => void;
  onHibernateInactive: () => void;
  onOpenHandoff: () => void;
  onToggleBroadcast: () => void;
  onCycleTheme: () => void;
  onOpenSettings: () => void;
  onCheckUpdates: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  accounts,
  split,
  hasFocusedAccount,
  hasPin,
  isAlwaysOnTop,
  onClose,
  onSelectAccount,
  onOpenInSplit,
  onAddAccount,
  onCreateTab,
  onToggleAlwaysOnTop,
  onToggleMiniMode,
  onOpenTasks,
  onOpenExtensions,
  onOpenContextCards,
  onPopOutFocused,
  onLockApp,
  onHibernateInactive,
  onOpenHandoff,
  onToggleBroadcast,
  onCycleTheme,
  onOpenSettings,
  onCheckUpdates,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
    }
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const accountItems: CommandItem[] = accounts.map((acct, i) => ({
      id: `switch-${acct.id}`,
      label: `Alternar para ${acct.name}`,
      sublabel: acct.note || acct.url,
      badge: i < 9 ? `Ctrl+${i + 1}` : undefined,
      colorHex: (EDITORIAL_SWATCHES[acct.color] ?? EDITORIAL_SWATCHES.sage).hex,
      run: () => onSelectAccount(acct.id),
    }));

    const splitItems: CommandItem[] =
      accounts.length > 1
        ? accounts.map((acct) => ({
            id: `split-${acct.id}`,
            label: `Abrir ${acct.name} à direita (tela dividida)`,
            sublabel: split.enabled ? 'Substitui a conta atual da direita' : 'Lado a lado com a conta atual',
            icon: <Columns2 className="w-3.5 h-3.5 text-[var(--wf-secondary)]" />,
            run: () => onOpenInSplit(acct.id),
          }))
        : [];

    const actions: CommandItem[] = [
      ...(hasFocusedAccount
        ? [
            {
              id: 'action-new-tab',
              label: 'Nova subaba nesta conta',
              badge: 'Ctrl+T',
              icon: <Plus className="w-3.5 h-3.5 text-[var(--wf-accent)]" />,
              run: onCreateTab,
            },
            {
              id: 'action-popout',
              label: 'Abrir esta conta em janela separada (2ª tela)',
              icon: <ExternalLink className="w-3.5 h-3.5 text-[var(--wf-secondary)]" />,
              run: onPopOutFocused,
            },
          ]
        : []),
      {
        id: 'action-add',
        label: 'Adicionar nova conta Muse',
        badge: 'Ctrl+N',
        icon: <Plus className="w-3.5 h-3.5 text-[var(--wf-accent)]" />,
        run: onAddAccount,
      },
      {
        id: 'action-mini',
        label: 'Alternar mini-janela na área de trabalho',
        badge: 'Ctrl+M',
        icon: <Minimize2 className="w-3.5 h-3.5 text-[var(--wf-accent)]" />,
        run: onToggleMiniMode,
      },
      {
        id: 'action-tasks',
        label: 'Ver tarefas agendadas de todas as contas',
        icon: <CalendarClock className="w-3.5 h-3.5 text-[var(--wf-secondary)]" />,
        run: onOpenTasks,
      },
      {
        id: 'action-extensions',
        label: 'Abrir central de skills e MCP',
        icon: <Blocks className="w-3.5 h-3.5 text-[var(--wf-accent)]" />,
        run: onOpenExtensions,
      },
      {
        id: 'action-context-cards',
        label: 'Abrir cartões de contexto compartilhados',
        icon: <BookUser className="w-3.5 h-3.5 text-[var(--wf-accent)]" />,
        run: onOpenContextCards,
      },
      {
        id: 'action-quick-ask',
        label: 'Abrir a pergunta rápida global (Quick Ask)',
        icon: <MessageSquarePlus className="w-3.5 h-3.5 text-[var(--wf-accent)]" />,
        run: () => void window.museDesk.openQuickAsk(),
      },
      {
        id: 'action-snip',
        label: 'Capturar região da tela pro Muse',
        icon: <Camera className="w-3.5 h-3.5 text-[var(--wf-accent)]" />,
        run: () => void window.museDesk.startRegionScreenshot(),
      },
      {
        id: 'action-top',
        label: isAlwaysOnTop ? 'Desafixar janela do topo' : 'Fixar janela do MuseDesk no topo',
        icon: <Pin className="w-3.5 h-3.5 text-[var(--wf-secondary)]" />,
        run: onToggleAlwaysOnTop,
      },
      ...(hasPin
        ? [
            {
              id: 'action-lock',
              label: 'Bloquear o app agora',
              badge: 'Ctrl+L',
              icon: <Lock className="w-3.5 h-3.5 text-[var(--wf-secondary)]" />,
              run: onLockApp,
            },
          ]
        : []),
      ...(accounts.length > 1
        ? [
            {
              id: 'action-broadcast',
              label: 'Perguntar pra várias contas e comparar',
              sublabel: 'Mesma pergunta pra contas marcadas; cada uma gasta a própria cota',
              badge: 'Ctrl+Shift+B',
              icon: <Radio className="w-3.5 h-3.5 text-[var(--wf-accent)]" />,
              run: onToggleBroadcast,
            },
          ]
        : []),
      ...(accounts.length > 1 && hasFocusedAccount
        ? [
            {
              id: 'action-handoff',
              label: 'Continuar em outra conta (levar o contexto)',
              sublabel: 'Quando a cota desta conta acabar',
              badge: 'Ctrl+Shift+H',
              icon: (
                <ArrowRightLeft className="w-3.5 h-3.5 text-[var(--wf-accent)]" />
              ),
              run: onOpenHandoff,
            },
          ]
        : []),
      {
        id: 'action-hibernate',
        label: 'Hibernar contas em 2º plano (liberar memória)',
        icon: <MoonStar className="w-3.5 h-3.5 text-[var(--wf-secondary)]" />,
        run: onHibernateInactive,
      },
      {
        id: 'action-theme',
        label: 'Alternar tema: claro papel / escuro espresso / sistema',
        icon: <SunMoon className="w-3.5 h-3.5 text-[var(--wf-secondary)]" />,
        run: onCycleTheme,
      },
      {
        id: 'action-settings',
        label: 'Abrir configurações do MuseDesk',
        badge: 'Ctrl+,',
        icon: <Settings className="w-3.5 h-3.5 text-[var(--wf-secondary)]" />,
        run: onOpenSettings,
      },
      {
        id: 'action-check-updates',
        label: 'Verificar atualizações',
        sublabel: 'Baixa do GitHub da MURIEL e instala ao fechar',
        icon: <RefreshCw className="w-3.5 h-3.5 text-[var(--wf-secondary)]" />,
        run: onCheckUpdates,
      },
    ];

    const all = [...accountItems, ...actions, ...splitItems];
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        (item.sublabel?.toLowerCase().includes(q) ?? false)
    );
  }, [
    accounts,
    split.enabled,
    query,
    onSelectAccount,
    onOpenInSplit,
    onAddAccount,
    hasFocusedAccount,
    hasPin,
    isAlwaysOnTop,
    onCreateTab,
    onToggleAlwaysOnTop,
    onToggleMiniMode,
    onOpenTasks,
    onOpenExtensions,
    onOpenContextCards,
    onPopOutFocused,
    onLockApp,
    onHibernateInactive,
    onOpenHandoff,
    onToggleBroadcast,
    onCycleTheme,
    onOpenSettings,
    onCheckUpdates,
  ]);

  if (!open) return null;

  const clampedIdx = Math.min(selectedIndex, Math.max(0, items.length - 1));

  const executeItem = (item?: CommandItem) => {
    if (!item) return;
    onClose();
    item.run();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[14vh] bg-black/25 backdrop-blur-[2px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[490px] rounded-[20px] bg-[var(--wf-page)] border border-[var(--wf-hairline)] shadow-[var(--wf-shadow-page)] overflow-hidden">
        <div className="px-4 h-12 border-b border-[var(--wf-hairline)] flex items-center gap-2.5">
          <Search className="w-4 h-4 text-[var(--wf-tertiary)] shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIndex((prev) =>
                  items.length ? (prev - 1 + items.length) % items.length : 0
                );
              } else if (e.key === 'Enter') {
                e.preventDefault();
                executeItem(items[clampedIdx]);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              }
            }}
            placeholder="Trocar de conta, dividir tela ou executar ação…"
            className="flex-1 bg-transparent text-[13px] text-[var(--wf-ink)] placeholder:text-[var(--wf-tertiary)] outline-none select-text"
          />
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--wf-chip)] text-[var(--wf-secondary)]">
            ESC
          </span>
        </div>

        <div className="max-h-[330px] overflow-y-auto p-1.5">
          {items.length === 0 ? (
            <div className="py-8 text-center text-[12.5px] text-[var(--wf-tertiary)]">
              Nenhum comando ou conta encontrado
            </div>
          ) : (
            items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setSelectedIndex(idx)}
                onClick={() => executeItem(item)}
                className={`w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left transition-colors ${
                  idx === clampedIdx
                    ? 'bg-[var(--wf-accent-soft)] text-[var(--wf-ink)]'
                    : 'text-[var(--wf-secondary)] hover:bg-[var(--wf-well)]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {item.colorHex ? (
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: item.colorHex }}
                    />
                  ) : (
                    <span className="w-4 h-4 flex items-center justify-center shrink-0">
                      {item.icon}
                    </span>
                  )}
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-medium text-[var(--wf-ink)] truncate">
                      {item.label}
                    </div>
                    {item.sublabel && (
                      <div className="text-[11px] text-[var(--wf-tertiary)] truncate">
                        {item.sublabel}
                      </div>
                    )}
                  </div>
                </div>

                {item.badge && (
                  <span className="shrink-0 text-[10.5px] px-2 py-0.5 rounded-full bg-[var(--wf-chip)] text-[var(--wf-secondary)]">
                    {item.badge}
                  </span>
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
