import { BrowserWindow, app, dialog } from 'electron';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const SKIPPED_PARTITION_DIRS = new Set([
  'Cache',
  'Code Cache',
  'GPUCache',
  'DawnCache',
  'GrShaderCache',
  'ShaderCache',
  'blob_storage',
]);

export function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPin(pin: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(pin, salt, 32);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function copyFilteredDir(src: string, dest: string): void {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.isDirectory() && SKIPPED_PARTITION_DIRS.has(entry.name)) {
      continue;
    }
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyFilteredDir(srcPath, destPath);
    } else if (entry.isFile()) {
      try {
        fs.copyFileSync(srcPath, destPath);
      } catch {
        // Skip locked Chromium journal files that may be held open transiently
      }
    }
  }
}

function escapePsLiteral(val: string): string {
  return val.replace(/'/g, "''");
}

export async function backupEnvironment(
  mainWindow: BrowserWindow
): Promise<{ ok: boolean; path?: string; error?: string }> {
  const defaultName = `MuseDesk-Env-${new Date().toISOString().slice(0, 10)}.zip`;
  const saveRes = await dialog.showSaveDialog(mainWindow, {
    title: 'Exportar backup completo do ambiente (configurações das contas e logins)',
    defaultPath: path.join(app.getPath('documents'), defaultName),
    filters: [{ name: 'Arquivo ZIP', extensions: ['zip'] }],
  });

  if (saveRes.canceled || !saveRes.filePath) {
    return { ok: false };
  }

  const userData = app.getPath('userData');
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'musedesk-backup-'));

  try {
    const cfgSrc = path.join(userData, 'musedesk-config.json');
    if (fs.existsSync(cfgSrc)) {
      fs.copyFileSync(cfgSrc, path.join(tempRoot, 'musedesk-config.json'));
    }
    const partSrc = path.join(userData, 'Partitions');
    if (fs.existsSync(partSrc)) {
      copyFilteredDir(partSrc, path.join(tempRoot, 'Partitions'));
    }

    if (fs.existsSync(saveRes.filePath)) {
      fs.unlinkSync(saveRes.filePath);
    }

    const psCmd = `Compress-Archive -Path '${escapePsLiteral(tempRoot)}\\*' -DestinationPath '${escapePsLiteral(saveRes.filePath)}' -Force`;
    await execFileAsync('powershell.exe', ['-NoProfile', '-Command', psCmd], {
      windowsHide: true,
    });

    return { ok: true, path: saveRes.filePath };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Falha no backup do ambiente',
    };
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

export async function restoreEnvironment(
  mainWindow: BrowserWindow
): Promise<{ ok: boolean; error?: string }> {
  const openRes = await dialog.showOpenDialog(mainWindow, {
    title: 'Selecionar backup completo do MuseDesk (.zip)',
    filters: [{ name: 'Arquivo ZIP', extensions: ['zip'] }],
    properties: ['openFile'],
  });

  if (openRes.canceled || !openRes.filePaths[0]) {
    return { ok: false };
  }

  const zipPath = openRes.filePaths[0];
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'musedesk-restore-'));

  try {
    const psCmd = `Expand-Archive -Path '${escapePsLiteral(zipPath)}' -DestinationPath '${escapePsLiteral(tempRoot)}' -Force`;
    await execFileAsync('powershell.exe', ['-NoProfile', '-Command', psCmd], {
      windowsHide: true,
    });

    const cfgExtracted = path.join(tempRoot, 'musedesk-config.json');
    if (!fs.existsSync(cfgExtracted)) {
      return { ok: false, error: 'Backup inválido: falta o musedesk-config.json' };
    }

    const confirm = await dialog.showMessageBox(mainWindow, {
      type: 'warning',
      buttons: ['Cancelar', 'Restaurar e reiniciar'],
      defaultId: 0,
      cancelId: 0,
      title: 'Restaurar ambiente completo',
      message: 'Sobrescrever as configurações e os logins atuais com este backup?',
      detail: 'Ao terminar, o MuseDesk reinicia sozinho para carregar as novas sessões.',
    });

    if (confirm.response !== 1) {
      return { ok: false };
    }

    const userData = app.getPath('userData');
    fs.copyFileSync(cfgExtracted, path.join(userData, 'musedesk-config.json'));

    const partExtracted = path.join(tempRoot, 'Partitions');
    if (fs.existsSync(partExtracted)) {
      const partDest = path.join(userData, 'Partitions');
      fs.rmSync(partDest, { recursive: true, force: true });
      copyFilteredDir(partExtracted, partDest);
    }

    app.relaunch();
    app.exit(0);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Falha ao restaurar o backup',
    };
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}
