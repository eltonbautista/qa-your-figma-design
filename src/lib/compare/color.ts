import type { RGBA, Token } from '@/lib/types';

/** `#RRGGBB`, upper case. Alpha is dropped. */
export function toHex(c: RGBA): string {
  return '#' + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** WCAG 2.x relative luminance of an sRGB colour. */
function luminance(c: RGBA): number {
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
}

/** WCAG contrast ratio (1–21), order-independent. Alpha is ignored. */
export function contrastRatio(fg: RGBA, bg: RGBA): number {
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

/** Largest RGB distance at which a colour still counts as a near miss of a token. */
export const NEAR_TOKEN_DISTANCE = 12;

/**
 * The colour token closest to `c` (Euclidean RGB distance), if one is within `maxDistance`.
 * `exact` is true when every channel matches.
 */
export function nearestToken(
  c: RGBA,
  tokens: Token[],
  maxDistance = NEAR_TOKEN_DISTANCE,
): { name: string; exact: boolean } | undefined {
  let best: { name: string; dist: number } | undefined;
  for (const t of tokens) {
    if (t.kind !== 'color' || !t.color) continue;
    const dist = Math.hypot(t.color.r - c.r, t.color.g - c.g, t.color.b - c.b);
    if (!best || dist < best.dist) best = { name: t.name, dist };
  }
  if (!best || best.dist > maxDistance) return undefined;
  return { name: best.name, exact: best.dist === 0 };
}
