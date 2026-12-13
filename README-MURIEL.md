# MuseDesk da MURIEL

Versão limpa e traduzida do MuseDesk (gerenciador desktop de várias contas do
Muse AI), feita pra MURIEL a partir do projeto open-source MIT do Uki1206
(base v1.6.6). O crédito do autor original está no arquivo `LICENSE`, como a
licença MIT pede.

## O que foi mudado

- **Interface toda em português (pt-BR)** — menus, botões, avisos, configurações
  e os textos que o app manda pro Muse.
- **Sem vínculo com o autor original:**
  - Atualização vem **só do GitHub da MURIEL**
    (`mn2325405-ui/musedesk-muri`), nunca do repositório do autor. O
    fluxo é: o autor lança versão nova → o Muhzinho analisa, traz pra
    esta versão preservando todas as melhorias, testa e sobe o código
    pro repositório dela → o GitHub Actions compila e publica a
    release → o app instalado percebe, baixa em segundo plano e
    instala ao fechar (ou na hora, pelo botão "Reiniciar e instalar
    agora" em Configurações). Sem trocar arquivo na mão e sem relogar.
    Dá pra desligar a verificação ao abrir em Configurações →
    "Verificar e baixar atualizações ao abrir". A versão portátil não
    se auto-instala; quem se atualiza sozinha é a instalada (NSIS).
  - Presets `museai.cc` e `musedam.cc` removidos — só ficou o oficial
    `https://muse.ai`.
  - Nome do app: **MuseDesk da MURIEL**, appId `com.muriel.musedesk`.
- **Tema preto com vermelho** (escolhido pela MURIEL): fundo preto, vermelho
  de destaque nos botões e na conta selecionada; abre assim por padrão
  (dá pra trocar em Configurações).
- Continua igual: várias contas isoladas, troca rápida (Ctrl+1~9), tela
  dividida com duas contas, sincronização de Skill/MCP entre contas.
- **Atualizar sem relogar** (pedido da MURIEL em 2026-12-12): contas
  logadas e configurações ficam fora do .exe, numa pasta fixa do Windows
  (`%APPDATA%\musedesk-muriel`), fixada no código — trocar de versão ou
  de portátil pra instalador não muda o lugar dos dados. Se os dados
  estiverem numa pasta antiga com outro nome, a versão nova copia tudo
  pra pasta fixa na primeira abertura (e, se a cópia falhar, usa a pasta
  antiga mesmo). Fechar o app antigo antes de abrir o novo continua
  valendo. As atualizações são tratadas no chat dedicado
  "Atualizações do MuseDesk": o Muhzinho verifica todo dia de manhã se
  saiu versão nova do autor e, saindo, atualiza sozinho — revisa o que
  mudou, traz pra esta versão preservando todas as melhorias acima,
  testa e publica no GitHub dela, sem pedir aprovação a cada versão
  (autorizado pela MURIEL em 2026-12-12) — e o app instalado se
  atualiza sozinho a partir de lá. O app nunca baixa nada do autor.
- **Perguntar pras duas** (na barra do teatro, com a tela dividida aberta):
  envia a pergunta digitada, limpa e sem prefixo de teatro/debate, ao mesmo
  tempo pras contas da esquerda e da direita, e mostra se enviou ou falhou
  em cada uma. Cada conta responde e gasta a própria cota — juntar contas
  soma as cotas, não divide.
- **Continuar em outra conta** (botão na barra lateral ou Ctrl+K): pra quando
  a cota da conta atual acabar. Extrai as últimas respostas do Muse
  carregadas na tela da conta ativa (3, 5 ou 8; total truncado em ~6000
  caracteres), monta um texto de transferência em pt-BR com uma nota opcional
  do que você estava fazendo, e você **vê e edita esse texto antes de enviar**
  — só vai o que estiver nele. Ao enviar, o app ativa a conta destino
  (preferindo uma sem cooldown), tenta abrir um chat paralelo novo nela,
  injeta o texto e mostra o status de cada etapa; se alguma etapa falhar,
  nada é enviado pela metade e o texto editado fica no modal pra tentar de
  novo. Opcional: marcar a conta de origem em cooldown (30 min a 24h) depois
  do envio. Limites honestos: só vão as últimas respostas extraídas da tela —
  **não** vai a conversa inteira nem a memória da outra conta; se as respostas
  não estiverem carregadas na tela, a extração volta vazia e dá pra escrever
  o contexto na mão. Não há detecção automática de cota: é você quem aciona.

- **Atualização base v1.5.4 do autor** (revisada e adaptada em 2026-12-12,
  mantendo pt-BR, tema preto/vermelho e só `muse.ai`):
  - Desempenho com várias contas: sincronização de perfil sem varrer a página
    inteira e com polling mais espaçado (45s), páginas ocultas desaceleradas,
    coleta de memória menos frequente e **limite de contas ativas ao mesmo
    tempo** (Configurações; padrão até 3 — acima disso, as contas em segundo
    plano menos usadas e não fixadas hibernam sozinhas; dá pra pôr 2, 4 ou
    sem limite). Opções novas de hibernação por ociosidade: 5 e 10 minutos.
  - **Identificação do navegador (User-Agent) por conta** no modal da conta:
    "Compatível inteligente" (padrão; usa identificação de Firefox só nas
    telas de login do Google pra não cair no bloqueio de navegador embutido,
    Chrome no resto), "Chrome padrão", "Firefox (evita bloqueio)" ou
    personalizado. Serve pra contas de URL personalizada (Gemini/AI Studio
    etc.) conseguirem logar com Google; trocar a opção recarrega a conta.
  - Nome/avatar sincronizam melhor: reconhece a cápsula de avatar+nome do
    topo do muse.ai e, em sites que não são Muse, usa título/favicon do site.
  - A v1.5.5 do autor (só interface em chinês/inglês) não foi trazida —
    a tua já é em português.

- **Atualização base v1.6.0 do autor** (revisada e adaptada em 2026-12-12,
  no mesmo dia do lançamento, mantendo pt-BR, tema preto/vermelho, só
  `muse.ai`, "Perguntar pras duas", "Continuar em
  outra conta" e a pasta de dados fixa sem relogar):
  - **Perguntar pra várias contas** (botão na barra lateral, na barra da
    tela dividida, Ctrl+Shift+B ou Ctrl+K): a mesma pergunta vai, uma de
    cada vez, pras contas marcadas, com status de envio por conta, opção
    de comparar as duas primeiras lado a lado e de abrir chat paralelo
    novo antes de enviar. Cada conta gasta a própria cota — somar contas
    soma as cotas. O "Perguntar pras duas" do teatro continua igual.
  - **Monitoramento de resposta em segundo plano**: conta gerando
    resposta ganha selo laranja "Respondendo…" na barra lateral e ponto
    pulsante na tela dividida; não hiberna nem desacelera enquanto
    responde; quando termina e a conta não está visível (ou a janela
    está sem foco), acende o ponto de não lida e mostra notificação do
    Windows clicável com o começo da resposta (dá pra desligar em
    Configurações → "Avisar no Windows quando uma conta terminar de
    responder"; o silenciar geral continua valendo por cima).
  - **Continuar em outra conta ganhou atalho e menu**: Ctrl+Shift+H abre
    o modal dela, e o clique direito numa conta tem "Continuar a
    conversa atual aqui…" já com aquela conta como destino. Por baixo,
    entrou também o motor novo do autor (extração da conversa com as
    mensagens dela e do Muse, envio que funciona em conta em segundo
    plano), que melhora o envio dos recursos dela.
  - A v1.5.5 do autor (interface em chinês/inglês) continua fora: a
    interface segue toda em pt-BR, sem seletor de idioma. Revisão de
    segurança do diff 1.5.4→1.6.0: nenhum servidor/endpoint novo, sem
    telemetria, sem mudança em login/cookies — só leitura da tela das
    próprias contas e injeção de texto nas caixas de mensagem delas.
    Limite honesto: os recursos novos foram testados por typecheck/build,
    não no muse.ai real com as contas dela.

- **Atualização base v1.6.6 do autor** (revisada e adaptada em 2026-12-13,
  trazendo a v1.6.5 e a v1.6.6 juntas, mantendo pt-BR, tema
  preto/vermelho, só `muse.ai`, os recursos dela e a pasta de dados
  fixa sem relogar):
  - **Pergunta rápida global (Quick Ask, Alt+Shift+Q)**: janelinha
    flutuante de qualquer lugar do Windows pra perguntar pra uma ou
    várias contas, só preencher ou enviar direto, com inserção de
    cartão de contexto e captura anexada.
  - **Captura de região da tela (Alt+Shift+S)**: selecionar com o mouse
    e a imagem cola direto na caixa de mensagem do Muse. Os dois
    atalhos são editáveis em Configurações (conflito de atalho
    duplicado é avisado e nada é aplicado pela metade).
  - **Grupos na barra lateral** (campo no modal da conta, com atalhos
    Trabalho/Criação/Pessoal): filtro por grupo e hibernação das contas
    em segundo plano do grupo.
  - **Cartões de contexto** (botão na barra de título, Ctrl+K ou
    comando): perfil/projeto/estilo reutilizáveis, com modelos prontos,
    injetáveis em qualquer conta (preencher ou enviar).
  - **Sincronização WebDAV criptografada, opcional e desligada por
    padrão** (Configurações): AES-256-GCM local (scrypt) de contas,
    grupos, Skills/MCP, cartões e preferências portáteis pra um
    servidor WebDAV da própria MURIEL (placeholder neutro, sem serviço
    chinês); senha do WebDAV e senha de criptografia ficam no cofre do
    sistema (safeStorage); **não** sobe cookies de login nem PIN, mas a
    URL de proxy das contas vai dentro do pacote criptografado.
  - **Desempenho/fluidez da v1.6.6**: ResizeObserver sem recriação,
    gravação de configuração com debounce e escrita atômica, divisor
    da tela dividida via requestAnimationFrame, snapshot IPC agrupado,
    bandeja sem reconstrução à toa, polling de memória pausado com a
    janela oculta, modais com React.lazy e fundo desfocado mais rápido.
  - **Polimento**: tema do Quick Ask corrigido, foco volta pra página
    ao trocar de conta/fechar janela, Esc fecha os modais, janela
    recolhida pra dentro da tela em vários monitores e fundo da página
    combinando com o tema (sem flash branco).
  - O combobox de URL do autor entrou **só com o preset
    `https://muse.ai`** (os outros 22 sites dele, incluindo
    museai.cc/musedam.cc, ficaram fora); URL personalizada continua
    digitável na mão. Sem seletor de idioma: tudo em pt-BR, sem os
    módulos i18n do autor.
  - Revisão de segurança do diff 1.6.0→1.6.6: sem telemetria, sem
    endpoint fixo novo (WebDAV é o servidor que ela configurar, com
    criptografia de ponta a ponta e segredos no safeStorage; cookies e
    PIN fora do pacote), contextIsolation mantido. Limite honesto:
    testado por typecheck/build, não no muse.ai real com as contas
    dela.

## Como a auto-atualização funciona

Este código vive no repositório público da MURIEL,
`mn2325405-ui/musedesk-muri`. Todo push na `main` dispara o workflow
`.github/workflows/release.yml` no GitHub Actions (Windows): ele confere
se já existe release da versão do `package.json`; se não existir,
instala as dependências com `npm ci` (o `package-lock.json` vai no
repositório pra build ser reprodutível), gera os ícones PNG pelo
`scripts/generate-icon.mjs`, roda typecheck e build, e publica a
release `v<versão>` com o instalador NSIS, o `latest.yml` e o blockmap
(notas vindas da seção da versão no `CHANGELOG.md`). O app instalado
consulta essas releases com o electron-updater, baixa a versão nova em
segundo plano e instala ao fechar.

**Troca única do portátil pro instalador:** baixar o
`MuseDesk-MURIEL-Setup-<versão>.exe` da release mais recente e instalar
uma vez (SmartScreen: **Mais informações → Executar mesmo assim**).
As contas continuam logadas, porque os dados ficam na pasta fixa
`%APPDATA%\musedesk-muriel`, fora do programa. Depois disso, nenhuma
troca manual: as próximas versões chegam sozinhas. Desinstalar não
apaga as contas (`deleteAppDataOnUninstall: false`).

## Como gerar o .exe na mão

Precisa do Node.js instalado. Na pasta do projeto:

```
npm ci
node scripts/generate-icon.mjs
npm run dist
```

Os arquivos saem na pasta `release/`:
`MuseDesk-MURIEL-Setup-<versão>.exe` (instalador, o que se
auto-atualiza) e `MuseDesk-MURIEL-Portable-<versão>.exe` (portátil, é
só clicar duas vezes, mas não se auto-instala).

## Aviso da barra azul (SmartScreen)

O .exe **não tem assinatura digital** (assinatura é paga), então o Windows
mostra a barra azul do SmartScreen na primeira vez. Não quer dizer que é
vírus — é só o Windows dizendo que não conhece quem fez. Pra abrir:
**Mais informações → Executar mesmo assim**.

## Segurança

- Loga só no `muse.ai` oficial, dentro do app. Cada conta fica isolada das
  outras (cookies e cache separados).
- O app não manda teus dados pra nenhum servidor além do próprio Muse
  (e um teste de IP opcional nas configurações de proxy, e a consulta
  de versão nova nas releases do teu próprio GitHub,
  `mn2325405-ui/musedesk-muri`). A única exceção é a sincronização
  WebDAV, que só funciona se você mesma configurar um servidor teu —
  e mesmo assim vai tudo criptografado no teu computador, sem cookies
  de login nem PIN. Contas e dados nunca vão pro
  repositório — lá só fica o código do programa, que é aberto (MIT).
- Mesmo assim: é um app de terceiro, sem auditoria. Usa com as contas que
  você aceita logar nele.
