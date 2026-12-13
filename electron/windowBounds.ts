import type { WindowBounds } from '../src/types';

export interface DisplayRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Ensures saved window bounds are safely visible on at least one currently attached
 * display work area (preventing an off-screen window after unplugging an external monitor).
 */
export function clampWindowBoundsToDisplays(
  saved: WindowBounds,
  workAreas: DisplayRect[],
  primaryWorkArea: DisplayRect
): WindowBounds {
  const maxW = Math.max(960, primaryWorkArea.width);
  const maxH = Math.max(620, primaryWorkArea.height);
  const width = Math.min(Math.max(960, saved.width || 1320), maxW);
  const height = Math.min(Math.max(620, saved.height || 840), maxH);

  const hasSavedPos =
    typeof saved.x === 'number' &&
    Number.isFinite(saved.x) &&
    typeof saved.y === 'number' &&
    Number.isFinite(saved.y);

  if (!hasSavedPos) {
    return { width, height, isMaximized: saved.isMaximized };
  }

  const sx = saved.x as number;
  const sy = saved.y as number;
  const areas = workAreas.length > 0 ? workAreas : [primaryWorkArea];
  const minOverlap = 80;

  const isVisibleOnAnyDisplay = areas.some((area) => {
    const overlapX =
      Math.min(sx + width, area.x + area.width) - Math.max(sx, area.x);
    const overlapY =
      Math.min(sy + height, area.y + area.height) - Math.max(sy, area.y);
    return overlapX >= minOverlap && overlapY >= minOverlap;
  });

  if (!isVisibleOnAnyDisplay) {
    return { width, height, isMaximized: saved.isMaximized };
  }

  return { x: sx, y: sy, width, height, isMaximized: saved.isMaximized };
}
