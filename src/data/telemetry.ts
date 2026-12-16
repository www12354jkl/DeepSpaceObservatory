export interface TokenUsage {
  total: number;
  input: number | null;
  output: number | null;
  cacheRead: number | null;
  cacheWrite: number | null;
  unclassified: number;
}

export interface TelemetryDay {
  date: string;
  usage: TokenUsage;
  models: Record<string, TokenUsage>;
}

export interface TokenTelemetry {
  version: 1;
  source: 'local' | 'demo';
  updatedAt: string;
  timeZone: string;
  asOf: string;
  today: TokenUsage;
  month: TokenUsage;
  allTime: TokenUsage;
  days: TelemetryDay[];
}

export function dateOffset(end: string, offset: number) {
  return new Date(Date.parse(end + 'T00:00:00Z') + offset * 86400000).toISOString().slice(0, 10);
}

export function combine(rows: TokenUsage[]): TokenUsage {
  const sum = (key: keyof TokenUsage) => rows.reduce((n, r) => n + (r[key] ?? 0), 0);
  const part = (key: keyof TokenUsage) => (rows.some((r) => r[key] == null) ? null : sum(key));
  return {
    total: sum('total'),
    input: part('input'),
    output: part('output'),
    cacheRead: part('cacheRead'),
    cacheWrite: part('cacheWrite'),
    unclassified: sum('unclassified'),
  };
}

export function windowDays(data: TokenTelemetry, count: number) {
  const index = new Map(data.days.map((day) => [day.date, day]));
  return Array.from({ length: count }, (_, i) => {
    const date = dateOffset(data.asOf, i + 1 - count);
    return { date, day: index.get(date) };
  });
}
