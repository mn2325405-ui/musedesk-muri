import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  Clock,
  Loader2,
  RefreshCw,
  Send,
  X,
} from 'lucide-react';
import type { Account } from '../types';
import { DefaultMuseAvatar } from './DefaultMuseAvatar';

interface HandoffModalProps {
  open: boolean;
  accounts: Account[];
  /** Conta ativa/focada agora — é dela que o contexto sai. */
  sourceAccount: Account | null;
  /** Destino pré-selecionado (ex.: clique direito numa conta → continuar aqui). */
  initialDestinationId?: string | null;
  onClose: () => void;
}

type StepState = 'pending' | 'running' | 'ok' | 'fail' | 'skipped';

interface SendStep {
  id: string;
  label: string;
  state: StepState;
  detail?: string;
}

const COOLDOWN_OPTIONS: { minutes: number; label: string }[] = [
  { minutes: 30, label: '30 min' },
  { minutes: 60, label: '1 hora' },
  { minutes: 180, label: '3 horas' },
  { minutes: 360, label: '6 horas' },
  { minutes: 720, label: '12 horas' },
  { minutes: 1440, label: '24 horas' },
];

function cooldownRemaining(account: Account, now: number): number {
  return typeof account.cooldownUntil === 'number'
    ? Math.max(0, account.cooldownUntil - now)
    : 0;
}

function formatRemaining(ms: number): string {
  const totalMin = Math.ceil(ms / 60_000);
  if (totalMin < 60) return `${totalMin} min`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m > 0 ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
}

function formatClock(ts: number): string {
  return new Date(ts).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function buildTransferText(
  sourceName: string,
  replies: string[],
  note: string
): string {
  const context =
    replies.length > 0
      ? replies
          .map((reply, i) => `--- Resposta ${i + 1} ---\n${reply}`)
          .join('\n\n')
      : '(não consegui extrair as respostas anteriores — me baseio só na nota acima)';
  return [
    '[Continuação de conversa — vim de outra conta do Muse]',
    '',
    `Oi! Eu estava conversando com você em outra conta (“${sourceName}”) e precisei trocar de conta (por exemplo, porque a cota acabou). Não é uma conversa nova do zero: continua daqui, sem repetir tudo que já foi feito.`,
    '',
    'O que eu estava fazendo / próximo passo:',
    note.trim() ||
      '(não informei — deduz pelo contexto abaixo e me confirma antes de sair fazendo)',
    '',
    'Contexto recente da conversa anterior (últimas respostas do Muse na outra conta, da mais antiga pra mais recente):',
    context,
    '--- fim do contexto ---',
    '',
    'Confirma rapidinho, em 1 ou 2 linhas, onde a gente parou e já continua a tarefa daí. Se faltar alguma informação, me pergunta em vez de inventar.',
  ].join('\n');
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const HandoffModal: React.FC<HandoffModalProps> = ({
  open,
  accounts,
  sourceAccount,
  initialDestinationId,
  onClose,
}) => {
  const [destinationId, setDestinationId] = useState<string>('');
  const [replyLimit, setReplyLimit] = useState(5);
  const [note, setNote] = useState('');
  const [transferText, setTransferText] = useState('');
  const [extractedCount, setExtractedCount] = useState<number | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [steps, setSteps] = useState<SendStep[]>([]);
  const [markCooldown, setMarkCooldown] = useState(false);
  const [cooldownMinutes, setCooldownMinutes] = useState(180);
  const [now, setNow] = useState(() => Date.now());
  const wasOpenRef = useRef(false);

  const destinations = useMemo(
    () => accounts.filter((a) => a.id !== sourceAccount?.id),
    [accounts, sourceAccount?.id]
  );
  const destination =
    destinations.find((a) => a.id === destinationId) ?? destinations[0] ?? null;
  const destinationCooldownMs = destination
    ? cooldownRemaining(destination, now)
    : 0;
  const busy = extracting || sending;

  // Reseta o formulário toda vez que o modal abre (não a cada snapshot novo).
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      const nowTs = Date.now();
      setNow(nowTs);
      const candidates = accounts.filter((a) => a.id !== sourceAccount?.id);
      const preferred =
        candidates.find((a) => a.id === initialDestinationId) ??
        candidates.find((a) => cooldownRemaining(a, nowTs) === 0) ??
        candidates[0];
      setDestinationId(preferred?.id ?? '');
      setReplyLimit(5);
      setNote('');
      setTransferText('');
      setExtractedCount(null);
      setExtracting(false);
      setSending(false);
      setSent(false);
      setStatusText('');
      setSteps([]);
      setMarkCooldown(false);
      setCooldownMinutes(180);
    }
    wasOpenRef.current = open;
    // Só na abertura: accounts/sourceAccount entram pelo valor daquele momento.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, [open]);

  if (!open) return null;

  const handleExtract = async () => {
    if (!sourceAccount || busy) return;
    setExtracting(true);
    setSent(false);
    setSteps([]);
    setStatusText(
      `Extraindo as últimas ${replyLimit} respostas de “${sourceAccount.name}”…`
    );
    try {
      const replies = await window.museDesk.theaterExtractRecentReplies(
        sourceAccount.id,
        replyLimit
      );
      if (!replies || replies.length === 0) {
        setExtractedCount(0);
        setStatusText(
          `Não achei respostas carregadas na tela de “${sourceAccount.name}”. Abra a conversa nessa conta, role até as respostas aparecerem e tente de novo — ou escreva/cole o contexto direto no texto abaixo.`
        );
        return;
      }
      setExtractedCount(replies.length);
      setTransferText(buildTransferText(sourceAccount.name, replies, note));
      setStatusText(
        `Contexto montado com ${replies.length} ${replies.length === 1 ? 'resposta' : 'respostas'} de “${sourceAccount.name}”. Confere e edita o texto antes de enviar — só vai o que estiver aí.`
      );
    } catch {
      setExtractedCount(0);
      setStatusText(
        'A extração falhou. Tente de novo ou escreva/cole o contexto direto no texto abaixo — nada foi enviado.'
      );
    } finally {
      setExtracting(false);
    }
  };

  const handleSend = async () => {
    if (!sourceAccount || !destination || busy || sent) return;
    const text = transferText.trim();
    if (!text) {
      setStatusText('Extraia o contexto ou escreva o texto de transferência antes de enviar.');
      return;
    }

    const nextSteps: SendStep[] = [
      { id: 'activate', label: `Ativar a conta destino “${destination.name}”`, state: 'pending' },
      { id: 'sidechat', label: 'Abrir um chat paralelo novo no destino', state: 'pending' },
      { id: 'send', label: 'Enviar o texto de transferência', state: 'pending' },
      ...(markCooldown
        ? [
            {
              id: 'cooldown',
              label: `Marcar “${sourceAccount.name}” em cooldown`,
              state: 'pending' as StepState,
            },
          ]
        : []),
    ];
    const updateStep = (id: string, patch: Partial<SendStep>) => {
      const idx = nextSteps.findIndex((s) => s.id === id);
      if (idx !== -1) nextSteps[idx] = { ...nextSteps[idx], ...patch };
      setSteps([...nextSteps]);
    };

    setSending(true);
    setSteps([...nextSteps]);
    setStatusText('Enviando… não feche o modal até terminar.');
    try {
      // 1) Ativa o destino (acorda a conta se estiver hibernando).
      updateStep('activate', { state: 'running' });
      await window.museDesk.activateAccount(destination.id);
      await wait(900);
      updateStep('activate', { state: 'ok' });

      // 2) Chat paralelo novo — se falhar, para aqui pra não jogar o texto
      // na conversa errada do destino. O texto editado fica no modal.
      updateStep('sidechat', { state: 'running' });
      let sideChatOk = await window.museDesk.theaterNewSideChat(destination.id);
      if (!sideChatOk) {
        await wait(1000);
        sideChatOk = await window.museDesk.theaterNewSideChat(destination.id);
      }
      if (!sideChatOk) {
        updateStep('sidechat', {
          state: 'fail',
          detail: 'não achei a entrada do chat paralelo',
        });
        updateStep('send', { state: 'skipped', detail: 'não enviado' });
        if (markCooldown) updateStep('cooldown', { state: 'skipped' });
        setStatusText(
          `Não consegui abrir o chat paralelo em “${destination.name}”, então NÃO enviei nada (pra não cair na conversa errada). Seu texto continua aqui: feche o modal, abra manualmente “≡ → chat paralelo +” nessa conta e tente de novo.`
        );
        return;
      }
      updateStep('sidechat', { state: 'ok' });
      await wait(600);

      // 3) Injeta e envia o texto editado.
      updateStep('send', { state: 'running' });
      let sendOk = await window.museDesk.theaterSendText(destination.id, text, true);
      if (!sendOk) {
        await wait(1000);
        sendOk = await window.museDesk.theaterSendText(destination.id, text, true);
      }
      if (!sendOk) {
        updateStep('send', {
          state: 'fail',
          detail: 'caixa de mensagem não encontrada',
        });
        if (markCooldown) updateStep('cooldown', { state: 'skipped' });
        setStatusText(
          `O chat paralelo abriu, mas não achei a caixa de mensagem em “${destination.name}”. Nada foi enviado e seu texto continua aqui — confere se a conta carregou/logou e tente de novo.`
        );
        return;
      }
      updateStep('send', { state: 'ok' });

      // 4) Cooldown da origem, só depois que o envio deu certo.
      if (markCooldown) {
        updateStep('cooldown', { state: 'running' });
        try {
          await window.museDesk.setAccountCooldown(
            sourceAccount.id,
            cooldownMinutes,
            'cota / continuação em outra conta'
          );
          updateStep('cooldown', {
            state: 'ok',
            detail: `por ${formatRemaining(cooldownMinutes * 60_000)}`,
          });
        } catch {
          updateStep('cooldown', { state: 'fail', detail: 'não consegui marcar' });
        }
      }

      setSent(true);
      setStatusText(
        `Pronto: contexto enviado pra “${destination.name}”, que já está ativa. Fecha o modal pra ver a resposta dela.`
      );
    } catch {
      setStatusText(
        'Algo falhou no meio do envio. Seu texto continua aqui — confere a conta destino antes de tentar de novo, pra não enviar duplicado.'
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[2px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="w-full max-w-[620px] max-h-[88vh] flex flex-col rounded-[22px] bg-[var(--wf-page)] border border-[var(--wf-hairline)] shadow-[var(--wf-shadow-page)] overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--wf-hairline)] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-[var(--wf-accent-soft)] flex items-center justify-center shrink-0">
              <ArrowRightLeft className="w-4 h-4 text-[var(--wf-accent)]" />
            </div>
            <div className="min-w-0">
              <h2 className="font-editorial text-[19px] text-[var(--wf-ink)] leading-tight">
                Continuar em <em className="italic text-[var(--wf-accent)]">outra conta</em>
              </h2>
              <p className="text-[11.5px] text-[var(--wf-secondary)]">
                Leva o contexto recente pra outra conta quando a cota desta acabar.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="wf-press w-8 h-8 rounded-full flex items-center justify-center text-[var(--wf-secondary)] hover:text-[var(--wf-ink)] hover:bg-[var(--wf-well)] disabled:opacity-40 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {!sourceAccount || destinations.length === 0 ? (
            <div className="py-8 text-center space-y-2">
              <ArrowRightLeft className="w-8 h-8 mx-auto text-[var(--wf-tertiary)] opacity-60" />
              <p className="font-editorial text-[16px] text-[var(--wf-ink)]">
                Precisa de pelo menos 2 contas
              </p>
              <p className="text-[12px] text-[var(--wf-secondary)] max-w-xs mx-auto leading-relaxed">
                Adicione outra conta Muse pra poder continuar a conversa nela
                quando a cota desta acabar.
              </p>
            </div>
          ) : (
            <>
              {/* Origem → destino */}
              <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
                <div>
                  <div className="text-[10.5px] font-semibold uppercase tracking-[1px] text-[var(--wf-tertiary)] mb-1.5">
                    Conta de origem (ativa)
                  </div>
                  <div className="h-10 px-3 rounded-xl bg-[var(--wf-well)] border border-[var(--wf-hairline)] flex items-center gap-2 min-w-0">
                    {sourceAccount.avatarUrl ? (
                      <img
                        src={sourceAccount.avatarUrl}
                        alt={sourceAccount.name}
                        className="w-6 h-6 rounded-lg object-cover shrink-0"
                      />
                    ) : (
                      <DefaultMuseAvatar
                        color={sourceAccount.color}
                        size={24}
                        className="rounded-lg shrink-0"
                      />
                    )}
                    <span className="text-[12.5px] font-medium text-[var(--wf-ink)] truncate">
                      {sourceAccount.name}
                    </span>
                  </div>
                </div>
                <ArrowRightLeft className="w-4 h-4 text-[var(--wf-accent)] mb-3" />
                <div>
                  <label
                    htmlFor="handoff-destination"
                    className="block text-[10.5px] font-semibold uppercase tracking-[1px] text-[var(--wf-tertiary)] mb-1.5"
                  >
                    Conta destino
                  </label>
                  <select
                    id="handoff-destination"
                    value={destination?.id ?? ''}
                    disabled={busy}
                    onChange={(e) => {
                      setDestinationId(e.target.value);
                      setSent(false);
                      setSteps([]);
                    }}
                    className="w-full h-10 px-3 rounded-xl bg-[var(--wf-well)] border border-[var(--wf-hairline)] text-[12.5px] text-[var(--wf-ink)] outline-none disabled:opacity-40"
                  >
                    {destinations.map((acct) => {
                      const remaining = cooldownRemaining(acct, now);
                      return (
                        <option key={acct.id} value={acct.id}>
                          {acct.name}
                          {remaining > 0 && acct.cooldownUntil
                            ? ` — em cooldown até ${formatClock(acct.cooldownUntil)}`
                            : ' — livre'}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              {destination && destinationCooldownMs > 0 && destination.cooldownUntil && (
                <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-[var(--wf-accent-soft)] text-[11.5px] text-[var(--wf-ink)]">
                  <Clock className="w-3.5 h-3.5 text-[var(--wf-accent)] shrink-0 mt-0.5" />
                  <span>
                    “{destination.name}” está em cooldown até{' '}
                    {formatClock(destination.cooldownUntil)} (faltam{' '}
                    {formatRemaining(destinationCooldownMs)}). Dá pra enviar mesmo
                    assim, mas talvez ela também esteja sem cota — prefira uma
                    conta “livre” se tiver.
                  </span>
                </div>
              )}

              {/* Nota + extração */}
              <div>
                <label
                  htmlFor="handoff-note"
                  className="block text-[10.5px] font-semibold uppercase tracking-[1px] text-[var(--wf-tertiary)] mb-1.5"
                >
                  O que eu estava fazendo / próximo passo (opcional)
                </label>
                <input
                  id="handoff-note"
                  type="text"
                  value={note}
                  disabled={busy}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Ex.: montando o roteiro do vídeo da moringa, falta o CTA final"
                  className="w-full h-10 px-3 rounded-xl bg-[var(--wf-well)] text-[12.5px] text-[var(--wf-ink)] placeholder:text-[var(--wf-tertiary)] outline-none select-text disabled:opacity-40"
                />
                <p className="text-[11px] text-[var(--wf-tertiary)] mt-1">
                  A nota entra no texto quando você extrai o contexto. Se mudar a
                  nota depois, extraia de novo ou edite o texto direto.
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <select
                  value={replyLimit}
                  disabled={busy}
                  onChange={(e) => setReplyLimit(Number(e.target.value))}
                  title="Quantas respostas recentes do Muse levar"
                  className="h-9 px-2.5 rounded-full bg-[var(--wf-well)] border border-[var(--wf-hairline)] text-[11.5px] text-[var(--wf-ink)] outline-none disabled:opacity-40"
                >
                  <option value={3}>Últimas 3 respostas</option>
                  <option value={5}>Últimas 5 respostas</option>
                  <option value={8}>Últimas 8 respostas</option>
                </select>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleExtract()}
                  className="wf-press h-9 px-4 rounded-full text-[12px] font-medium bg-[var(--wf-well)] hover:bg-[var(--wf-well-hover)] text-[var(--wf-ink)] inline-flex items-center gap-1.5 disabled:opacity-40"
                >
                  {extracting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--wf-accent)]" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5 text-[var(--wf-accent)]" />
                  )}
                  {extractedCount === null
                    ? 'Extrair contexto e montar texto'
                    : 'Extrair de novo'}
                </button>
                {extractedCount !== null && extractedCount > 0 && (
                  <span className="text-[11px] text-[var(--wf-secondary)]">
                    {extractedCount}{' '}
                    {extractedCount === 1 ? 'resposta extraída' : 'respostas extraídas'}
                  </span>
                )}
              </div>

              {/* Texto editável */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="handoff-text"
                    className="text-[10.5px] font-semibold uppercase tracking-[1px] text-[var(--wf-tertiary)]"
                  >
                    Texto que vai pra outra conta (editável)
                  </label>
                  <span className="text-[10.5px] tabular-nums text-[var(--wf-tertiary)]">
                    {transferText.length} caracteres
                  </span>
                </div>
                <textarea
                  id="handoff-text"
                  value={transferText}
                  disabled={busy}
                  onChange={(e) => {
                    setTransferText(e.target.value);
                    setSent(false);
                  }}
                  rows={10}
                  placeholder="Clique em “Extrair contexto e montar texto” — ou escreva/cole aqui o que a outra conta precisa saber."
                  className="w-full px-3 py-2.5 rounded-xl bg-[var(--wf-well)] text-[12.5px] leading-relaxed text-[var(--wf-ink)] placeholder:text-[var(--wf-tertiary)] outline-none select-text resize-y disabled:opacity-40"
                />
                <p className="flex items-start gap-1.5 text-[11px] text-[var(--wf-tertiary)] mt-1.5 leading-relaxed">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--wf-accent)]" />
                  <span>
                    Só vão as últimas respostas extraídas da tela desta conta —
                    não vai a conversa inteira, nem a memória da outra conta.
                    Apague do texto qualquer coisa que você não queira mandar.
                  </span>
                </p>
              </div>

              {/* Cooldown da origem */}
              <div className="flex items-center gap-2 flex-wrap">
                <label className="inline-flex items-center gap-1.5 text-[12px] text-[var(--wf-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={markCooldown}
                    disabled={busy}
                    onChange={(e) => setMarkCooldown(e.target.checked)}
                    className="w-3.5 h-3.5 accent-[var(--wf-accent)]"
                  />
                  Marcar “{sourceAccount.name}” em cooldown depois de enviar
                </label>
                {markCooldown && (
                  <select
                    value={cooldownMinutes}
                    disabled={busy}
                    onChange={(e) => setCooldownMinutes(Number(e.target.value))}
                    className="h-8 px-2.5 rounded-full bg-[var(--wf-well)] border border-[var(--wf-hairline)] text-[11.5px] text-[var(--wf-ink)] outline-none disabled:opacity-40"
                  >
                    {COOLDOWN_OPTIONS.map((opt) => (
                      <option key={opt.minutes} value={opt.minutes}>
                        por {opt.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Etapas do envio */}
              {steps.length > 0 && (
                <div className="px-3 py-2.5 rounded-xl bg-[var(--wf-well)]/70 border border-[var(--wf-hairline)] space-y-1.5">
                  {steps.map((step) => (
                    <div
                      key={step.id}
                      className="flex items-center gap-2 text-[12px] text-[var(--wf-ink)]"
                    >
                      {step.state === 'running' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--wf-accent)] shrink-0" />
                      ) : step.state === 'ok' ? (
                        <Check className="w-3.5 h-3.5 text-[var(--wf-accent)] shrink-0" />
                      ) : step.state === 'fail' ? (
                        <X className="w-3.5 h-3.5 text-[var(--wf-flag)] shrink-0" />
                      ) : (
                        <span className="w-3.5 h-3.5 rounded-full border border-[var(--wf-hairline)] shrink-0" />
                      )}
                      <span className={step.state === 'skipped' ? 'text-[var(--wf-tertiary)]' : ''}>
                        {step.label}
                        {step.detail ? ` — ${step.detail}` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {statusText && (
                <p className="text-[12px] leading-relaxed text-[var(--wf-secondary)]">
                  {statusText}
                </p>
              )}
            </>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-[var(--wf-hairline)] flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="wf-press h-9 px-4 rounded-full text-[12px] font-medium bg-[var(--wf-well)] hover:bg-[var(--wf-well-hover)] text-[var(--wf-ink)] disabled:opacity-40"
          >
            {sent ? 'Fechar e ver a conta destino' : 'Cancelar'}
          </button>
          {sourceAccount && destinations.length > 0 && !sent && (
            <button
              type="button"
              disabled={busy || !destination || !transferText.trim()}
              onClick={() => void handleSend()}
              className="wf-press h-9 px-4 rounded-full text-[12px] font-medium bg-[var(--wf-accent)] text-[var(--wf-on-accent)] hover:bg-[var(--wf-accent-hover)] inline-flex items-center gap-1.5 disabled:opacity-40"
            >
              {sending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              Enviar pra {destination ? `“${destination.name}”` : 'conta destino'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
