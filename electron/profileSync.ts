import { nativeImage } from 'electron';
import type { ScheduledTask } from '../src/types';

interface AvatarRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface RawProfileMatch {
  name?: string;
  avatarDataUrl?: string;
  avatarSrc?: string;
  avatarRect?: AvatarRect;
  scheduledTasks?: ScheduledTask[];
}

export function isMuseHost(rawUrl: string): boolean {
  if (!rawUrl || !rawUrl.startsWith('http')) return false;
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host === 'muse.ai' || host.endsWith('.muse.ai');
  } catch {
    return /muse\.ai/i.test(rawUrl);
  }
}

const EXTRACT_CUSTOM_SITE_PROFILE_SCRIPT = `(() => {
  const rawTitle = (document.title || '').trim();
  let cleanName = '';
  if (rawTitle) {
    const parts = rawTitle
      .split(/\\s+[\\-|–|—|·|\\|]+\\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const chosen = parts.length > 1 ? parts[parts.length - 1] : parts[0];
    if (chosen && chosen.length <= 24 && !/^https?:\\/\\//i.test(chosen)) {
      cleanName = chosen;
    } else if (rawTitle.length <= 24 && !/^https?:\\/\\//i.test(rawTitle)) {
      cleanName = rawTitle;
    }
  }
  if (!cleanName) {
    const host = window.location.hostname.replace(/^www\\./i, '');
    const seg = host.split('.')[0];
    if (seg) cleanName = seg.charAt(0).toUpperCase() + seg.slice(1);
  }

  let avatarSrc = '';
  const selectors = [
    'link[rel="apple-touch-icon"]',
    'link[rel="apple-touch-icon-precomposed"]',
    'link[rel~="icon"]',
    'link[rel="shortcut icon"]',
  ];
  for (const sel of selectors) {
    const el = document.querySelector(sel);
    const href = el?.getAttribute('href')?.trim();
    if (href) {
      try {
        avatarSrc = new URL(href, window.location.href).href;
        break;
      } catch {}
    }
  }
  if (!avatarSrc && window.location.origin.startsWith('http')) {
    avatarSrc = window.location.origin + '/favicon.ico';
  }

  if (!cleanName && !avatarSrc) return null;
  return {
    name: cleanName || undefined,
    avatarSrc: avatarSrc || undefined,
  };
})()`;

const EXTRACT_MUSE_PROFILE_SCRIPT = `(() => {
  const BAD_NAME_RE = /^(muse|muse\\s*ai|musedam|home|settings|profile|account|login|sign\\s*in|sign\\s*up|register|welcome|chat|new\\s*chat|connected|disconnected|connecting|online|offline|conectado|desconectado|conectando|conversa|chamada|convidar|mensagem|entrar|cadastrar|início|configurações|conta|minhas|organizar e-?mails|escrever um e-?mail|resumir documento|traduzir|revisar texto|nova conversa paralela|conversa paralela|conversa principal|buscar|mais|compartilhar|enviar|已连接|未连接|连接中|在线|离线|聊天|通话|邀请|新旁聊|旁聊|主聊天|消息|登录|注册|首页|设置|个人中心|账号|我的|搜索|更多|分享|发送|整理邮件|写一封邮件|总结文档|翻译|润色)$/i;
  const SLOGAN_RE = /^(muse[\\s,，\\-·:：]|.*助你办妥|.*personal\\s*ai|.*ia\\s*pessoal)/i;
  const STATUS_RE = /^(已连接|未连接|连接中|在线|离线|Connected|Disconnected|Connecting|Online|Offline|Conectado|Desconectado|Conectando)$/i;

  const CLEAN = (s) => (s || '').replace(/\\s+/g, ' ').trim();
  const isValidName = (s) => {
    const t = CLEAN(s);
    if (!t || t.length < 1 || t.length > 28) return false;
    if (BAD_NAME_RE.test(t) || SLOGAN_RE.test(t)) return false;
    if (/[，。！？!?]/.test(t)) return false;
    if (/^https?:\\/\\//i.test(t)) return false;
    if (/^\\d+$/.test(t)) return false;
    return true;
  };

  const isVisibleEl = (el) => {
    if (!el) return false;
    const st = window.getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) {
      return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };

  const hasCircularRadius = (el, w, h) => {
    let cur = el;
    for (let i = 0; i < 4 && cur; i++) {
      const br = window.getComputedStyle(cur).borderRadius || '';
      if (br.includes('%')) {
        const pct = parseFloat(br);
        if (pct >= 40) return true;
      }
      const px = parseFloat(br);
      if (!Number.isNaN(px) && px >= Math.min(w, h) * 0.38) return true;
      cur = cur.parentElement;
    }
    return false;
  };

  const getBgImageUrl = (el) => {
    const bg = window.getComputedStyle(el).backgroundImage || '';
    const m = bg.match(/url\\(["']?([^"')]+)["']?\\)/i);
    if (!m) return '';
    try {
      return new URL(m[1], window.location.href).href;
    } catch {
      return m[1];
    }
  };

  const toRectObj = (r) => ({
    x: Math.max(0, Math.round(r.left)),
    y: Math.max(0, Math.round(r.top)),
    width: Math.round(r.width),
    height: Math.round(r.height),
  });

  const captureMedia = (el, rect) => {
    const tag = el.tagName.toLowerCase();
    const avatarRect = toRectObj(rect);
    if (tag === 'img') {
      const rawSrc = el.currentSrc || el.getAttribute('src') || '';
      if (!rawSrc || rawSrc.startsWith('data:image/svg+xml')) return { avatarRect };
      let resolvedSrc = rawSrc;
      try {
        resolvedSrc = new URL(rawSrc, window.location.href).href;
      } catch {}
      if (el.complete && el.naturalWidth > 0) {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 128;
          canvas.height = 128;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            const scale = Math.max(128 / el.naturalWidth, 128 / el.naturalHeight);
            const dw = el.naturalWidth * scale;
            const dh = el.naturalHeight * scale;
            ctx.drawImage(el, (128 - dw) / 2, (128 - dh) / 2, dw, dh);
            return { avatarDataUrl: canvas.toDataURL('image/jpeg', 0.9), avatarRect };
          }
        } catch {
          // Cross-origin tainted canvas: fall back to main-process fetch or capturePage
        }
      }
      return { avatarSrc: resolvedSrc, avatarRect };
    }
    if (tag === 'canvas' || tag === 'video') {
      try {
        if (tag === 'video' && el.readyState < 2) return { avatarRect };
        const sw = tag === 'video' ? el.videoWidth : el.width;
        const sh = tag === 'video' ? el.videoHeight : el.height;
        if (!sw || !sh) return { avatarRect };
        const canvas = document.createElement('canvas');
        canvas.width = 128;
        canvas.height = 128;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const scale = Math.max(128 / sw, 128 / sh);
          const dw = sw * scale;
          const dh = sh * scale;
          ctx.drawImage(el, (128 - dw) / 2, (128 - dh) / 2, dw, dh);
          return { avatarDataUrl: canvas.toDataURL('image/jpeg', 0.9), avatarRect };
        }
      } catch {}
      return { avatarRect };
    }
    const bgUrl = getBgImageUrl(el);
    if (bgUrl && !bgUrl.startsWith('data:image/svg+xml')) {
      return { avatarSrc: bgUrl, avatarRect };
    }
    return { avatarRect };
  };

  const getMediaCandidates = (root, minSize = 36, maxSize = 280) => {
    const out = [];
    const nodes = root.querySelectorAll('img, canvas, video, [style*="background-image"]');
    for (const el of nodes) {
      if (!isVisibleEl(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < minSize || r.height < minSize || r.width > maxSize || r.height > maxSize) continue;
      const ratio = r.width / r.height;
      if (ratio < 0.7 || ratio > 1.4) continue;
      const sig = ((el.alt || '') + ' ' + (el.className || '') + ' ' + (el.getAttribute('src') || '')).toLowerCase();
      if (/favicon|brand-logo|site-logo|wordmark|qr-code|qrcode/i.test(sig)) continue;
      const circular = hasCircularRadius(el, r.width, r.height);
      out.push({ el, rect: r, circular, area: r.width * r.height });
    }
    return out;
  };

  // Collect direct-text leaf elements in a bounded subtree (avoids whole-body Range reflows)
  const collectLeafTexts = (root, minLeft = -Infinity, maxBottom = Infinity) => {
    const items = [];
    const candidates = root.querySelectorAll('span, div, p, h1, h2, h3, h4, button, a, label');
    for (const el of candidates) {
      let ownText = '';
      for (const ch of el.childNodes) {
        if (ch.nodeType === 3 && ch.nodeValue) ownText += ch.nodeValue;
      }
      const text = CLEAN(ownText);
      if (!text) continue;
      if (!isVisibleEl(el)) continue;
      const rect = el.getBoundingClientRect();
      if (rect.left < minLeft || rect.top > maxBottom) continue;
      items.push({ el, text, rect });
    }
    return items;
  };

  const rightBoundLeft = window.innerWidth > 720 ? window.innerWidth * 0.48 : 0;

  // Extract scheduled tasks strictly within the right-hand panel
  let scheduledTasks = undefined;
  try {
    const rightLeafs = collectLeafTexts(document.body, rightBoundLeft);
    const taskHeader = rightLeafs.find((n) =>
      /^(\\d+\\s*项预定任务|预定任务|Scheduled\\s*tasks?|\\d+\\s*tarefas?\\s*agendadas?|tarefas?\\s*agendadas?)$/i.test(n.text)
    );
    if (taskHeader) {
      let panel = taskHeader.el.parentElement;
      for (let d = 0; d < 4 && panel; d++) {
        const pr = panel.getBoundingClientRect();
        if (pr.height >= 120 && pr.width <= 520) break;
        panel = panel.parentElement;
      }
      if (panel) {
        const panelTexts = collectLeafTexts(panel, rightBoundLeft);
        const stopNode = panelTexts.find((n) =>
          /^(查看所有预定任务|今天|Today|ver todas as tarefas agendadas|hoje)$/i.test(n.text)
        );
        const maxTop = stopNode ? stopNode.rect.top - 2 : taskHeader.rect.bottom + 320;
        const scoped = panelTexts
          .filter(
            (n) =>
              n.rect.top > taskHeader.rect.bottom + 2 &&
              n.rect.top < maxTop &&
              !/^(查看所有预定任务|今天|昨天|Today|Yesterday|ver todas as tarefas agendadas|hoje|ontem)$/i.test(n.text)
          )
          .sort((a, b) => a.rect.top - b.rect.top);

        const tasks = [];
        let current = null;
        for (const item of scoped) {
          const isTime = /(明天|今天|后天|周[一二三四五六日天]|\d{1,2}:\d{2}|\d+月\d+日|AM|PM|amanhã|hoje|depois de amanhã|segunda|terça|quarta|quinta|sexta|sábado|domingo|\d{1,2} de (jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez))/i.test(item.text);
          const isFreq = /^(每日|每天|每周|每月|一次|工作日|Daily|Weekly|Monthly|Once|Diariamente|Diário|Semanalmente|Semanal|Mensalmente|Mensal|Uma vez|Dias úteis)$/i.test(item.text);
          if (!isTime && !isFreq) {
            if (current && current.title) tasks.push(current);
            current = { title: item.text, timeText: '' };
          } else if (current) {
            if (isTime && !current.timeText) current.timeText = item.text;
            else if (isFreq && !current.frequency) current.frequency = item.text;
          }
          if (tasks.length >= 12) break;
        }
        if (current && current.title) tasks.push(current);
        scheduledTasks = tasks;
      }
    }
  } catch {}

  // Layout 0: Exact muse.ai header avatar+name pill ([role="button"][aria-label])
  const headerRoleBtns = document.querySelectorAll('[role="button"][aria-label]');
  for (const btn of headerRoleBtns) {
    if (!isVisibleEl(btn)) continue;
    const br = btn.getBoundingClientRect();
    if (br.top < 0 || br.top > 120) continue;
    const label = CLEAN(btn.getAttribute('aria-label'));
    if (!isValidName(label)) continue;

    let mediaList = getMediaCandidates(btn, 28, 96);
    if (mediaList.length === 0) {
      for (const peer of headerRoleBtns) {
        if (peer === btn || !isVisibleEl(peer)) continue;
        if (CLEAN(peer.getAttribute('aria-label')) === label) {
          const pr = peer.getBoundingClientRect();
          if (pr.top >= 0 && pr.top <= 120) {
            mediaList = getMediaCandidates(peer, 28, 96);
            if (mediaList.length > 0) break;
          }
        }
      }
    }
    if (mediaList.length > 0) {
      const best = mediaList.sort((a, b) => (b.circular ? 1 : 0) - (a.circular ? 1 : 0) || b.area - a.area)[0];
      const captured = captureMedia(best.el, best.rect);
      if (captured) {
        return {
          name: label,
          scheduledTasks,
          ...captured,
        };
      }
    }
  }

  // Layout A: Right-hand profile panel anchored by status text ("已连接" / "Connected")
  const rightTexts = collectLeafTexts(document.body, rightBoundLeft);
  for (const item of rightTexts) {
    if (!STATUS_RE.test(item.text)) continue;
    let card = item.el.parentElement;
    for (let depth = 0; depth < 6 && card; depth++) {
      const cr = card.getBoundingClientRect();
      if (cr.width <= 560 && cr.height <= 520) {
        const media = getMediaCandidates(card, 40, 260)
          .filter((m) => m.rect.bottom <= item.rect.top + 12)
          .sort((a, b) => (b.circular ? 1 : 0) - (a.circular ? 1 : 0) || b.area - a.area);

        if (media.length > 0) {
          const bestAvatar = media[0];
          const captured = captureMedia(bestAvatar.el, bestAvatar.rect);
          const cardTexts = collectLeafTexts(card)
            .filter(
              (n) =>
                n.rect.top >= bestAvatar.rect.bottom - 8 &&
                n.rect.bottom <= item.rect.top + 6 &&
                isValidName(n.text)
            )
            .sort((a, b) => a.rect.top - b.rect.top);

          const matchedName = cardTexts[0]?.text || '';
          if (captured || matchedName || scheduledTasks) {
            return {
              name: matchedName || undefined,
              scheduledTasks,
              ...(captured || {}),
            };
          }
        }
      }
      card = card.parentElement;
    }
  }

  // Layout B: Narrow header portrait + name pill (bounded strictly to top 150px)
  const headerMedia = getMediaCandidates(document.body, 32, 96)
    .filter((m) => m.circular && m.rect.top >= 0 && m.rect.top <= 110)
    .sort((a, b) => b.area - a.area);

  if (headerMedia.length > 0) {
    const best = headerMedia[0];
    const captured = captureMedia(best.el, best.rect);
    const avatarCenterX = best.rect.left + best.rect.width / 2;
    const topTexts = collectLeafTexts(document.body, -Infinity, 150);

    let bestName = '';
    let bestDist = Infinity;
    for (const item of topTexts) {
      if (!isValidName(item.text)) continue;
      const dy = item.rect.top - best.rect.bottom;
      if (dy < -4 || dy > 44) continue;
      const itemCenterX = item.rect.left + item.rect.width / 2;
      const dx = Math.abs(itemCenterX - avatarCenterX);
      if (dx > 120) continue;
      const dist = dy + dx * 0.5;
      if (dist < bestDist) {
        bestDist = dist;
        bestName = item.text;
      }
    }

    if (captured || bestName || scheduledTasks) {
      return {
        name: bestName || undefined,
        scheduledTasks,
        ...(captured || {}),
      };
    }
  }

  if (scheduledTasks) {
    return { scheduledTasks };
  }

  return null;
})()`;

async function imageUrlToDataUrl(
  src: string,
  ses: Electron.Session
): Promise<string | undefined> {
  try {
    let img: Electron.NativeImage | null = null;
    if (src.startsWith('data:image/')) {
      img = nativeImage.createFromDataURL(src);
    } else if (src.startsWith('http://') || src.startsWith('https://')) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await ses.fetch(src, { signal: controller.signal });
        if (!res.ok) return undefined;
        const arrBuf = await res.arrayBuffer();
        img = nativeImage.createFromBuffer(Buffer.from(arrBuf));
      } finally {
        clearTimeout(timer);
      }
    }

    if (!img || img.isEmpty()) return undefined;
    const resized = img.resize({ width: 96, height: 96 });
    const png = resized.toPNG();
    if (png.length > 0 && png.length < 32768) {
      return `data:image/png;base64,${png.toString('base64')}`;
    }
    const jpeg = resized.toJPEG(90);
    if (jpeg.length > 0) {
      return `data:image/jpeg;base64,${jpeg.toString('base64')}`;
    }
    return resized.toDataURL();
  } catch {
    return undefined;
  }
}

async function captureAvatarRegion(
  wc: Electron.WebContents,
  rect: AvatarRect
): Promise<string | undefined> {
  if (wc.isDestroyed() || rect.width < 24 || rect.height < 24) return undefined;
  try {
    const img = await wc.capturePage({
      x: Math.max(0, Math.round(rect.x)),
      y: Math.max(0, Math.round(rect.y)),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    });
    if (img.isEmpty()) return undefined;
    const resized = img.resize({ width: 96, height: 96 });
    const jpeg = resized.toJPEG(90);
    if (jpeg.length > 0) {
      return `data:image/jpeg;base64,${jpeg.toString('base64')}`;
    }
    return resized.toDataURL();
  } catch {
    return undefined;
  }
}

export async function extractAndSyncProfile(
  wc: Electron.WebContents,
  ses: Electron.Session
): Promise<{
  name?: string;
  avatarUrl?: string;
  scheduledTasks?: ScheduledTask[];
} | null> {
  if (wc.isDestroyed()) return null;
  try {
    const currentUrl = wc.getURL() || '';
    const script = isMuseHost(currentUrl)
      ? EXTRACT_MUSE_PROFILE_SCRIPT
      : EXTRACT_CUSTOM_SITE_PROFILE_SCRIPT;

    const raw = (await wc.executeJavaScript(script, true)) as RawProfileMatch | null;
    if (!raw) return null;

    let avatarUrl = raw.avatarDataUrl;
    if (!avatarUrl && raw.avatarSrc) {
      avatarUrl = await imageUrlToDataUrl(raw.avatarSrc, ses);
    }
    if (!avatarUrl && raw.avatarRect) {
      avatarUrl = await captureAvatarRegion(wc, raw.avatarRect);
    }

    if (!raw.name && !avatarUrl && !raw.scheduledTasks) return null;
    return {
      name: raw.name,
      avatarUrl,
      scheduledTasks: raw.scheduledTasks,
    };
  } catch {
    return null;
  }
}
