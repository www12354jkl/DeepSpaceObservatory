import { combine, dateOffset, type TokenTelemetry, type TokenUsage } from '../../src/data/telemetry';

// Synthetic only. A repeatable arc with quiet days, bursts and changing model shares.
export function demoTelemetry(): TokenTelemetry {
  let seed = 317;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const asOf = '2026-12-15';
  const names = [
    'GPT · Astra',
    'Gemini · Neon',
    'Claude · Opus',
    'GPT · Sol',
    'Gemini · Flash',
    'Claude · Sonnet',
    'Other · Luna',
  ];
  const days = Array.from({ length: 90 }, (_, i) => {
    const models: Record<string, TokenUsage> = {};
    const wave = 0.45 + 0.23 * Math.sin(i * 0.48) + 0.11 * Math.sin(i * 0.93) + 0.24 * random();
    const daily = i === 43 ? 0 : 458000 * (wave + (i === 81 || i === 26 ? 0.45 : 0));
    names.forEach((name, j) => {
      const total = Math.round(daily * [0.38, 0.28, 0.13, 0.09, 0.06, 0.04, 0.02][j] * (0.62 + random() * 0.75));
      const output = Math.floor(total * (0.1 + 0.18 * random()));
      const cacheRead = Math.floor(total * (0.32 + 0.3 * random()));
      models[name] = {
        total,
        input: total - output - cacheRead,
        output,
        cacheRead,
        cacheWrite: 0,
        unclassified: 0,
      };
    });
    return { date: dateOffset(asOf, i - 89), models, usage: combine(Object.values(models)) };
  });
  return {
    version: 1,
    source: 'demo',
    asOf,
    timeZone: 'UTC',
    updatedAt: asOf + 'T12:00:00Z',
    days,
    today: days[89].usage,
    month: combine(days.slice(-15).map((d) => d.usage)),
    allTime: combine(days.map((d) => d.usage)),
  };
}
