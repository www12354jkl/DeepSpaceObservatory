import { combine, type TokenUsage } from './telemetry';

export const exact = (n: number | null) => (n == null ? '—' : n.toLocaleString('en-US'));
export const compact = (n: number | null) =>
  n == null ? '—' : n.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 2 });
export const dateLabel = (date: string) =>
  new Date(date + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: '2-digit', timeZone: 'UTC' });
export const share = (n: number, total: number) => (total ? ((n / total) * 100).toFixed(1) + '%' : '—');
export const zero = combine([]);

export function parts(u: TokenUsage) {
  const cache = u.cacheRead === null || u.cacheWrite === null ? null : u.cacheRead + u.cacheWrite;
  return [
    { label: 'Input', value: u.input, color: '#ffd492' },
    { label: 'Output', value: u.output, color: '#fff6df' },
    { label: 'Cache', value: cache, color: '#9bc4dc' },
  ];
}

export function modelColor(id: string, index: number) {
  const palette = /gpt|codex/i.test(id)
    ? ['#ffd38d', '#ff9b55', '#fff0b6']
    : /gemini/i.test(id)
      ? ['#90d4ff', '#69a4ef', '#94f7e1']
      : /claude/i.test(id)
        ? ['#ffa089', '#e47773', '#ffc3a8']
        : ['#b7a9e8', '#e7c1ff', '#9d9cff'];
  return palette[index % palette.length];
}
