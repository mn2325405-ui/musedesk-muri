import type { SharedExtension, SharedExtensionDraft } from '../src/types';

export const AUDIT_EXTENSIONS_PROMPT = [
  'Liste todas as ferramentas personalizadas, Skills (documentos de habilidade) e serviços personalizados de Connector / MCP já instalados ou configurados no ambiente da sua conta atual (não inclua as capacidades padrão oficiais e nunca mostre API Keys, Tokens, Cookies, senhas ou outras credenciais sensíveis).',
  'Responda estritamente com um único bloco de código ```json contendo um array JSON (sem explicações extras), cada item neste formato:',
  '```json',
  '[',
  '  {',
  '    "kind": "skill",',
  '    "name": "nome da skill",',
  '    "description": "descrição do uso em uma frase",',
  '    "skillContent": "SKILL.md completo ou os passos principais das instruções (se não houver texto detalhado, um resumo do fluxo)"',
  '  },',
  '  {',
  '    "kind": "mcp",',
  '    "name": "nome do MCP ou Connector",',
  '    "description": "descrição do uso em uma frase",',
  '    "mcpUrl": "serviço remoto: https://... ; ferramenta instalada na VM local: deixe vazio",',
  '    "mcpTransport": "streamable-http | sse | stdio",',
  '    "mcpCommand": "se for stdio/ferramenta local, comando de instalação ou início (ex.: npx / caminho do binário); remoto: deixe vazio",',
  '    "mcpAuth": "oauth"',
  '  }',
  ']',
  '```',
  'Se não houver nenhuma Skill ou MCP personalizado instalado, responda com um array vazio `[]`.',
].join('\n');

interface RawAuditItem {
  kind?: unknown;
  name?: unknown;
  description?: unknown;
  mcpUrl?: unknown;
  mcpTransport?: unknown;
  mcpAuth?: unknown;
  mcpCommand?: unknown;
  skillContent?: unknown;
}

export function parseAuditReply(
  replyText: string,
  accountId: string
): SharedExtensionDraft[] {
  const trimmed = replyText.trim();
  if (!trimmed) return [];

  let jsonCandidate = '';
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    jsonCandidate = fenced[1].trim();
  } else {
    const start = trimmed.indexOf('[');
    const end = trimmed.lastIndexOf(']');
    if (start !== -1 && end > start) {
      jsonCandidate = trimmed.slice(start, end + 1);
    }
  }

  if (!jsonCandidate) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonCandidate);
  } catch {
    return [];
  }

  if (!Array.isArray(parsed)) return [];

  const results: SharedExtensionDraft[] = [];
  for (const raw of parsed) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as RawAuditItem;
    const kind = item.kind === 'mcp' || item.kind === 'skill' ? item.kind : null;
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    if (!kind || !name) continue;

    const description =
      typeof item.description === 'string' ? item.description.trim() : '';
    const mcpUrl =
      kind === 'mcp' && typeof item.mcpUrl === 'string' && item.mcpUrl.trim()
        ? item.mcpUrl.trim()
        : undefined;
    const mcpTransport =
      kind === 'mcp' &&
      (item.mcpTransport === 'streamable-http' ||
        item.mcpTransport === 'sse' ||
        item.mcpTransport === 'stdio')
        ? item.mcpTransport
        : kind === 'mcp'
          ? mcpUrl
            ? 'streamable-http'
            : 'stdio'
          : undefined;
    const mcpAuth =
      kind === 'mcp' &&
      (item.mcpAuth === 'oauth' || item.mcpAuth === 'api-key' || item.mcpAuth === 'none')
        ? item.mcpAuth
        : kind === 'mcp'
          ? mcpUrl
            ? 'oauth'
            : 'none'
          : undefined;
    const mcpCommand =
      kind === 'mcp' && typeof item.mcpCommand === 'string' && item.mcpCommand.trim()
        ? item.mcpCommand.trim()
        : undefined;
    const skillContent =
      kind === 'skill' && typeof item.skillContent === 'string'
        ? item.skillContent.trim()
        : undefined;

    results.push({
      kind,
      name,
      description,
      mcpUrl,
      mcpTransport,
      mcpAuth,
      mcpCommand,
      skillContent,
      installedAccountIds: [accountId],
      sourceAccountId: accountId,
    });
  }
  return results;
}

export function buildSyncPrompt(ext: SharedExtension): string {
  if (ext.kind === 'mcp') {
    if (ext.mcpUrl?.trim()) {
      const transportLabel =
        ext.mcpTransport === 'sse' ? 'SSE remoto' : 'HTTP streamável remoto';
      const authLabel =
        ext.mcpAuth === 'api-key'
          ? 'API Key / Bearer Token'
          : ext.mcpAuth === 'none'
            ? 'Nenhuma'
            : 'OAuth';
      return [
        'Crie um Custom Connector para um novo servidor MCP remoto e conecte-se a ele:',
        `Nome: ${ext.name}`,
        `Transporte: ${transportLabel}`,
        `URL: ${ext.mcpUrl}`,
        `Autenticação: ${authLabel}`,
        ext.description ? `Finalidade: ${ext.description}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    }

    return [
      `Instale e configure no seu ambiente em nuvem atual a ferramenta MCP local / stdio com o mesmo nome: “${ext.name}”`,
      ext.description ? `Função e versão: ${ext.description}` : '',
      ext.mcpCommand ? `Referência de instalação/início: ${ext.mcpCommand}` : '',
      'Busque ou instale essa ferramenta automaticamente no ambiente atual, conclua o registro do MCP e me avise o status quando terminar.',
    ]
      .filter(Boolean)
      .join('\n');
  }

  return [
    `Instale e salve no seu ambiente atual esta skill personalizada (Skill): “${ext.name}”`,
    ext.description ? `Uso: ${ext.description}` : '',
    'Salve as regras completas do SKILL.md abaixo como uma Skill persistente e passe a acioná-la nas próximas conversas conforme esta norma:',
    '```markdown',
    ext.skillContent?.trim() || `# ${ext.name}\n\n${ext.description}`,
    '```',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildBatchSyncPrompt(extensions: SharedExtension[]): string {
  const remoteMcps = extensions.filter(
    (e) => e.kind === 'mcp' && Boolean(e.mcpUrl?.trim())
  );
  const localMcps = extensions.filter(
    (e) => e.kind === 'mcp' && !e.mcpUrl?.trim()
  );
  const skills = extensions.filter((e) => e.kind === 'skill');

  const sections: string[] = [
    `Instale e configure em lote, no ambiente da sua conta atual, as ${
      remoteMcps.length + localMcps.length + skills.length
    } capacidades de extensão abaixo (se precisar de autorização OAuth ou confirmação de instalação, me avise):`,
  ];

  if (remoteMcps.length > 0) {
    sections.push(
      '',
      `### 1. MCP remotos / Custom Connectors (${remoteMcps.length} no total)`
    );
    remoteMcps.forEach((ext, i) => {
      const transportLabel =
        ext.mcpTransport === 'sse' ? 'SSE remoto' : 'HTTP streamável remoto';
      const authLabel =
        ext.mcpAuth === 'api-key'
          ? 'API Key / Bearer Token'
          : ext.mcpAuth === 'none'
            ? 'Nenhuma'
            : 'OAuth';
      sections.push(
        `${i + 1}. Nome: ${ext.name}`,
        `   Transporte: ${transportLabel}`,
        `   URL: ${ext.mcpUrl}`,
        `   Autenticação: ${authLabel}`,
        ...(ext.description ? [`   Finalidade: ${ext.description}`] : [])
      );
    });
  }

  if (localMcps.length > 0) {
    sections.push(
      '',
      `### Ferramentas MCP locais / da VM (${localMcps.length} no total; instale e configure no ambiente atual)`
    );
    localMcps.forEach((ext, i) => {
      sections.push(
        `${i + 1}. Nome: ${ext.name}`,
        ...(ext.description ? [`   Descrição: ${ext.description}`] : []),
        ...(ext.mcpCommand ? [`   Instalação/início: ${ext.mcpCommand}`] : [])
      );
    });
  }

  if (skills.length > 0) {
    sections.push(
      '',
      `### Skills personalizadas (${skills.length} no total; salve como Skill persistente)`
    );
    skills.forEach((ext, i) => {
      sections.push(
        `${i + 1}. Nome da Skill: ${ext.name}`,
        ...(ext.description ? [`   Uso: ${ext.description}`] : []),
        '```markdown',
        ext.skillContent?.trim() || `# ${ext.name}\n\n${ext.description}`,
        '```'
      );
    });
  }

  return sections.join('\n');
}
