import React, { useEffect, useState } from 'react';
import {
  BookUser,
  Camera,
  ExternalLink,
  Loader2,
  Send,
  TextCursorInput,
  X,
} from 'lucide-react';
import type { QuickAskPayload } from '../types';
import { DefaultMuseAvatar } from './DefaultMuseAvatar';

const QuickAskInner: React.FC<{
  payload: QuickAskPayload;
}> = ({ payload }) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [focusMainWindow, setFocusMainWindow] = useState(true);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const firstId =
      payload.activeAccountId &&
      payload.accounts.some((a) => a.id === payload.activeAccountId)
        ? payload.activeAccountId
        : payload.accounts[0]?.id;
    setSelectedIds((prev) => {
      const valid = prev.filter((id) => payload.accounts.some((a) => a.id === id));
      if (valid.length > 0) return valid;
      return firstId ? [firstId] : [];
    });
  }, [payload.accounts, payload.activeAccountId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        window.museDesk.closeQuickAsk();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const hasScreenshot = Boolean(payload.screenshotDataUrl);

  const toggleAccount = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((x) => x !== id) : prev;
      }
      return [...prev, id];
    });
  };

  const handleSubmit = async (autoSend: boolean) => {
    if (sending || selectedIds.length === 0) return;
    if (!text.trim() && !hasScreenshot) return;
    setSending(true);
    setErrorMsg('');
    try {
      const res = await window.museDesk.submitQuickAsk({
        accountIds: selectedIds,
        text: text.trim(),
        includeScreenshot: hasScreenshot,
        autoSend,
        focusMainWindow: focusMainWindow || hasScreenshot,
      });
      if (res.ok) {
        setText('');
      } else {
        setErrorMsg(res.error || 'Falha ao enviar');
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="h-screen w-screen p-2 flex items-center justify-center bg-transparent select-none">
      <div className="w-full h-full flex flex-col rounded-[20px] bg-[var(--wf-page)] border border-[var(--wf-hairline)] shadow-[var(--wf-shadow-page)] overflow-hidden">
        {/* Header + Account selector */}
        <div className="px-3.5 py-2.5 border-b border-[var(--wf-hairline)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <span className="font-editorial text-[14px] text-[var(--wf-ink)] shrink-0 mr-1">
              Quick<em className="italic text-[var(--wf-accent)]">Ask</em>
            </span>
            {payload.accounts.map((acct) => {
              const selected = selectedIds.includes(acct.id);
              return (
                <button
                  key={acct.id}
                  type="button"
                  onClick={() => toggleAccount(acct.id)}
                  className={`wf-press h-6.5 px-2 rounded-full border inline-flex items-center gap-1 text-[11px] shrink-0 transition-all ${
                    selected
                      ? 'bg-[var(--wf-accent-soft)] border-[var(--wf-accent)] text-[var(--wf-ink)] font-medium'
                      : 'bg-[var(--wf-well)]/70 border-transparent text-[var(--wf-secondary)] hover:text-[var(--wf-ink)]'
                  }`}
                >
                  {acct.avatarUrl ? (
                    <img
                      src={acct.avatarUrl}
                      alt={acct.name}
                      className="w-3.5 h-3.5 rounded-full object-cover"
                    />
                  ) : (
                    <DefaultMuseAvatar color={acct.color} size={14} className="rounded-full" />
                  )}
                  <span className="max-w-[85px] truncate">{acct.name}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => void window.museDesk.startRegionScreenshot()}
              title={'Capturar região da tela e colar'}
              className="wf-press h-6.5 px-2 rounded-full bg-[var(--wf-well)] hover:bg-[var(--wf-well-hover)] text-[11px] text-[var(--wf-ink)] inline-flex items-center gap-1"
            >
              <Camera className="w-3 h-3 text-[var(--wf-accent)]" />
              {'Captura'}
            </button>
            <button
              type="button"
              onClick={() => window.museDesk.closeQuickAsk()}
              className="w-6.5 h-6.5 rounded-full flex items-center justify-center text-[var(--wf-tertiary)] hover:text-[var(--wf-ink)] hover:bg-[var(--wf-well)]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 px-3.5 py-2.5 flex flex-col gap-2">
          {payload.screenshotDataUrl && (
            <div className="flex items-center gap-2.5 p-1.5 rounded-xl bg-[var(--wf-well)] border border-[var(--wf-hairline)] shrink-0">
              <img
                src={payload.screenshotDataUrl}
                alt="Screenshot"
                className="h-11 w-auto max-w-[140px] rounded-lg object-cover border border-[var(--wf-hairline)]"
              />
              <div className="flex-1 min-w-0 text-[11px] text-[var(--wf-secondary)]">
                {'Captura anexada (cola sozinha na caixa de mensagem)'}
              </div>
              <button
                type="button"
                onClick={() => void window.museDesk.clearQuickAskScreenshot()}
                title={'Remover captura'}
                className="w-6 h-6 rounded-full flex items-center justify-center text-[var(--wf-tertiary)] hover:text-[var(--wf-flag)] hover:bg-[var(--wf-page)] shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <textarea
            autoFocus
            value={text}
            disabled={sending}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSubmit(true);
              }
            }}
            placeholder={'Pergunte qualquer coisa… Enter envia, Shift+Enter quebra a linha, Esc fecha'}
            className="flex-1 min-h-[72px] w-full p-2.5 rounded-xl bg-[var(--wf-well)]/80 text-[13px] text-[var(--wf-ink)] placeholder:text-[var(--wf-tertiary)] outline-none select-text resize-none leading-relaxed"
          />

          {errorMsg && (
            <div className="text-[11px] text-[var(--wf-flag)] truncate">{errorMsg}</div>
          )}
        </div>

        {/* Footer */}
        <div className="px-3.5 py-2 border-t border-[var(--wf-hairline)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            {payload.contextCards.length > 0 && (
              <div className="relative inline-flex items-center">
                <BookUser className="w-3.5 h-3.5 text-[var(--wf-accent)] absolute left-2 pointer-events-none" />
                <select
                  value=""
                  onChange={(e) => {
                    const card = payload.contextCards.find((c) => c.id === e.target.value);
                    if (card) {
                      setText((prev) => (prev ? `${card.content}\n\n${prev}` : card.content));
                    }
                  }}
                  className="h-7 pl-6.5 pr-2 rounded-full bg-[var(--wf-well)] text-[11px] text-[var(--wf-ink)] outline-none max-w-[130px]"
                >
                  <option value="">{'Inserir cartão…'}</option>
                  {payload.contextCards.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <label className="inline-flex items-center gap-1 text-[11px] text-[var(--wf-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={focusMainWindow || hasScreenshot}
                disabled={hasScreenshot}
                onChange={(e) => setFocusMainWindow(e.target.checked)}
                className="w-3.5 h-3.5 accent-[var(--wf-accent)]"
              />
              <ExternalLink className="w-3 h-3" />
              {'Voltar pra janela'}
            </label>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={sending || (!text.trim() && !hasScreenshot)}
              onClick={() => void handleSubmit(false)}
              className="wf-press h-7.5 px-3 rounded-full text-[11.5px] font-medium bg-[var(--wf-well)] hover:bg-[var(--wf-well-hover)] text-[var(--wf-ink)] inline-flex items-center gap-1 disabled:opacity-40"
            >
              <TextCursorInput className="w-3 h-3 text-[var(--wf-accent)]" />
              {'Só preencher'}
            </button>
            <button
              type="button"
              disabled={sending || (!text.trim() && !hasScreenshot)}
              onClick={() => void handleSubmit(true)}
              className="wf-press h-7.5 px-3.5 rounded-full text-[11.5px] font-medium bg-[var(--wf-accent)] text-[var(--wf-page)] hover:bg-[var(--wf-accent-hover)] inline-flex items-center gap-1 disabled:opacity-40"
            >
              {sending ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Send className="w-3 h-3" />
              )}
              {'Enviar'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const QuickAskWindow: React.FC = () => {
  const [payload, setPayload] = useState<QuickAskPayload | null>(null);

  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    void window.museDesk.getQuickAskState().then(setPayload);
    return window.museDesk.onQuickAskUpdated(setPayload);
  }, []);

  useEffect(() => {
    if (!payload) return;
    document.documentElement.setAttribute('data-theme', payload.resolvedTheme);
    document.documentElement.setAttribute('data-mica', 'false');
    document.documentElement.lang = 'pt-BR';
  }, [payload?.resolvedTheme]);

  if (!payload) return null;

  return <QuickAskInner payload={payload} />;
};
