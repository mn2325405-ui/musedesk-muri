import type { WebContents } from 'electron';

export interface ActivityProbeResult {
  hasStopButton: boolean;
  assistantCount: number;
  lastReplyHash: string;
  lastReplyPreview: string;
  url: string;
}

export interface AccountActivityTracker {
  seeded: boolean;
  lastUrl: string;
  lastHash: string;
  lastCount: number;
  wasGenerating: boolean;
  stableTicks: number;
  lastNotifiedHash: string;
  watchBoostUntil: number;
}

export function createActivityTracker(): AccountActivityTracker {
  return {
    seeded: false,
    lastUrl: '',
    lastHash: '',
    lastCount: 0,
    wasGenerating: false,
    stableTicks: 0,
    lastNotifiedHash: '',
    watchBoostUntil: 0,
  };
}

export interface ActivityEvaluation {
  nextTracker: AccountActivityTracker;
  isGenerating: boolean;
  justCompleted: boolean;
  preview: string;
}

/**
 * Pure state-transition evaluator for background reply monitoring.
 * Prevents false completion alerts on initial load or URL change, and waits
 * for streaming output + stop button to settle before emitting `justCompleted`.
 */
export function evaluateActivityStep(
  tracker: AccountActivityTracker,
  probe: ActivityProbeResult,
  _now = Date.now()
): ActivityEvaluation {
  const next: AccountActivityTracker = { ...tracker };

  if (!next.seeded || next.lastUrl !== probe.url) {
    next.seeded = true;
    next.lastUrl = probe.url;
    next.lastHash = probe.lastReplyHash;
    next.lastCount = probe.assistantCount;
    next.wasGenerating = probe.hasStopButton;
    next.stableTicks = 0;
    return {
      nextTracker: next,
      isGenerating: next.wasGenerating,
      justCompleted: false,
      preview: probe.lastReplyPreview,
    };
  }

  const replyAdvanced =
    Boolean(probe.lastReplyHash) &&
    probe.lastReplyHash !== next.lastHash &&
    probe.assistantCount >= next.lastCount;

  if (probe.hasStopButton || replyAdvanced) {
    next.wasGenerating = true;
    next.stableTicks = 0;
    next.lastHash = probe.lastReplyHash;
    next.lastCount = probe.assistantCount;
    return {
      nextTracker: next,
      isGenerating: true,
      justCompleted: false,
      preview: probe.lastReplyPreview,
    };
  }

  if (next.wasGenerating) {
    next.stableTicks += 1;
    if (next.stableTicks >= 1) {
      const shouldNotify =
        Boolean(probe.lastReplyHash) && probe.lastReplyHash !== next.lastNotifiedHash;
      if (shouldNotify) {
        next.lastNotifiedHash = probe.lastReplyHash;
      }
      next.wasGenerating = false;
      next.stableTicks = 0;
      next.lastHash = probe.lastReplyHash;
      next.lastCount = probe.assistantCount;
      return {
        nextTracker: next,
        isGenerating: false,
        justCompleted: shouldNotify,
        preview: probe.lastReplyPreview,
      };
    }
    return {
      nextTracker: next,
      isGenerating: true,
      justCompleted: false,
      preview: probe.lastReplyPreview,
    };
  }

  next.lastHash = probe.lastReplyHash;
  next.lastCount = probe.assistantCount;
  return {
    nextTracker: next,
    isGenerating: false,
    justCompleted: false,
    preview: probe.lastReplyPreview,
  };
}

const ACTIVITY_PROBE_SCRIPT = `(() => {
  const stopSelectors = [
    'button[aria-label*="停止"]',
    'button[aria-label*="Stop"]',
    'button[aria-label*="Parar"]',
    'button[title*="停止"]',
    'button[title*="Stop"]',
    'button[title*="Parar"]',
    'button[data-testid*="stop"]',
    '[data-testid="stop-button"]'
  ];
  let hasStopButton = false;
  for (const sel of stopSelectors) {
    const els = document.querySelectorAll(sel);
    for (const el of els) {
      if (el && el.offsetParent !== null && !el.disabled && el.getAttribute('aria-disabled') !== 'true') {
        hasStopButton = true;
        break;
      }
    }
    if (hasStopButton) break;
  }

  const bubbleGroups = [
    '[class*="hatch-agent-bubble-bg"]:not(button)',
    '[data-message-author-role="assistant"]',
    'message-content',
    '.ds-markdown'
  ];

  let nodes = [];
  for (const sel of bubbleGroups) {
    const matched = document.querySelectorAll(sel);
    if (matched.length > 0) {
      nodes = Array.from(matched);
      break;
    }
  }

  let assistantCount = nodes.length;
  let lastText = '';
  for (let i = nodes.length - 1; i >= 0; i--) {
    const raw = (nodes[i]?.textContent || '').trim();
    if (raw) {
      lastText = raw;
      break;
    }
  }

  const lastReplyHash = lastText ? (lastText.length + ':' + lastText.slice(-64)) : '';
  const lastReplyPreview = lastText ? lastText.replace(/\\s+/g, ' ').slice(0, 90) : '';

  return {
    hasStopButton,
    assistantCount,
    lastReplyHash,
    lastReplyPreview,
    url: location.href,
  };
})()`;

/**
 * Lightweight zero-reflow DOM probe using `textContent` and `offsetParent`.
 */
export async function probeAccountActivity(
  wc: WebContents
): Promise<ActivityProbeResult | null> {
  if (wc.isDestroyed()) return null;
  try {
    const res = (await wc.executeJavaScript(ACTIVITY_PROBE_SCRIPT, true)) as
      | ActivityProbeResult
      | null;
    if (!res || typeof res !== 'object') return null;
    return res;
  } catch {
    return null;
  }
}
