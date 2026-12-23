import type { MarsTerminalQuad } from './MarsOutpostScene';

export function isTerminalQuadUsable(quad: MarsTerminalQuad | null, width: number, height: number): boolean {
  if (!quad || width <= 0 || height <= 0) return false;
  const pts = [quad.tl, quad.tr, quad.br, quad.bl];
  for (const p of pts) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
    if (p.x < -width * 0.6 || p.x > width * 1.6 || p.y < -height * 0.6 || p.y > height * 1.6) return false;
  }
  // Twice signed area of quad (clockwise in screen-Y-down coordinates should be positive and non-degenerate)
  const area2 =
    (quad.tl.x * quad.tr.y - quad.tr.x * quad.tl.y) +
    (quad.tr.x * quad.br.y - quad.br.x * quad.tr.y) +
    (quad.br.x * quad.bl.y - quad.bl.x * quad.br.y) +
    (quad.bl.x * quad.tl.y - quad.tl.x * quad.bl.y);
  return Math.abs(area2) > 72;
}

export function expandTerminalQuad(source: MarsTerminalQuad, rect: DOMRectReadOnly, progress: number): MarsTerminalQuad {
  const mix = (point: MarsTerminalQuad['tl'], x: number, y: number) => ({
    x: point.x + (x - point.x) * progress,
    y: point.y + (y - point.y) * progress,
  });

  return {
    tl: mix(source.tl, rect.left, rect.top),
    tr: mix(source.tr, rect.right, rect.top),
    br: mix(source.br, rect.right, rect.bottom),
    bl: mix(source.bl, rect.left, rect.bottom),
  };
}

export function terminalMatrix(quad: MarsTerminalQuad, rect: DOMRectReadOnly): string {
  if (!rect.width || !rect.height) return 'none';
  const { tl, tr, br, bl } = quad;
  const dx1 = tr.x - br.x;
  const dy1 = tr.y - br.y;
  const dx2 = bl.x - br.x;
  const dy2 = bl.y - br.y;
  const dx = tl.x - tr.x + br.x - bl.x;
  const dy = tl.y - tr.y + br.y - bl.y;
  const determinant = dx1 * dy2 - dx2 * dy1;
  if (!Number.isFinite(determinant) || Math.abs(determinant) < 1e-6) return 'none';

  // Solve the projective terms for a unit square, then scale from the panel's CSS dimensions.
  const gx = (dx * dy2 - dx2 * dy) / determinant;
  const gy = (dx1 * dy - dx * dy1) / determinant;
  const x = tl.x - rect.left;
  const y = tl.y - rect.top;

  const entries = [
    (tr.x - tl.x + gx * (tr.x - rect.left)) / rect.width,
    (tr.y - tl.y + gx * (tr.y - rect.top)) / rect.width,
    0, gx / rect.width,
    (bl.x - tl.x + gy * (bl.x - rect.left)) / rect.height,
    (bl.y - tl.y + gy * (bl.y - rect.top)) / rect.height,
    0, gy / rect.height,
    0, 0, 1, 0,
    x, y, 0, 1,
  ];
  if (entries.some((value) => !Number.isFinite(value))) return 'none';

  return `matrix3d(${entries.join(',')})`;
}
