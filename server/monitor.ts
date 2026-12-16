import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { combine, dateOffset, type TokenUsage, type TokenTelemetry } from '../src/data/telemetry.ts';

type Counts = Record<string, number>;
interface CountsRow {
  totalTokens: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  unclassifiedTokens?: number;
}
interface Period extends CountsRow {
  clients: Counts;
  models: Counts;
  capabilities: { tokenComponents: boolean };
  modelOutputs?: Counts;
  modelCacheReads?: Counts;
  modelCacheWrites?: Counts;
  modelUnclassifiedTokens?: Counts;
}
interface Anchor {
  dateKey: string;
  calendarKey: string;
  today: Period;
  month: Period;
  allTime: Period;
  dailySessionPastDays: Record<string, Period>;
}
interface Observation extends CountsRow {
  client: string;
  modelId: string;
  tokens: number;
  tokenComponentsAvailable: boolean;
}
interface History {
  calendars: Record<string, { days: Record<string, { observations: Observation[] }> }>;
}

function count(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) throw Error('Invalid count');
  return value;
}

function usage(row: CountsRow, complete: boolean): TokenUsage {
  const total = count(row.totalTokens);
  const unclassified = count(row.unclassifiedTokens ?? 0);
  if (!complete || unclassified || row.outputTokens == null || row.cacheReadTokens == null) {
    return { total, input: null, output: null, cacheRead: null, cacheWrite: null, unclassified };
  }
  const output = count(row.outputTokens);
  const cacheRead = count(row.cacheReadTokens);
  const cacheWrite = count(row.cacheWriteTokens ?? 0);
  // Monitor includes reasoning in output and cache hits in total.
  return {
    total,
    input: count(total - output - cacheRead - cacheWrite),
    output,
    cacheRead,
    cacheWrite,
    unclassified,
  };
}

function modelName(id: string) {
  if (
    typeof id !== 'string' ||
    !/^[\w.-]+(?:[/:@+][\w.-]+)*$/.test(id) ||
    id.length > 96 ||
    Object.hasOwn(Object.prototype, id)
  )
    throw Error('Unknown model format');
  return id;
}

function periodDay(date: string, period: Period) {
  const detailed = period.capabilities.tokenComponents;
  const models: Record<string, TokenUsage> = Object.create(null);
  for (const [id, totalTokens] of Object.entries(period.models)) {
    models[modelName(id)] = usage(
      {
        totalTokens,
        outputTokens: period.modelOutputs?.[id] ?? (period.modelOutputs && 0),
        cacheReadTokens: period.modelCacheReads?.[id] ?? (period.modelCacheReads && 0),
        cacheWriteTokens: period.modelCacheWrites?.[id],
        unclassifiedTokens: period.modelUnclassifiedTokens?.[id],
      },
      detailed,
    );
  }
  const daily = usage(period, detailed);
  if (combine(Object.values(models)).total !== daily.total) throw Error('Incomplete model totals');
  return { date, usage: daily, models };
}

export function adaptMonitor(anchor: Anchor, history: History, updatedAt: string): TokenTelemetry {
  const asOf = anchor.dateKey;
  const timeZone = anchor.calendarKey.split('|')[0];
  if (dateOffset(asOf, 0) !== asOf || !timeZone) throw Error('Invalid calendar');
  new Intl.DateTimeFormat('en', { timeZone });
  const calendar = history.calendars[timeZone].days;
  const clients = new Set(Object.keys(anchor.allTime.clients));
  const days = [];
  for (let i = -89; i <= 0; i++) {
    const date = dateOffset(asOf, i);
    const period = i === 0 ? anchor.today : anchor.dailySessionPastDays[date];
    if (period) {
      days.push(periodDay(date, period));
      continue;
    }
    const models: Record<string, TokenUsage> = Object.create(null);
    for (const obs of Object.values(calendar[date]?.observations ?? {})) {
      if (!clients.has(obs.client)) continue;
      const id = modelName(obs.modelId);
      // dailyHistoryArchive omits zero component fields on exact observations.
      const value = usage(
        {
          totalTokens: obs.tokens,
          outputTokens: obs.outputTokens ?? 0,
          cacheReadTokens: obs.cacheReadTokens ?? 0,
          cacheWriteTokens: obs.cacheWriteTokens,
          unclassifiedTokens: obs.unclassifiedTokens,
        },
        obs.tokenComponentsAvailable,
      );
      models[id] = models[id] ? combine([models[id], value]) : value;
    }
    if (Object.keys(models).length) days.push({ date, models, usage: combine(Object.values(models)) });
  }
  const summary = (p: Period) => usage(p, p.capabilities.tokenComponents);
  const month = summary(anchor.month);
  const monthDays = days.filter((d) => d.date.startsWith(asOf.slice(0, 7)));
  if (combine(monthDays.map((d) => d.usage)).total !== month.total) throw Error('Snapshot out of sync');
  return {
    version: 1,
    source: 'local',
    updatedAt,
    asOf,
    timeZone,
    days,
    today: summary(anchor.today),
    month,
    allTime: summary(anchor.allTime),
  };
}

export async function readMonitor() {
  const dir = join(process.env.APPDATA!, 'Token Monitor');
  const anchorPath = join(dir, 'collector-anchor.json');
  const [anchor, history, info] = await Promise.all([
    readFile(anchorPath, 'utf8'),
    readFile(join(dir, 'daily-history-calendars.json'), 'utf8'),
    stat(anchorPath),
  ]);
  return adaptMonitor(JSON.parse(anchor), JSON.parse(history), info.mtime.toISOString());
}

export function localTelemetry(): Plugin {
  return {
    name: 'local-token-telemetry',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (req.url !== '/__local/telemetry') return next();
        const { host = '', origin } = req.headers;
        const local = ['::1', '127.0.0.1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '');
        const protocol = server.config.server.https ? 'https' : 'http';
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
        if (
          !local ||
          !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) ||
          req.method !== 'GET' ||
          req.headers['sec-fetch-site'] !== 'same-origin' ||
          (origin && origin !== protocol + '://' + host)
        ) {
          res.statusCode = 403;
          return res.end('{}');
        }
        try {
          res.end(JSON.stringify(await readMonitor()));
        } catch {
          // The monitor may be rewriting a snapshot. Never return file paths or parse errors.
          res.end('{"unavailable":true}');
        }
      });
    },
  };
}
