import React, { useRef, useState } from 'react';
import { AlertCircle, MoonStar, Plus, RefreshCw } from 'lucide-react';
import type { Account, AccountRuntimeState, SplitState } from '../types';
import { DefaultMuseAvatar } from './DefaultMuseAvatar';

interface StagePlaceholderProps {
  accounts: Account[];
  activeAccount: Account | null;
  activeRuntime: AccountRuntimeState | null;
  split: SplitState;
  backdropImage: string | null;
  overlayActive: boolean;
  stageRef: React.RefObject<HTMLDivElement | null>;
  onAddAccount: () => void;
  onRetry: (accountId: string) => void;
  onUpdateSplitRatio: (ratio: number, commit?: boolean) => void;
}

export const StagePlaceholder: React.FC<StagePlaceholderProps> = React.memo(({
  accounts,
  activeAccount,
  activeRuntime,
  split,
  backdropImage,
  overlayActive,
  stageRef,
  onAddAccount,
  onRetry,
  onUpdateSplitRatio,
}) => {
  const draggingRef = useRef(false);
  const [dragRatio, setDragRatio] = useState<number | null>(null);

  const handleDividerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    draggingRef.current = true;
    const stageEl = stageRef.current;
    if (!stageEl) return;

    let rafId: number | null = null;
    let latestRatio = dragRatio ?? split.ratio;

    const onMove = (moveEvt: PointerEvent) => {
      if (!draggingRef.current) return;
      const rect = stageEl.getBoundingClientRect();
      if (rect.width <= 0) return;
      const rawRatio = (moveEvt.clientX - rect.left) / rect.width;
      latestRatio = Math.min(0.75, Math.max(0.25, rawRatio));
      if (rafId === null) {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          setDragRatio(latestRatio);
          onUpdateSplitRatio(latestRatio, false);
        });
      }
    };

    const onUp = () => {
      draggingRef.current = false;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      setDragRatio(null);
      onUpdateSplitRatio(latestRatio, true);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const showFrostedBackdrop = overlayActive && Boolean(backdropImage);
  const showEmpty = !showFrostedBackdrop && (accounts.length === 0 || !activeAccount);
  const showError =
    !showFrostedBackdrop && !showEmpty && !split.enabled && activeRuntime?.status === 'error';
  const showLoadingOrSleep =
    !showFrostedBackdrop &&
    !showEmpty &&
    !split.enabled &&
    (activeRuntime?.status === 'loading' || activeRuntime?.status === 'sleeping');

  return (
    <div
      ref={stageRef}
      className="relative flex-1 min-w-0 min-h-0 rounded-[18px] bg-[var(--wf-page)] border border-[var(--wf-hairline)] shadow-[var(--wf-shadow-page)] overflow-hidden flex items-center justify-center"
    >
      {showFrostedBackdrop && backdropImage && (
        <img
          src={backdropImage}
          alt=""
          className="absolute inset-0 w-full h-full object-cover blur-[10px] scale-[1.03] opacity-80 pointer-events-none select-none"
        />
      )}

      {showEmpty && (
        <div className="max-w-sm text-center px-6 py-8">
          <div className="mx-auto mb-4 flex justify-center">
            <DefaultMuseAvatar color="rose" size={56} className="rounded-[14px] shadow-sm" />
          </div>
          <p className="text-[11px] font-medium uppercase tracking-[1.4px] text-[var(--wf-accent)] mb-1.5">
            WARM FOLIO · MUSE WORKSPACE
          </p>
          <h2 className="font-editorial text-[24px] leading-tight text-[var(--wf-ink)] mb-2">
            Boas-vindas ao Muse<em className="italic text-[var(--wf-accent)]">Desk</em>
          </h2>
          <p className="text-[13px] leading-relaxed text-[var(--wf-secondary)] mb-5">
            Cada conta tem sessão e armazenamento local totalmente separados. Após o login, o avatar e o nome do seu Muse sincronizam automaticamente.
          </p>
          <button
            type="button"
            onClick={onAddAccount}
            className="wf-press inline-flex items-center gap-1.5 h-10 px-5 rounded-full text-[13px] font-medium text-[var(--wf-on-accent)] bg-[var(--wf-accent)] hover:bg-[var(--wf-accent-hover)] shadow-xs"
          >
            <Plus className="w-4 h-4" />
            Adicionar o primeiro Muse
          </button>
        </div>
      )}

      {showError && activeAccount && (
        <div className="max-w-md text-center px-6 py-8">
          <div className="w-11 h-11 mx-auto mb-3.5 rounded-full bg-[var(--wf-flag)]/12 flex items-center justify-center">
            <AlertCircle className="w-5 h-5 text-[var(--wf-flag)]" />
          </div>
          <h3 className="font-editorial text-[20px] text-[var(--wf-ink)] mb-1">
            Não foi possível abrir “{activeAccount.name}”
          </h3>
          <p className="text-[12px] text-[var(--wf-tertiary)] mb-5 break-all">
            {activeRuntime?.errorMessage || 'Verifique a conexão ou o proxy desta conta'}
          </p>
          <button
            type="button"
            onClick={() => onRetry(activeAccount.id)}
            className="wf-press inline-flex items-center gap-1.5 h-9 px-4 rounded-full text-[12.5px] font-medium text-[var(--wf-on-accent)] bg-[var(--wf-accent)] hover:bg-[var(--wf-accent-hover)]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Recarregar
          </button>
        </div>
      )}

      {showLoadingOrSleep && activeAccount && (
        <div className="flex flex-col items-center gap-3.5 text-center px-6">
          <div className="relative">
            {activeAccount.avatarUrl ? (
              <img
                src={activeAccount.avatarUrl}
                alt={activeAccount.name}
                className="w-12 h-12 rounded-[14px] object-cover border border-[var(--wf-hairline)] animate-pulse"
              />
            ) : (
              <DefaultMuseAvatar
                color={activeAccount.color}
                size={48}
                className="rounded-[14px] animate-pulse"
              />
            )}
            {activeRuntime?.status === 'sleeping' && (
              <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-[var(--wf-page)] border border-[var(--wf-hairline)] flex items-center justify-center">
                <MoonStar className="w-3 h-3 text-[var(--wf-accent)]" />
              </span>
            )}
          </div>
          <div>
            <p className="font-editorial text-[17px] text-[var(--wf-ink)]">
              {activeRuntime?.status === 'sleeping'
                ? `Acordando “${activeAccount.name}”…`
                : `Abrindo “${activeAccount.name}”…`}
            </p>
            <p className="text-[11.5px] text-[var(--wf-tertiary)] mt-0.5">
              Sessão sandbox isolada · {activeAccount.url}
            </p>
          </div>
        </div>
      )}

      {/* Draggable Split-Screen Divider Handle */}
      {split.enabled && split.primaryId && split.secondaryId && (
        <div
          onPointerDown={handleDividerPointerDown}
          title="Arraste para ajustar a divisão"
          style={{ left: `calc(${(dragRatio ?? split.ratio) * 100}% - 4px)` }}
          className="absolute top-0 bottom-0 w-2 cursor-col-resize flex items-center justify-center bg-[var(--wf-canvas)] hover:bg-[var(--wf-accent-soft)] transition-colors z-10"
        >
          <div className="w-[3px] h-9 rounded-full bg-[var(--wf-border-strong)]" />
        </div>
      )}
    </div>
  );
});
