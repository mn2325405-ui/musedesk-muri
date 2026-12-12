import type { Session } from 'electron';
import type { Account } from '../src/types';

function getPlatformToken(): string {
  if (process.platform === 'darwin') {
    return 'Macintosh; Intel Mac OS X 10_15_7';
  }
  if (process.platform === 'linux') {
    return 'X11; Linux x86_64';
  }
  return 'Windows NT 10.0; Win64; x64';
}

const PLATFORM_TOKEN = getPlatformToken();

export const CHROME_UA = `Mozilla/5.0 (${PLATFORM_TOKEN}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36`;

export const FIREFOX_UA = `Mozilla/5.0 (${PLATFORM_TOKEN}; rv:136.0) Gecko/20100101 Firefox/136.0`;

export function isGoogleAuthUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return (
      host === 'accounts.google.com' ||
      host.endsWith('.accounts.google.com') ||
      host === 'accounts.youtube.com' ||
      host === 'myaccount.google.com' ||
      host === 'oauth2.googleapis.com'
    );
  } catch {
    return /accounts\.google\.com/i.test(rawUrl);
  }
}

export function resolveUserAgentForUrl(
  account: Pick<Account, 'userAgentMode' | 'customUserAgent'> | undefined,
  url?: string
): string {
  const mode = account?.userAgentMode ?? 'auto';
  if (mode === 'firefox') {
    return FIREFOX_UA;
  }
  if (mode === 'custom') {
    const custom = account?.customUserAgent?.trim();
    return custom || CHROME_UA;
  }
  if (mode === 'chrome') {
    return CHROME_UA;
  }
  // 'auto': Firefox UA specifically on Google sign-in endpoints to bypass embedded-browser blocks
  if (url && isGoogleAuthUrl(url)) {
    return FIREFOX_UA;
  }
  return CHROME_UA;
}

const configuredSessions = new WeakSet<Session>();

export function configureSessionUserAgent(
  ses: Session,
  getAccount: () => Account | undefined
): void {
  const acct = getAccount();
  ses.setUserAgent(resolveUserAgentForUrl(acct));

  if (configuredSessions.has(ses)) return;
  configuredSessions.add(ses);

  ses.webRequest.onBeforeSendHeaders((details, callback) => {
    const current = getAccount();
    const effectiveUa = resolveUserAgentForUrl(current, details.url);
    const headers: Record<string, string | string[]> = { ...details.requestHeaders };

    // Remove case-insensitive existing User-Agent and Sec-CH-UA headers
    const isChromeUa = /\bChrome\/\d+/i.test(effectiveUa) && !/\bFirefox\//i.test(effectiveUa);
    for (const key of Object.keys(headers)) {
      const lower = key.toLowerCase();
      if (lower === 'user-agent') {
        delete headers[key];
      } else if (lower.startsWith('sec-ch-ua')) {
        if (!isChromeUa) {
          delete headers[key];
        } else if (
          lower === 'sec-ch-ua' ||
          lower === 'sec-ch-ua-full-version' ||
          lower === 'sec-ch-ua-full-version-list'
        ) {
          delete headers[key];
        }
      }
    }

    headers['User-Agent'] = effectiveUa;
    if (isChromeUa) {
      headers['Sec-CH-UA'] =
        '"Chromium";v="134", "Not:A-Brand";v="24", "Google Chrome";v="134"';
    }

    callback({ requestHeaders: headers });
  });
}
