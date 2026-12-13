import React, { useEffect, useState } from 'react';
import {
  BookUser,
  Pencil,
  Plus,
  Send,
  Sparkles,
  TextCursorInput,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Account,
  ContextCard,
  ContextCardCategory,
  ContextCardDraft,
} from '../types';

interface ContextCardsModalProps {
  open: boolean;
  accounts: Account[];
  focusedAccountId: string | null;
  cards: ContextCard[];
  onClose: () => void;
  onInjectCard: (cardId: string, accountId: string, autoSend: boolean) => Promise<void>;
}

export const ContextCardsModal: React.FC<ContextCardsModalProps> = ({
  open,
  accounts,
  focusedAccountId,
  cards,
  onClose,
  onInjectCard,
}) => {
  const [targetAccountId, setTargetAccountId] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ContextCardCategory>('profile');
  const [content, setContent] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTargetAccountId((prev) =>
      prev && accounts.some((a) => a.id === prev)
        ? prev
        : focusedAccountId || accounts[0]?.id || ''
    );
  }, [open, accounts, focusedAccountId]);

  if (!open) return null;

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setCategory('profile');
    setContent('');
  };

  const openEdit = (card: ContextCard) => {
    setEditingId(card.id);
    setTitle(card.title);
    setCategory(card.category);
    setContent(card.content);
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    const draft: ContextCardDraft = {
      title: title.trim(),
      category,
      content: content.trim(),
    };
    if (editingId) {
      await window.museDesk.updateContextCard(editingId, draft);
    } else {
      await window.museDesk.addContextCard(draft);
    }
    resetForm();
    setFormOpen(false);
  };

  const addStarterTemplate = async (preset: ContextCardDraft) => {
    await window.museDesk.addContextCard(preset);
  };

  const categoryLabel = (cat: ContextCardCategory) => {
    switch (cat) {
      case 'profile':
        return 'Perfil';
      case 'project':
        return 'Projeto';
      case 'style':
        return 'Estilo';
      default:
        return 'Personalizado';
    }
  };

  const handleInject = async (card: ContextCard, autoSend: boolean) => {
    if (!targetAccountId || busy) return;
    setBusy(true);
    try {
      onClose();
      await onInjectCard(card.id, targetAccountId, autoSend);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[2px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[620px] max-h-[86vh] flex flex-col rounded-[22px] bg-[var(--wf-page)] border border-[var(--wf-hairline)] shadow-[var(--wf-shadow-page)] overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--wf-hairline)] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-[var(--wf-accent-soft)] flex items-center justify-center">
              <BookUser className="w-4 h-4 text-[var(--wf-accent)]" />
            </div>
            <div>
              <h2 className="font-editorial text-[19px] text-[var(--wf-ink)]">
                Cartões de <em className="italic text-[var(--wf-accent)]">contexto</em>
              </h2>
              <p className="text-[11.5px] text-[var(--wf-secondary)]">
                {'Guarde seu perfil, o contexto de um projeto ou seu estilo de resposta em cartões e injete em qualquer conta com um clique'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="wf-press w-8 h-8 rounded-full flex items-center justify-center text-[var(--wf-secondary)] hover:text-[var(--wf-ink)] hover:bg-[var(--wf-well)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Action bar */}
        <div className="px-5 py-2.5 bg-[var(--wf-well)]/55 border-b border-[var(--wf-hairline)] flex items-center justify-between gap-2 flex-wrap shrink-0">
          <div className="flex items-center gap-2">
            <span className="text-[11.5px] text-[var(--wf-secondary)]">
              {'Conta de destino:'}
            </span>
            <select
              value={targetAccountId}
              onChange={(e) => setTargetAccountId(e.target.value)}
              className="h-7.5 px-2.5 rounded-full bg-[var(--wf-page)] border border-[var(--wf-hairline)] text-[12px] text-[var(--wf-ink)] outline-none"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => {
              if (formOpen) {
                setFormOpen(false);
                resetForm();
              } else {
                resetForm();
                setFormOpen(true);
              }
            }}
            className="wf-press h-7.5 px-3 rounded-full text-[11.5px] font-medium bg-[var(--wf-accent)] text-[var(--wf-page)] hover:bg-[var(--wf-accent-hover)] inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            {formOpen ? 'Fechar' : 'Novo cartão'}
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3.5">
          {formOpen && (
            <form
              onSubmit={(e) => void handleSave(e)}
              className="p-4 rounded-2xl bg-[var(--wf-well)]/75 border border-[var(--wf-hairline)] space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={'Título do cartão (ex.: Meu perfil de trabalho)'}
                  className="sm:col-span-2 h-8.5 px-3 rounded-xl bg-[var(--wf-page)] border border-[var(--wf-hairline)] text-[12.5px] text-[var(--wf-ink)] outline-none select-text"
                />
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ContextCardCategory)}
                  className="h-8.5 px-2.5 rounded-xl bg-[var(--wf-page)] border border-[var(--wf-hairline)] text-[12px] text-[var(--wf-ink)] outline-none"
                >
                  <option value="profile">{'Perfil'}</option>
                  <option value="project">{'Projeto'}</option>
                  <option value="style">{'Estilo'}</option>
                  <option value="custom">{'Personalizado'}</option>
                </select>
              </div>
              <textarea
                rows={4}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder={'Escreva o contexto ou as preferências de resposta pra injetar…'}
                className="w-full p-2.5 rounded-xl bg-[var(--wf-page)] border border-[var(--wf-hairline)] text-[12px] text-[var(--wf-ink)] outline-none select-text resize-y"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setFormOpen(false);
                    resetForm();
                  }}
                  className="h-7.5 px-3 rounded-full text-[11.5px] text-[var(--wf-secondary)] hover:bg-[var(--wf-page)]"
                >
                  {'Cancelar'}
                </button>
                <button
                  type="submit"
                  disabled={!title.trim() || !content.trim()}
                  className="wf-press h-7.5 px-4 rounded-full text-[11.5px] font-medium bg-[var(--wf-accent)] text-[var(--wf-page)] hover:bg-[var(--wf-accent-hover)] disabled:opacity-40"
                >
                  {'Salvar'}
                </button>
              </div>
            </form>
          )}

          {cards.length === 0 ? (
            <div className="py-8 text-center space-y-3">
              <Sparkles className="w-8 h-8 mx-auto text-[var(--wf-tertiary)] opacity-60" />
              <p className="font-editorial text-[16px] text-[var(--wf-ink)]">
                {'Nenhum cartão de contexto ainda'}
              </p>
              <p className="text-[12px] text-[var(--wf-secondary)] max-w-md mx-auto">
                {'Escolha um modelo pronto abaixo ou crie o seu no botão acima:'}
              </p>
              <div className="flex items-center justify-center gap-2 flex-wrap pt-1">
                <button
                  type="button"
                  onClick={() =>
                    void addStarterTemplate({
                      title: 'Meu perfil',
                      category: 'profile',
                      content: '[Sobre mim] Minha função/profissão é: ___; principais áreas de trabalho: ___; ferramentas que uso: ___. Guarde esse contexto e responda levando isso em conta nas próximas conversas.',
                    })
                  }
                  className="wf-press h-7.5 px-3 rounded-full text-[11.5px] bg-[var(--wf-well)] hover:bg-[var(--wf-well-hover)] text-[var(--wf-ink)]"
                >
                  + {'Modelo de perfil'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void addStarterTemplate({
                      title: 'Estilo de resposta',
                      category: 'style',
                      content: '[Preferências de resposta] Comece pela conclusão e por passos executáveis, sem enrolação; em código ou planos, aponte os casos-limite e os riscos direto.',
                    })
                  }
                  className="wf-press h-7.5 px-3 rounded-full text-[11.5px] bg-[var(--wf-well)] hover:bg-[var(--wf-well-hover)] text-[var(--wf-ink)]"
                >
                  + {'Modelo de estilo'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void addStarterTemplate({
                      title: 'Projeto atual',
                      category: 'project',
                      content: '[Projeto atual] Nome do projeto: ___; objetivo principal: ___; restrições importantes: ___. As próximas perguntas são sobre esse projeto.',
                    })
                  }
                  className="wf-press h-7.5 px-3 rounded-full text-[11.5px] bg-[var(--wf-well)] hover:bg-[var(--wf-well-hover)] text-[var(--wf-ink)]"
                >
                  + {'Modelo de projeto'}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {cards.map((card) => (
                <div
                  key={card.id}
                  className="p-3.5 rounded-2xl bg-[var(--wf-well)]/65 border border-[var(--wf-hairline)] space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--wf-accent-soft)] text-[var(--wf-accent)]">
                          {categoryLabel(card.category)}
                        </span>
                        <span className="font-editorial text-[15px] text-[var(--wf-ink)] truncate">
                          {card.title}
                        </span>
                      </div>
                      <p className="text-[12px] text-[var(--wf-secondary)] mt-1 whitespace-pre-wrap line-clamp-3 leading-relaxed">
                        {card.content}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEdit(card)}
                        title={'Editar'}
                        className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--wf-secondary)] hover:text-[var(--wf-ink)] hover:bg-[var(--wf-page)]"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void window.museDesk.deleteContextCard(card.id)}
                        title={'Excluir'}
                        className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--wf-secondary)] hover:text-[var(--wf-flag)] hover:bg-[var(--wf-page)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1.5 border-t border-[var(--wf-hairline)]/70">
                    <button
                      type="button"
                      disabled={!targetAccountId || busy}
                      onClick={() => void handleInject(card, false)}
                      className="wf-press h-7 px-3 rounded-full text-[11px] font-medium bg-[var(--wf-page)] border border-[var(--wf-hairline)] hover:border-[var(--wf-accent)] text-[var(--wf-ink)] inline-flex items-center gap-1 disabled:opacity-40"
                    >
                      <TextCursorInput className="w-3 h-3 text-[var(--wf-accent)]" />
                      {'Só preencher'}
                    </button>
                    <button
                      type="button"
                      disabled={!targetAccountId || busy}
                      onClick={() => void handleInject(card, true)}
                      className="wf-press h-7 px-3 rounded-full text-[11px] font-medium bg-[var(--wf-accent)] text-[var(--wf-page)] hover:bg-[var(--wf-accent-hover)] inline-flex items-center gap-1 disabled:opacity-40"
                    >
                      <Send className="w-3 h-3" />
                      {'Enviar agora'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
