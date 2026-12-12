import React, { useEffect, useState } from 'react';
import {
  Blocks,
  Check,
  Download,
  FileText,
  Pencil,
  Plug,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  Account,
  SharedExtension,
  SharedExtensionDraft,
} from '../types';

interface ExtensionsModalProps {
  open: boolean;
  accounts: Account[];
  activeAccountId: string | null;
  extensions: SharedExtension[];
  onClose: () => void;
  onSelectAccount: (accountId: string) => void;
}

type FilterKind = 'all' | 'mcp' | 'skill';

export const ExtensionsModal: React.FC<ExtensionsModalProps> = ({
  open,
  accounts,
  activeAccountId,
  extensions,
  onClose,
  onSelectAccount,
}) => {
  const [auditAccountId, setAuditAccountId] = useState<string>(
    activeAccountId || accounts[0]?.id || ''
  );
  const [filterKind, setFilterKind] = useState<FilterKind>('all');
  const [statusText, setStatusText] = useState('');
  const [busy, setBusy] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [kind, setKind] = useState<'skill' | 'mcp'>('mcp');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [mcpUrl, setMcpUrl] = useState('');
  const [mcpTransport, setMcpTransport] = useState<
    'streamable-http' | 'sse' | 'stdio'
  >('streamable-http');
  const [mcpAuth, setMcpAuth] = useState<'oauth' | 'api-key' | 'none'>('oauth');
  const [mcpCommand, setMcpCommand] = useState('');
  const [skillContent, setSkillContent] = useState('');
  const [installedIds, setInstalledIds] = useState<string[]>([]);

  useEffect(() => {
    if (open) {
      setAuditAccountId((prev) =>
        prev && accounts.some((a) => a.id === prev)
          ? prev
          : activeAccountId || accounts[0]?.id || ''
      );
      setStatusText('');
    }
  }, [open, activeAccountId, accounts]);

  if (!open) return null;

  const resetForm = () => {
    setEditingId(null);
    setKind('mcp');
    setName('');
    setDescription('');
    setMcpUrl('');
    setMcpTransport('streamable-http');
    setMcpAuth('oauth');
    setMcpCommand('');
    setSkillContent('');
    setInstalledIds(auditAccountId ? [auditAccountId] : []);
  };

  const openCreateForm = () => {
    resetForm();
    setFormOpen(true);
  };

  const openEditForm = (ext: SharedExtension) => {
    setEditingId(ext.id);
    setKind(ext.kind);
    setName(ext.name);
    setDescription(ext.description);
    setMcpUrl(ext.mcpUrl ?? '');
    setMcpTransport(
      ext.mcpTransport ?? (ext.mcpUrl ? 'streamable-http' : 'stdio')
    );
    setMcpAuth(ext.mcpAuth ?? 'oauth');
    setMcpCommand(ext.mcpCommand ?? '');
    setSkillContent(ext.skillContent ?? '');
    setInstalledIds([...ext.installedAccountIds]);
    setFormOpen(true);
  };

  const handleAuditSend = async () => {
    if (!auditAccountId || busy) return;
    setBusy(true);
    try {
      const ok = await window.museDesk.auditAccountExtensions(auditAccountId);
      const acctName = accounts.find((a) => a.id === auditAccountId)?.name ?? 'essa conta';
      setStatusText(
        ok
          ? `Pedido de inventário enviado para “${acctName}”. Quando ele responder com o JSON completo, clique em “② Ler resposta e importar” à direita`
          : `Não foi possível enviar o pedido para “${acctName}”. Abra a página da conversa e confira se a caixa de texto está disponível`
      );
    } finally {
      setBusy(false);
    }
  };

  const handleImportReply = async () => {
    if (!auditAccountId || busy) return;
    setBusy(true);
    try {
      const res = await window.museDesk.importExtensionsFromReply(auditAccountId);
      if (res.ok) {
        setStatusText(`${res.imported} skill(s)/MCP importado(s) da resposta para a biblioteca compartilhada`);
      } else {
        setStatusText(res.error || 'Falha ao importar');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setStatusText('Preencha o nome da skill ou do MCP');
      return;
    }
    if (kind === 'mcp' && mcpTransport !== 'stdio' && !mcpUrl.trim()) {
      setStatusText('Para MCP remoto, preencha a URL do serviço (para ferramenta local na VM, mude para stdio)');
      return;
    }

    const draft: SharedExtensionDraft = {
      kind,
      name: trimmedName,
      description: description.trim(),
      mcpUrl:
        kind === 'mcp' && mcpTransport !== 'stdio' && mcpUrl.trim()
          ? mcpUrl.trim()
          : undefined,
      mcpTransport: kind === 'mcp' ? mcpTransport : undefined,
      mcpAuth: kind === 'mcp' ? mcpAuth : undefined,
      mcpCommand:
        kind === 'mcp' && mcpCommand.trim() ? mcpCommand.trim() : undefined,
      skillContent: kind === 'skill' ? skillContent.trim() : undefined,
      installedAccountIds: installedIds,
      sourceAccountId: auditAccountId || installedIds[0],
    };

    if (editingId) {
      await window.museDesk.updateExtension(editingId, draft);
      setStatusText(`“${trimmedName}” atualizado`);
    } else {
      await window.museDesk.addExtension(draft);
      setStatusText(`“${trimmedName}” adicionado à biblioteca compartilhada`);
    }
    setFormOpen(false);
    resetForm();
  };

  const handleSyncToAccount = async (ext: SharedExtension, acct: Account) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await window.museDesk.syncExtensionToAccount(ext.id, acct.id);
      if (res.ok) {
        setStatusText(
          ext.kind === 'mcp'
            ? `Instrução de conexão MCP enviada para “${acct.name}”. Vá até lá, confirme/autorize e já pode usar`
            : `Regras de instalação da skill enviadas para “${acct.name}”. É só aguardar ele confirmar que salvou`
        );
      } else {
        setStatusText(res.error || 'Falha ao enviar a sincronização');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSyncAllToAccount = async (acct: Account) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await window.museDesk.syncAllExtensionsToAccount(
        acct.id,
        filterKind
      );
      if (res.ok) {
        setStatusText(
          `${res.count} skill(s)/MCP enviado(s) de uma vez para “${acct.name}”. Vá até lá e confirme/autorize`
        );
      } else {
        setStatusText(res.error || 'Falha na sincronização em lote');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSkillFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      if (text) {
        setSkillContent(text);
        if (!name.trim()) {
          setName(file.name.replace(/\.(md|txt)$/i, ''));
        }
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const filtered = extensions.filter(
    (item) => filterKind === 'all' || item.kind === filterKind
  );
  const mcpCount = extensions.filter((e) => e.kind === 'mcp').length;
  const skillCount = extensions.filter((e) => e.kind === 'skill').length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[2px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[680px] max-h-[86vh] flex flex-col rounded-[22px] bg-[var(--wf-page)] border border-[var(--wf-hairline)] shadow-[var(--wf-shadow-page)] overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--wf-hairline)] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-[var(--wf-accent-soft)] flex items-center justify-center">
              <Blocks className="w-4 h-4 text-[var(--wf-accent)]" />
            </div>
            <div>
              <h2 className="font-editorial text-[19px] text-[var(--wf-ink)]">
                Skills &amp; MCP <em className="italic text-[var(--wf-accent)]">Central compartilhada</em>
              </h2>
              <p className="text-[11.5px] text-[var(--wf-secondary)]">
                Veja e faça backup das suas skills/MCPs personalizados ({mcpCount} MCPs · {skillCount} skills salvos) e sincronize com outras contas Muse em um clique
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

        {/* Audit & Action Bar */}
        <div className="px-5 py-3 bg-[var(--wf-well)]/55 border-b border-[var(--wf-hairline)] space-y-2 shrink-0">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              <select
                value={auditAccountId}
                onChange={(e) => setAuditAccountId(e.target.value)}
                className="h-7.5 px-2.5 rounded-full bg-[var(--wf-page)] border border-[var(--wf-hairline)] text-[12px] text-[var(--wf-ink)] outline-none"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={busy || !auditAccountId}
                onClick={() => void handleAuditSend()}
                className="wf-press h-7.5 px-3 rounded-full text-[11.5px] font-medium bg-[var(--wf-accent)] text-[var(--wf-on-accent)] hover:bg-[var(--wf-accent-hover)] inline-flex items-center gap-1 disabled:opacity-40"
              >
                <Send className="w-3 h-3" />
                ① Pedir a esse Muse o inventário do que está instalado
              </button>

              <button
                type="button"
                disabled={busy || !auditAccountId}
                onClick={() => void handleImportReply()}
                className="wf-press h-7.5 px-3 rounded-full text-[11.5px] font-medium bg-[var(--wf-page)] border border-[var(--wf-hairline)] hover:border-[var(--wf-accent)] text-[var(--wf-ink)] inline-flex items-center gap-1 disabled:opacity-40"
              >
                <Download className="w-3 h-3 text-[var(--wf-accent)]" />
                ② Ler resposta e importar
              </button>
            </div>

            <button
              type="button"
              onClick={() => (formOpen ? setFormOpen(false) : openCreateForm())}
              className="wf-press h-7.5 px-3 rounded-full text-[11.5px] font-medium bg-[var(--wf-page)] border border-[var(--wf-hairline)] hover:bg-[var(--wf-well)] text-[var(--wf-ink)] inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5 text-[var(--wf-accent)]" />
              {formOpen ? 'Fechar formulário' : 'Adicionar manualmente'}
            </button>
          </div>

          {statusText && (
            <div className="text-[11.5px] text-[var(--wf-accent)] font-medium">
              {statusText}
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {formOpen && (
            <form
              onSubmit={(e) => void handleSaveForm(e)}
              className="p-4 rounded-2xl bg-[var(--wf-well)]/75 border border-[var(--wf-hairline)] space-y-3"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1 rounded-full bg-[var(--wf-page)] p-0.5 border border-[var(--wf-hairline)]">
                  <button
                    type="button"
                    onClick={() => setKind('mcp')}
                    className={`px-3 py-1 rounded-full text-[11.5px] font-medium inline-flex items-center gap-1 ${
                      kind === 'mcp'
                        ? 'bg-[var(--wf-accent)] text-[var(--wf-on-accent)]'
                        : 'text-[var(--wf-secondary)]'
                    }`}
                  >
                    <Plug className="w-3 h-3" />
                    MCP / Connector
                  </button>
                  <button
                    type="button"
                    onClick={() => setKind('skill')}
                    className={`px-3 py-1 rounded-full text-[11.5px] font-medium inline-flex items-center gap-1 ${
                      kind === 'skill'
                        ? 'bg-[var(--wf-accent)] text-[var(--wf-on-accent)]'
                        : 'text-[var(--wf-secondary)]'
                    }`}
                  >
                    <FileText className="w-3 h-3" />
                    Skill (SKILL.md)
                  </button>
                </div>

                <span className="text-[11px] text-[var(--wf-tertiary)]">
                  {editingId ? 'Editando item salvo' : 'Novo item compartilhado'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={kind === 'mcp' ? 'Nome do MCP (ex.: Notion MCP)' : 'Nome da skill (ex.: gerador de relatório diário)'}
                  className="h-8.5 px-3 rounded-xl bg-[var(--wf-page)] border border-[var(--wf-hairline)] text-[12.5px] text-[var(--wf-ink)] outline-none select-text"
                />
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Para que serve, em uma frase (opcional)"
                  className="h-8.5 px-3 rounded-xl bg-[var(--wf-page)] border border-[var(--wf-hairline)] text-[12.5px] text-[var(--wf-ink)] outline-none select-text"
                />
              </div>

              {kind === 'mcp' ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {mcpTransport === 'stdio' ? (
                    <input
                      type="text"
                      value={mcpCommand}
                      onChange={(e) => setMcpCommand(e.target.value)}
                      placeholder="Comando de instalação/inicialização (ex.: npx -y ..., opcional)"
                      className="sm:col-span-1 h-8.5 px-3 rounded-xl bg-[var(--wf-page)] border border-[var(--wf-hairline)] text-[12px] text-[var(--wf-ink)] outline-none select-text"
                    />
                  ) : (
                    <input
                      type="text"
                      value={mcpUrl}
                      onChange={(e) => setMcpUrl(e.target.value)}
                      placeholder="URL do MCP remoto (https://.../mcp)"
                      className="sm:col-span-1 h-8.5 px-3 rounded-xl bg-[var(--wf-page)] border border-[var(--wf-hairline)] text-[12px] text-[var(--wf-ink)] outline-none select-text"
                    />
                  )}
                  <select
                    value={mcpTransport}
                    onChange={(e) =>
                      setMcpTransport(
                        e.target.value as 'streamable-http' | 'sse' | 'stdio'
                      )
                    }
                    className="h-8.5 px-2.5 rounded-xl bg-[var(--wf-page)] border border-[var(--wf-hairline)] text-[12px] text-[var(--wf-ink)] outline-none"
                  >
                    <option value="streamable-http">Streamable HTTP</option>
                    <option value="sse">SSE</option>
                    <option value="stdio">Local / stdio (instalar na VM)</option>
                  </select>
                  <select
                    value={mcpAuth}
                    onChange={(e) =>
                      setMcpAuth(e.target.value as 'oauth' | 'api-key' | 'none')
                    }
                    className="h-8.5 px-2.5 rounded-xl bg-[var(--wf-page)] border border-[var(--wf-hairline)] text-[12px] text-[var(--wf-ink)] outline-none"
                  >
                    <option value="oauth">Autorização OAuth</option>
                    <option value="api-key">API Key</option>
                    <option value="none">Sem autenticação</option>
                  </select>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-[var(--wf-secondary)]">
                      Conteúdo do SKILL.md / regras da skill
                    </span>
                    <label className="wf-press cursor-pointer px-2.5 py-1 rounded-full bg-[var(--wf-page)] border border-[var(--wf-hairline)] text-[11px] text-[var(--wf-ink)] inline-flex items-center gap-1">
                      <Upload className="w-3 h-3 text-[var(--wf-accent)]" />
                      Importar arquivo .md local
                      <input
                        type="file"
                        accept=".md,.txt"
                        onChange={handleSkillFilePick}
                        className="hidden"
                      />
                    </label>
                  </div>
                  <textarea
                    rows={4}
                    value={skillContent}
                    onChange={(e) => setSkillContent(e.target.value)}
                    placeholder="Cole as regras completas do SKILL.md ou os passos do prompt…"
                    className="w-full p-2.5 rounded-xl bg-[var(--wf-page)] border border-[var(--wf-hairline)] text-[12px] text-[var(--wf-ink)] outline-none select-text resize-y"
                  />
                </div>
              )}

              <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] text-[var(--wf-secondary)]">Marcar contas onde já está instalado:</span>
                  {accounts.map((a) => {
                    const checked = installedIds.includes(a.id);
                    return (
                      <label
                        key={a.id}
                        className="inline-flex items-center gap-1 text-[11.5px] text-[var(--wf-ink)] cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setInstalledIds((prev) =>
                              e.target.checked
                                ? [...prev, a.id]
                                : prev.filter((id) => id !== a.id)
                            )
                          }
                          className="w-3.5 h-3.5 accent-[var(--wf-accent)]"
                        />
                        {a.name}
                      </label>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setFormOpen(false);
                      resetForm();
                    }}
                    className="h-7.5 px-3 rounded-full text-[11.5px] text-[var(--wf-secondary)] hover:bg-[var(--wf-page)]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="wf-press h-7.5 px-4 rounded-full text-[11.5px] font-medium bg-[var(--wf-accent)] text-[var(--wf-on-accent)] hover:bg-[var(--wf-accent-hover)]"
                  >
                    Salvar
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Filter pills */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1 rounded-full bg-[var(--wf-well)] p-0.5">
              {(
                [
                  { id: 'all', label: `Tudo (${extensions.length})` },
                  { id: 'mcp', label: `MCP (${mcpCount})` },
                  { id: 'skill', label: `Skill (${skillCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterKind(tab.id)}
                  className={`px-3 py-1 rounded-full text-[11.5px] transition-colors ${
                    filterKind === tab.id
                      ? 'bg-[var(--wf-page)] text-[var(--wf-ink)] font-medium shadow-2xs'
                      : 'text-[var(--wf-secondary)] hover:text-[var(--wf-ink)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {filtered.length > 0 && accounts.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] text-[var(--wf-secondary)]">Importar tudo de uma vez:</span>
                {accounts.map((acct) => {
                  const pendingCount = filtered.filter(
                    (e) => !e.installedAccountIds.includes(acct.id)
                  ).length;
                  return pendingCount > 0 ? (
                    <button
                      key={acct.id}
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSyncAllToAccount(acct)}
                      className="wf-press h-7 px-3 rounded-full text-[11.5px] font-medium bg-[var(--wf-accent)] text-[var(--wf-on-accent)] hover:bg-[var(--wf-accent-hover)] inline-flex items-center gap-1 disabled:opacity-40"
                    >
                      <Send className="w-3 h-3" />
                      Sincronizar ({pendingCount} itens) → {acct.name}
                    </button>
                  ) : (
                    <span
                      key={acct.id}
                      className="h-7 px-2.5 rounded-full text-[11px] text-[var(--wf-tertiary)] bg-[var(--wf-well)] inline-flex items-center gap-1"
                    >
                      <Check className="w-3 h-3 text-[var(--wf-accent)]" />
                      {acct.name} já sincronizado
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          {filtered.length === 0 ? (
            <div className="py-10 text-center space-y-2.5">
              <Sparkles className="w-8 h-8 mx-auto text-[var(--wf-tertiary)] opacity-60" />
              <p className="font-editorial text-[16px] text-[var(--wf-ink)]">
                Nenhuma skill ou MCP salvo ainda
              </p>
              <p className="text-[12px] text-[var(--wf-secondary)] max-w-md mx-auto leading-relaxed">
                Escolha a conta principal acima, clique em “① Pedir a esse Muse o inventário do que está instalado”, aguarde a lista e clique em “② Ler resposta e importar” — ou use “Adicionar manualmente” no canto superior direito para importar um `SKILL.md` local / MCP remoto.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filtered.map((ext) => (
                <div
                  key={ext.id}
                  className="p-3.5 rounded-2xl bg-[var(--wf-well)]/65 border border-[var(--wf-hairline)] space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide ${
                            ext.kind === 'mcp'
                              ? 'bg-[var(--wf-accent-soft)] text-[var(--wf-accent)]'
                              : 'bg-[var(--wf-chip)] text-[var(--wf-ink)]'
                          }`}
                        >
                          {ext.kind === 'mcp' ? 'MCP' : 'Skill'}
                        </span>
                        <span className="font-editorial text-[15px] text-[var(--wf-ink)] truncate">
                          {ext.name}
                        </span>
                      </div>
                      {ext.description && (
                        <p className="text-[12px] text-[var(--wf-secondary)] leading-snug">
                          {ext.description}
                        </p>
                      )}
                      {ext.kind === 'mcp' && ext.mcpUrl && (
                        <p className="text-[11px] font-mono text-[var(--wf-tertiary)] truncate">
                          {ext.mcpUrl}
                        </p>
                      )}
                      {ext.kind === 'mcp' && !ext.mcpUrl && (
                        <p className="text-[11px] font-mono text-[var(--wf-tertiary)] truncate">
                          {ext.mcpCommand
                            ? `stdio · ${ext.mcpCommand}`
                            : 'MCP local / instalado na VM (sincroniza pelo nome e descrição)'}
                        </p>
                      )}
                      {ext.kind === 'skill' && ext.skillContent && (
                        <p className="text-[11px] text-[var(--wf-tertiary)] line-clamp-2">
                          {ext.skillContent}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditForm(ext)}
                        title="Editar"
                        className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--wf-secondary)] hover:text-[var(--wf-ink)] hover:bg-[var(--wf-page)]"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void window.museDesk.deleteExtension(ext.id)}
                        title="Excluir registro"
                        className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--wf-secondary)] hover:text-[var(--wf-flag)] hover:bg-[var(--wf-page)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Per-account sync pills */}
                  <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-[var(--wf-hairline)]/70">
                    {accounts.map((acct) => {
                      const hasInstalled = ext.installedAccountIds.includes(acct.id);
                      return hasInstalled ? (
                        <button
                          key={acct.id}
                          type="button"
                          onClick={() => {
                            onClose();
                            onSelectAccount(acct.id);
                          }}
                          title={`“${acct.name}” já configurado — clique para ir a essa conta`}
                          className="h-6.5 px-2.5 rounded-full text-[11px] font-medium bg-[var(--wf-accent-soft)] text-[var(--wf-accent)] inline-flex items-center gap-1"
                        >
                          <Check className="w-3 h-3" />
                          {acct.name}
                        </button>
                      ) : (
                        <button
                          key={acct.id}
                          type="button"
                          disabled={busy}
                          onClick={() => void handleSyncToAccount(ext, acct)}
                          title={`Sincronizar com “${acct.name}” em um clique`}
                          className="wf-press h-6.5 px-2.5 rounded-full text-[11px] font-medium bg-[var(--wf-page)] border border-[var(--wf-hairline)] hover:border-[var(--wf-accent)] text-[var(--wf-ink)] inline-flex items-center gap-1 disabled:opacity-40"
                        >
                          <Send className="w-2.5 h-2.5 text-[var(--wf-accent)]" />
                          Sincronizar com {acct.name}
                        </button>
                      );
                    })}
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
