# Novidades do MuseDesk da MURIEL

## v1.6.6

Atualização da base do autor (v1.6.5 + v1.6.6), revisada e adaptada
mantendo a interface toda em português, o tema preto/vermelho, só
`muse.ai` e todos os recursos da MURIEL. As contas continuam
logadas — atualizar não pede login de novo.

- **Pergunta rápida global (Quick Ask)** com **Alt+Shift+Q**: de
  qualquer lugar do Windows, abre uma janelinha flutuante pra perguntar
  pra uma ou várias contas sem abrir o app inteiro. Dá pra só preencher
  a caixa ou enviar direto, e inserir um cartão de contexto.
- **Captura de tela com Alt+Shift+S**: você seleciona uma região da
  tela com o mouse e a imagem cola direto na caixa de mensagem do Muse.
  Os dois atalhos dá pra trocar em Configurações.
- **Grupos na barra lateral**: cada conta pode ter um grupo (ex.:
  Trabalho, Criação, Pessoal — no modal da conta), com filtro por grupo
  na barra lateral e botão pra hibernar as contas em segundo plano do
  grupo.
- **Cartões de contexto**: guarde seu perfil, o contexto de um projeto
  ou seu estilo de resposta em cartões e injete em qualquer conta com
  um clique (só preencher ou enviar direto). Tem modelos prontos pra
  começar.
- **Sincronização WebDAV criptografada (opcional, desligada por
  padrão)**: se você configurar um servidor WebDAV seu (ex.: Nextcloud),
  as contas, grupos, Skills/MCP e cartões de contexto sincronizam com
  criptografia AES-256 feita no seu computador. Não sobe cookies de
  login nem o PIN — mas a URL de proxy das contas vai dentro do pacote
  criptografado. Sem configurar nada, nada sai do seu computador.
- **Mais desempenho e fluidez**: menos travadinhas com várias contas,
  salvamento de configuração mais leve, divisor da tela dividida mais
  suave e janelas que abrem mais rápido.
- **Detalhes do dia a dia**: ao trocar de conta ou fechar uma janela, o
  foco volta pra página do Muse (dá pra digitar direto); **Esc** fecha
  as janelas do app; e a janela não abre mais fora da tela se você
  desplugar um monitor.
- Os atalhos de URL do modal de conta continuam só com o
  `https://muse.ai` oficial (dá pra digitar outra URL na mão, como
  antes), e "Perguntar pras duas", "Perguntar pra várias contas" e
  "Continuar em outra conta" seguem iguais.

## v1.6.0

Primeira versão instalável com auto-atualização: instala uma vez e as
próximas versões chegam sozinhas, baixadas em segundo plano deste
repositório e instaladas ao fechar o app — sem trocar arquivo na mão e
sem relogar as contas.

- **Perguntar pra várias contas** (Ctrl+Shift+B): a mesma pergunta vai
  pras contas marcadas, com status por conta e comparação lado a lado.
- **Aviso quando a resposta termina**: selo "Respondendo…" na conta em
  segundo plano e notificação do Windows ao concluir.
- **Continuar em outra conta** com atalho (Ctrl+Shift+H) e opção no
  clique direito da conta.
- Interface toda em português, tema preto/vermelho, só muse.ai e os
  recursos da MURIEL ("Perguntar pras duas" e "Continuar em outra
  conta") preservados.
- Contas logadas e configurações ficam numa pasta fixa do Windows
  (`%APPDATA%\musedesk-muriel`): atualizar ou trocar do portátil pro
  instalador não pede login de novo.
