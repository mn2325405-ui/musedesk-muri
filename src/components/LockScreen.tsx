import React, { useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';

interface LockScreenProps {
  open: boolean;
  onUnlock: (pin: string) => Promise<boolean>;
}

export const LockScreen: React.FC<LockScreenProps> = ({ open, onUnlock }) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);
  const [checking, setChecking] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin.trim() || checking) return;
    setChecking(true);
    try {
      const ok = await onUnlock(pin);
      if (ok) {
        setPin('');
        setError(false);
      } else {
        setError(true);
        setPin('');
      }
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[var(--wf-canvas)]/92 backdrop-blur-xl">
      <div className="w-full max-w-[360px] rounded-[22px] bg-[var(--wf-page)] border border-[var(--wf-hairline)] shadow-[var(--wf-shadow-page)] p-6 text-center">
        <div className="w-12 h-12 mx-auto mb-3.5 rounded-full bg-[var(--wf-accent)] flex items-center justify-center shadow-sm">
          <Lock className="w-5 h-5 text-[var(--wf-on-accent)]" />
        </div>
        <h2 className="font-editorial text-[20px] text-[var(--wf-ink)]">
          Muse<em className="italic text-[var(--wf-accent)]">Desk</em> bloqueado
        </h2>
        <p className="text-[12px] text-[var(--wf-secondary)] mt-1 mb-5">
          Digite o PIN para voltar ao seu espaço com várias contas Muse
        </p>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <input
            type="password"
            autoFocus
            value={pin}
            onChange={(e) => {
              setPin(e.target.value);
              if (error) setError(false);
            }}
            placeholder="Digite o PIN…"
            className={`w-full h-10 px-4 rounded-full bg-[var(--wf-well)] border text-center text-[14px] tracking-widest text-[var(--wf-ink)] outline-none select-text transition-colors ${
              error
                ? 'border-[var(--wf-flag)]'
                : 'border-transparent focus:border-[var(--wf-accent)]'
            }`}
          />

          {error && (
            <p className="text-[11.5px] text-[var(--wf-flag)]">PIN incorreto. Tente de novo.</p>
          )}

          <button
            type="submit"
            disabled={!pin.trim() || checking}
            className="wf-press w-full h-10 rounded-full text-[13px] font-medium text-[var(--wf-on-accent)] bg-[var(--wf-accent)] hover:bg-[var(--wf-accent-hover)] disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
          >
            <ShieldCheck className="w-4 h-4" />
            {checking ? 'Verificando…' : 'Desbloquear'}
          </button>
        </form>
      </div>
    </div>
  );
};
