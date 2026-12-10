import type { MarsTerminalQuad } from './MarsOutpostScene';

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
  const { tl, tr, br, bl } = quad;
  const dx1 = tr.x - br.x;
  const dy1 = tr.y - br.y;
  const dx2 = bl.x - br.x;
  const dy2 = bl.y - br.y;
  const dx = tl.x - tr.x + br.x - bl.x;
  const dy = tl.y - tr.y + br.y - bl.y;
  const determinant = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(determinant) < 1e-8) return 'none';

  // Solve the projective terms for a unit square, then scale from the panel's CSS dimensions.
  const gx = (dx * dy2 - dx2 * dy) / determinant;
  const gy = (dx1 * dy - dx * dy1) / determinant;
  const x = tl.x - rect.left;
  const y = tl.y - rect.top;

  return `matrix3d(${[
    (tr.x - tl.x + gx * (tr.x - rect.left)) / rect.width,
    (tr.y - tl.y + gx * (tr.y - rect.top)) / rect.width,
    0, gx / rect.width,
    (bl.x - tl.x + gy * (bl.x - rect.left)) / rect.height,
    (bl.y - tl.y + gy * (bl.y - rect.top)) / rect.height,
    0, gy / rect.height,
    0, 0, 1, 0,
    x, y, 0, 1,
  ].join(',')})`;
}
