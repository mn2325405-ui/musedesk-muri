import {
  BrowserWindow,
  Menu,
  clipboard,
  dialog,
  shell,
} from 'electron';
import type { ConfigStore } from './store';
import type { ViewManager } from './viewManager';

export function showAccountContextMenu(
  mainWindow: BrowserWindow,
  store: ConfigStore,
  viewManager: ViewManager,
  accountId: string
): void {
  const account = store.getAccount(accountId);
  if (!account) return;
  const runtime = viewManager.getSnapshot().runtime[accountId];
  const split = store.getSplit();
  const isSleeping = !runtime || runtime.status === 'sleeping';
  const isSecondary = split.enabled && split.secondaryId === accountId;
  const focusedId =
    split.enabled
      ? split.focusedPane === 'secondary' && split.secondaryId
        ? split.secondaryId
        : split.primaryId
      : store.getAll().activeAccountId;

  const setCooldown = (minutes: number | null, label?: string) => {
    void viewManager.setAccountCooldown(accountId, minutes, label);
  };

  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: isSecondary ? 'Fechar divisão à direita' : 'Abrir em divisão à direita',
      enabled: store.getAccounts().length > 1,
      click: () => {
        if (isSecondary) {
          void viewManager.setSplitEnabled(false);
        } else {
          void viewManager.setSplitEnabled(true, accountId);
        }
      },
    },
    {
      label: 'Abrir em janela separada (2ª tela)',
      click: () => void viewManager.popOutAccount(accountId),
    },
    ...(focusedId && focusedId !== accountId
      ? [
          {
            label: 'Continuar a conversa atual aqui…',
            click: () => {
              mainWindow.webContents.send('context:action', {
                action: 'handoff',
                accountId,
              });
            },
          } as Electron.MenuItemConstructorOptions,
        ]
      : []),
    {
      label: 'Nova sub-aba (Ctrl+T)',
      click: () => void viewManager.createTab(accountId),
    },
    { type: 'separator' },
    {
      label: 'Recarregar página',
      click: () => viewManager.reload(accountId, false),
    },
    {
      label: 'Recarregar forçado (ignorar cache)',
      click: () => viewManager.reload(accountId, true),
    },
    {
      label: account.muted ? 'Reativar som' : 'Silenciar esta conta',
      click: () => viewManager.toggleMute(accountId),
    },
    {
      label: account.pinned ? 'Desfixar (permitir hibernar)' : 'Fixar para não hibernar',
      click: () => void viewManager.updateAccount(accountId, { pinned: !account.pinned }),
    },
    {
      label: 'Contagem de espera da cota',
      submenu: [
        { label: 'Lembrar em 30 minutos', click: () => setCooldown(30, 'Espera de 30 min') },
        { label: 'Lembrar em 1 hora', click: () => setCooldown(60, 'Espera de 1 h') },
        { label: 'Lembrar em 3 horas', click: () => setCooldown(180, 'Espera de 3 h') },
        { label: 'Lembrar em 5 horas', click: () => setCooldown(300, 'Espera de 5 h') },
        { type: 'separator' },
        {
          label: 'Limpar contagem',
          enabled: Boolean(account.cooldownUntil),
          click: () => setCooldown(null),
        },
      ],
    },
    {
      label: isSleeping ? 'Acordar conta' : 'Hibernar e liberar memória',
      click: () => {
        if (isSleeping) {
          void viewManager.activateAccount(accountId);
        } else {
          viewManager.hibernateAccount(accountId);
        }
      },
    },
    { type: 'separator' },
    {
      label: 'Sincronizar avatar e nome da página atual',
      enabled: !isSleeping,
      click: () => void viewManager.syncAccountProfile(accountId, true),
    },
    {
      label: 'Editar configurações da conta…',
      click: () => {
        mainWindow.webContents.send('context:action', {
          action: 'edit',
          accountId,
        });
      },
    },
    {
      label: 'Copiar nota / info da conta',
      enabled: Boolean(account.note),
      click: () => {
        if (account.note) clipboard.writeText(account.note);
      },
    },
    {
      label: 'Abrir ferramentas de desenvolvedor',
      enabled: !isSleeping,
      click: () => viewManager.openDevTools(accountId),
    },
    { type: 'separator' },
    {
      label: 'Limpar cache de login desta conta…',
      click: async () => {
        const res = await dialog.showMessageBox(mainWindow, {
          type: 'warning',
          buttons: ['Cancelar', 'Limpar mesmo'],
          defaultId: 0,
          cancelId: 0,
          title: 'Limpar cache de login',
          message: `Limpar os cookies e o cache local de “${account.name}”?`,
          detail: 'Depois será preciso entrar de novo nesta conta Muse. As outras não são afetadas.',
        });
        if (res.response === 1) {
          await viewManager.clearAccountSession(accountId);
        }
      },
    },
    {
      label: 'Excluir conta…',
      click: async () => {
        const res = await dialog.showMessageBox(mainWindow, {
          type: 'warning',
          buttons: ['Cancelar', 'Excluir'],
          defaultId: 0,
          cancelId: 0,
          title: 'Excluir conta',
          message: `Excluir “${account.name}” mesmo?`,
          detail: 'Isso remove a conta da lista e fecha a página dela.',
        });
        if (res.response === 1) {
          viewManager.deleteAccount(accountId);
        }
      },
    },
  ];

  const menu = Menu.buildFromTemplate(template);
  menu.popup({ window: mainWindow });
}

export function showWebContextMenu(
  ownerWindow: BrowserWindow,
  viewManager: ViewManager,
  accountId: string,
  wc: Electron.WebContents,
  params: Electron.ContextMenuParams,
  allowSplitAndSubtab: boolean
): void {
  const items: Electron.MenuItemConstructorOptions[] = [];

  if (params.isEditable) {
    items.push(
      { label: 'Desfazer', role: 'undo', enabled: params.editFlags.canUndo },
      { label: 'Refazer', role: 'redo', enabled: params.editFlags.canRedo },
      { type: 'separator' },
      { label: 'Recortar', role: 'cut', enabled: params.editFlags.canCut },
      { label: 'Copiar', role: 'copy', enabled: params.editFlags.canCopy },
      { label: 'Colar', role: 'paste', enabled: params.editFlags.canPaste },
      { label: 'Selecionar tudo', role: 'selectAll' }
    );
  } else if (params.selectionText) {
    items.push(
      { label: 'Copiar texto selecionado', role: 'copy' },
      { type: 'separator' }
    );
  }

  if (params.linkURL) {
    if (allowSplitAndSubtab) {
      items.push({
        label: 'Abrir link em nova aba desta conta',
        click: () => void viewManager.createTab(accountId, params.linkURL),
      });
    }
    items.push(
      {
        label: 'Abrir link no navegador padrão',
        click: () => void shell.openExternal(params.linkURL),
      },
      {
        label: 'Copiar endereço do link',
        click: () => clipboard.writeText(params.linkURL),
      },
      { type: 'separator' }
    );
  }

  if (params.mediaType === 'image' && params.srcURL) {
    items.push(
      {
        label: 'Copiar imagem',
        click: () => wc.copyImageAt(params.x, params.y),
      },
      {
        label: 'Salvar imagem como…',
        click: () => wc.downloadURL(params.srcURL),
      },
      {
        label: 'Copiar endereço da imagem',
        click: () => clipboard.writeText(params.srcURL),
      },
      { type: 'separator' }
    );
  }

  items.push(
    {
      label: 'Voltar',
      enabled: wc.navigationHistory.canGoBack(),
      click: () => wc.navigationHistory.goBack(),
    },
    {
      label: 'Avançar',
      enabled: wc.navigationHistory.canGoForward(),
      click: () => wc.navigationHistory.goForward(),
    },
    {
      label: 'Recarregar página',
      click: () => wc.reload(),
    },
    { type: 'separator' },
    {
      label: 'Inspecionar elemento',
      click: () => wc.inspectElement(params.x, params.y),
    }
  );

  const menu = Menu.buildFromTemplate(items);
  menu.popup({ window: ownerWindow });
}

export function buildTrayMenu(
  mainWindow: BrowserWindow,
  store: ConfigStore,
  viewManager: ViewManager,
  onLockApp: () => void,
  onQuit: () => void
): Menu {
  const accounts = store.getAccounts();
  const activeId = store.getAll().activeAccountId;
  const hasPin = Boolean(store.getSettings().pinHash);

  const accountItems: Electron.MenuItemConstructorOptions[] = accounts.map((acct) => ({
    label: acct.name,
    type: 'radio',
    checked: acct.id === activeId,
    click: () => {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
      void viewManager.activateAccount(acct.id);
    },
  }));

  return Menu.buildFromTemplate([
    {
      label: 'Mostrar janela principal do MuseDesk',
      click: () => {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
      },
    },
    { type: 'separator' },
    ...(accountItems.length > 0
      ? accountItems
      : [{ label: 'Nenhuma conta ainda', enabled: false }]),
    { type: 'separator' },
    {
      label: 'Hibernar todas as contas em segundo plano',
      click: () => viewManager.hibernateInactive(),
    },
    ...(hasPin
      ? [
          {
            label: 'Bloquear o app agora',
            click: onLockApp,
          },
        ]
      : []),
    {
      label: 'Verificar atualizações…',
      click: () => {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
        mainWindow.webContents.send('context:action', { action: 'check-updates' });
      },
    },
    {
      label: 'Sair do MuseDesk',
      click: onQuit,
    },
  ]);
}
