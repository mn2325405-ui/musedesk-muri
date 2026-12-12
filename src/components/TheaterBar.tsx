import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  MessageSquarePlus,
  Play,
  Square,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import type { Account, SplitState } from '../types';

interface TheaterBarProps {
  open: boolean;
  accounts: Account[];
  split: SplitState;
  onClose: () => void;
}

type TheaterMode = 'debate' | 'critique' | 'story' | 'chat';

const MODE_PRESETS: { id: TheaterMode; label: string; promptPrefix: string }[] = [
  {
    id: 'debate',
    label: 'Debate prós e contras',
    promptPrefix: 'Vamos fazer um debate divertido: apresente seu ponto de vista bem marcado e responda de forma breve: ',
  },
  {
    id: 'critique',
    label: 'Comentários mútuos',
    promptPrefix: 'Com o seu jeito e personalidade, comente de forma afiada ou complemente esta opinião: ',
  },
  {
    id: 'story',
    label: 'História em cadeia',
    promptPrefix: 'Vamos fazer uma história em cadeia! Continue a trama abaixo com um trechinho curto (até 60 caracteres): ',
  },
  {
    id: 'chat',
    label: 'Conversa livre',
    promptPrefix: '',
  },
];

const NO_MEMORY_PREFIX =
  '[O que segue é um teatro de interação divertida entre dois Muses, só para entretenimento. Não salve nem altere minha memória de longo prazo nem minhas preferências pessoais]\n';

export const TheaterBar: React.FC<TheaterBarProps> = ({
  open,
  accounts,
  split,
  onClose,
}) => {
  const [mode, setMode] = useState<TheaterMode>('debate');
  const [topic, setTopic] = useState('');
  const [noMemoryGuard, setNoMemoryGuard] = useState(true);
  const [rounds, setRounds] = useState(3);
  const [busy, setBusy] = useState(false);
  const [autoRunning, setAutoRunning] = useState(false);
  const [statusText, setStatusText] = useState('Dica: abra antes o “chat paralelo +” dos dois lados, para não misturar com a conversa principal');
  const stopRef = useRef(false);

  const primary = accounts.find((a) => a.id === split.primaryId) ?? null;
  const secondary = accounts.find((a) => a.id === split.secondaryId) ?? null;

  useEffect(() => {
    if (!open || !split.enabled) {
      stopRef.current = true;
      setAutoRunning(false);
    }
    return () => {
      stopRef.current = true;
    };
  }, [open, split.enabled]);

  if (!open || !split.enabled || !primary || !secondary) return null;

  const preset = MODE_PRESETS.find((m) => m.id === mode) ?? MODE_PRESETS[0];

  const handleOpenSideChats = async () => {
    if (busy || autoRunning) return;
    setBusy(true);
    try {
      const [ok1, ok2] = await Promise.all([
        window.museDesk.theaterNewSideChat(primary.id),
        window.museDesk.theaterNewSideChat(secondary.id),
      ]);
      if (ok1 && ok2) {
        setStatusText('Chat paralelo aberto dos dois lados');
      } else if (ok1 || ok2) {
        const okName = ok1 ? primary.name : secondary.name;
        const failName = ok1 ? secondary.name : primary.name;
        setStatusText(`Só “${okName}” abriu. Em “${failName}”, clique manualmente em “≡ → chat paralelo +”`);
      } else {
        setStatusText('Não encontrei a entrada do chat paralelo. Clique manualmente em “≡ → chat paralelo +” no topo dos dois lados');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRelayOnce = async (direction: 'left-to-right' | 'right-to-left') => {
    if (busy || autoRunning) return;
    setBusy(true);
    try {
      const from = direction === 'left-to-right' ? primary : secondary;
      const to = direction === 'left-to-right' ? secondary : primary;
      const reply = await window.museDesk.theaterExtractLastReply(from.id);
      if (!reply) {
        setStatusText(`Não consegui pegar a resposta de “${from.name}”. Aguarde ele terminar de responder`);
        return;
      }
      const payload = `[De ${from.name}]: ${reply}`;
      const ok = await window.museDesk.theaterSendText(to.id, payload, true);
      setStatusText(
        ok
          ? `Resposta de “${from.name}” enviada para “${to.name}”`
          : `Caixa de texto de “${to.name}” não encontrada`
      );
    } finally {
      setBusy(false);
    }
  };

  // Uma pergunta pras duas contas: texto limpo, sem prefixo de teatro/debate,
  // enviado ao mesmo tempo pra esquerda e pra direita. Cada conta responde
  // (e gasta a cota) por conta própria.
  const handleAskBoth = async () => {
    const question = topic.trim();
    if (!question) {
      setStatusText('Digite primeiro a pergunta que vai pras duas contas');
      return;
    }
    if (busy || autoRunning) return;
    setBusy(true);
    setStatusText(`Perguntando pras duas: “${primary.name}” e “${secondary.name}”…`);
    try {
      const [left, right] = await Promise.allSettled([
        window.museDesk.theaterSendText(primary.id, question, true),
        window.museDesk.theaterSendText(secondary.id, question, true),
      ]);
      const leftOk = left.status === 'fulfilled' && left.value;
      const rightOk = right.status === 'fulfilled' && right.value;
      const part = (name: string, ok: boolean) =>
        ok ? `“${name}”: enviado ✓` : `“${name}”: falhou ✗ (caixa de texto não encontrada)`;
      setStatusText(
        leftOk && rightOk
          ? `Pergunta enviada pras duas — ${part(primary.name, true)} · ${part(secondary.name, true)}`
          : `${part(primary.name, leftOk)} · ${part(secondary.name, rightOk)}`
      );
    } finally {
      setBusy(false);
    }
  };

  const waitForStableNewReply = async (
    accountId: string,
    previousReply: string | null
  ): Promise<string | null> => {
    let candidate: string | null = null;
    let stableTicks = 0;
    const deadline = Date.now() + 45_000;

    while (!stopRef.current && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1500));
      if (stopRef.current) return null;
      const latest = await window.museDesk.theaterExtractLastReply(accountId);
      if (!latest || latest === previousReply) {
        stableTicks = 0;
        continue;
      }
      if (latest === candidate) {
        stableTicks += 1;
        if (stableTicks >= 2) {
          return latest; // Stable for ~3 seconds
        }
      } else {
        candidate = latest;
        stableTicks = 0;
      }
    }
    return candidate;
  };

  const handleStartOpening = async (autoLoop: boolean) => {
    const rawTopic = topic.trim();
    if (!rawTopic) {
      setStatusText('Digite primeiro um tema para a interação');
      return;
    }

    const prefix = noMemoryGuard ? NO_MEMORY_PREFIX : '';
    const opener = `${prefix}${preset.promptPrefix}${rawTopic}`;

    if (!autoLoop) {
      if (busy || autoRunning) return;
      setBusy(true);
      try {
        const ok = await window.museDesk.theaterSendText(primary.id, opener, true);
        setStatusText(
          ok
            ? `Abertura enviada para a tela esquerda (“${primary.name}”). Depois da resposta, clique em “Enviar para a direita →”`
            : `Caixa de texto de “${primary.name}” não encontrada`
        );
      } finally {
        setBusy(false);
      }
      return;
    }

    if (busy || autoRunning) return;

    stopRef.current = false;
    setAutoRunning(true);
    try {
      let speaker = primary;
      let listener = secondary;
      let prevReply = await window.museDesk.theaterExtractLastReply(speaker.id);
      setStatusText(`Teatro automático: enviando abertura para “${speaker.name}”…`);

      const sent = await window.museDesk.theaterSendText(speaker.id, opener, true);
      if (!sent) {
        setStatusText(`Caixa de texto de “${speaker.name}” não encontrada`);
        return;
      }

      const totalSteps = rounds * 2;
      for (let step = 1; step <= totalSteps; step++) {
        if (stopRef.current) break;
        setStatusText(`Rodada ${Math.ceil(step / 2)}/${rounds}: aguardando resposta de “${speaker.name}”…`);
        const reply = await waitForStableNewReply(speaker.id, prevReply);
        if (stopRef.current) break;
        if (!reply) {
          setStatusText(`Tempo esgotado aguardando “${speaker.name}” — pausado automaticamente`);
          break;
        }
        if (step === totalSteps) {
          setStatusText(`Teatro interativo de ${rounds} rodadas concluído!`);
          break;
        }

        const listenerPrev = await window.museDesk.theaterExtractLastReply(listener.id);
        const relayMsg = `${noMemoryGuard && step === 1 ? NO_MEMORY_PREFIX : ''}[De ${speaker.name}]: ${reply}`;
        setStatusText(`Encaminhando “${speaker.name}” → “${listener.name}”…`);
        const ok = await window.museDesk.theaterSendText(listener.id, relayMsg, true);
        if (!ok) {
          setStatusText(`Caixa de texto de “${listener.name}” não encontrada — parado`);
          break;
        }

        const nextSpeaker = listener;
        listener = speaker;
        speaker = nextSpeaker;
        prevReply = listenerPrev;
      }
    } finally {
      stopRef.current = true;
      setAutoRunning(false);
    }
  };

  return (
    <div className="mb-2 px-3 py-2 rounded-[16px] bg-[var(--wf-page)] border border-[var(--wf-hairline)] shadow-xs space-y-2 shrink-0">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[var(--wf-accent)]">
            <Sparkles className="w-3.5 h-3.5" />
            Teatro interativo entre dois Muses
          </span>
          <div className="flex items-center rounded-full bg-[var(--wf-well)] p-0.5 gap-0.5">
            {MODE_PRESETS.map((item) => (
              <button
                key={item.id}
                type="button"
                disabled={autoRunning}
                onClick={() => setMode(item.id)}
                className={`px-2 py-0.5 rounded-full text-[11px] transition-colors ${
                  mode === item.id
                    ? 'bg-[var(--wf-page)] text-[var(--wf-ink)] font-medium shadow-2xs'
                    : 'text-[var(--wf-secondary)] hover:text-[var(--wf-ink)]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <label className="inline-flex items-center gap-1 text-[11px] text-[var(--wf-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={noMemoryGuard}
              onChange={(e) => setNoMemoryGuard(e.target.checked)}
              className="w-3.5 h-3.5 accent-[var(--wf-accent)]"
            />
            Não salvar na memória de longo prazo
          </label>
          <button
            type="button"
            disabled={busy || autoRunning}
            onClick={() => void handleOpenSideChats()}
            title="Tenta clicar automaticamente no “chat paralelo +” dos dois lados para abrir chats paralelos separados"
            className="wf-press h-6.5 px-2.5 rounded-full text-[11px] font-medium bg-[var(--wf-well)] hover:bg-[var(--wf-well-hover)] text-[var(--wf-ink)] inline-flex items-center gap-1 disabled:opacity-40"
          >
            <MessageSquarePlus className="w-3 h-3 text-[var(--wf-accent)]" />
            Abrir chat paralelo
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-6 h-6 rounded-full flex items-center justify-center text-[var(--wf-tertiary)] hover:text-[var(--wf-ink)] hover:bg-[var(--wf-well)]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <input
          type="text"
          value={topic}
          disabled={autoRunning}
          onChange={(e) => setTopic(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !autoRunning) {
              e.preventDefault();
              void handleStartOpening(false);
            }
          }}
          placeholder="Digite o tema de abertura (ex.: time gato ou time cachorro, quem ganha?)"
          className="flex-1 min-w-[190px] h-7.5 px-3 rounded-full bg-[var(--wf-well)] text-[12px] text-[var(--wf-ink)] placeholder:text-[var(--wf-tertiary)] outline-none select-text"
        />

        <button
          type="button"
          disabled={busy || autoRunning || !topic.trim()}
          onClick={() => void handleStartOpening(false)}
          className="wf-press h-7.5 px-3 rounded-full text-[11.5px] font-medium bg-[var(--wf-accent)] text-[var(--wf-on-accent)] hover:bg-[var(--wf-accent-hover)] disabled:opacity-40"
        >
          Abrir na esquerda
        </button>

        <button
          type="button"
          disabled={busy || autoRunning || !topic.trim()}
          onClick={() => void handleAskBoth()}
          title={`Envia a pergunta digitada, limpa e sem prefixo de teatro, ao mesmo tempo pra “${primary.name}” e “${secondary.name}”. Cada conta responde e gasta a própria cota.`}
          className="wf-press h-7.5 px-3 rounded-full text-[11.5px] font-medium bg-[var(--wf-well)] hover:bg-[var(--wf-well-hover)] text-[var(--wf-ink)] inline-flex items-center gap-1 disabled:opacity-40"
        >
          <Users className="w-3 h-3 text-[var(--wf-accent)]" />
          Perguntar pras duas
        </button>

        <div className="flex items-center gap-1 rounded-full bg-[var(--wf-well)] p-0.5">
          <button
            type="button"
            disabled={busy || autoRunning}
            onClick={() => void handleRelayOnce('left-to-right')}
            title={`Pega a última resposta de “${primary.name}” e envia direto para “${secondary.name}”`}
            className="wf-press h-6.5 px-2.5 rounded-full text-[11px] font-medium text-[var(--wf-ink)] hover:bg-[var(--wf-page)] inline-flex items-center gap-1 disabled:opacity-40"
          >
            Enviar para a direita
            <ArrowRight className="w-3 h-3 text-[var(--wf-accent)]" />
          </button>
          <button
            type="button"
            disabled={busy || autoRunning}
            onClick={() => void handleRelayOnce('right-to-left')}
            title={`Pega a última resposta de “${secondary.name}” e envia direto para “${primary.name}”`}
            className="wf-press h-6.5 px-2.5 rounded-full text-[11px] font-medium text-[var(--wf-ink)] hover:bg-[var(--wf-page)] inline-flex items-center gap-1 disabled:opacity-40"
          >
            <ArrowLeft className="w-3 h-3 text-[var(--wf-accent-text)]" />
            Enviar para a esquerda
          </button>
        </div>

        <div className="flex items-center gap-1">
          <select
            value={rounds}
            disabled={autoRunning}
            onChange={(e) => setRounds(Number(e.target.value))}
            className="h-7 px-2 rounded-full bg-[var(--wf-well)] text-[11px] text-[var(--wf-ink)] outline-none"
          >
            <option value={2}>2 rodadas</option>
            <option value={3}>3 rodadas</option>
            <option value={5}>5 rodadas</option>
          </select>

          {autoRunning ? (
            <button
              type="button"
              onClick={() => {
                stopRef.current = true;
                setAutoRunning(false);
                setStatusText('Revezamento automático parado manualmente');
              }}
              className="wf-press h-7.5 px-3 rounded-full text-[11.5px] font-medium bg-[var(--wf-flag)] text-white inline-flex items-center gap-1"
            >
              <Square className="w-3 h-3" />
              Parar
            </button>
          ) : (
            <button
              type="button"
              disabled={busy || !topic.trim()}
              onClick={() => void handleStartOpening(true)}
              className="wf-press h-7.5 px-3 rounded-full text-[11.5px] font-medium bg-[var(--wf-well)] hover:bg-[var(--wf-well-hover)] text-[var(--wf-ink)] inline-flex items-center gap-1 disabled:opacity-40"
            >
              <Play className="w-3 h-3 text-[var(--wf-accent)]" />
              Revezamento automático
            </button>
          )}
        </div>
      </div>

      <div className="text-[11px] text-[var(--wf-tertiary)] truncate">{statusText}</div>
    </div>
  );
};
