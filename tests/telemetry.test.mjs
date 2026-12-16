import test from 'node:test';
import assert from 'node:assert/strict';
import { plotLine } from '../src/data/telemetryPlot.ts';
import { adaptMonitor } from '../server/monitor.ts';
import { dateOffset, windowDays } from '../src/data/telemetry.ts';

function period(n) {
  return {
    totalTokens: n,
    cacheReadTokens: n / 2,
    outputTokens: n / 4,
    models: { foo: n },
    modelOutputs: { foo: n / 4 },
    modelCacheReads: { foo: n / 2 },
    clients: { codex: n },
    capabilities: { tokenComponents: true },
    sessions: [{ title: 'PRIVATE', projectLabel: 'PRIVATE' }],
  };
}
const anchor = {
  calendarKey: 'Asia/Taipei|-480',
  dateKey: '2026-01-01',
  today: period(80),
  month: period(80),
  allTime: period(160),
  dailySessionPastDays: { '2025-12-31': period(40), '2025-12-30': period(0) },
};
const obs = {
  client: 'codex',
  modelId: 'foo',
  tokens: 20,
  outputTokens: 4,
  reasoningTokens: 3,
  cacheReadTokens: 12,
  tokenComponentsAvailable: true,
};
const history = {
  calendars: {
    'Asia/Taipei': {
      days: {
        '2025-12-31': { observations: [obs] },
        '2025-12-28': { observations: [obs, { ...obs }, { ...obs, client: 'excluded' }] },
        '2025-09-01': { observations: [obs] },
      },
    },
  },
};
const read = (a = anchor) => adaptMonitor(a, history, '2026-01-01T01:00:00Z');
test('cross-year window, explicit zero and missing dates, anchor wins overlaps', () => {
  assert.deepEqual(
    windowDays(read(), 7).map((x) => x.day?.usage.total),
    [undefined, undefined, 40, undefined, 0, 40, 80],
  );
  assert.equal(read().days.length, 4);
  assert.equal(dateOffset('2024-03-01', -1), '2024-02-29');
});
test('filters clients, groups models and counts reasoning just once', () => {
  assert.deepEqual(read().days[0].models.foo, {
    total: 40,
    input: 8,
    output: 8,
    cacheRead: 24,
    cacheWrite: 0,
    unclassified: 0,
  });
  assert.equal(read().today.input, 20);
  assert.doesNotMatch(JSON.stringify(read()), /PRIVATE|sessions|projectLabel|excluded/);
});
test('calendar stores exact zeroes as absent keys', () => {
  const archive = structuredClone(history);
  const row = archive.calendars['Asia/Taipei'].days['2025-12-28'].observations[0];
  delete row.cacheReadTokens;
  assert.equal(adaptMonitor(anchor, archive, 'now').days[0].usage.input, 20);
  row.tokenComponentsAvailable = false;
  assert.equal(adaptMonitor(anchor, archive, 'now').days[0].usage.input, null);
});
test('no overshoot, isolated dates and real gaps', () => {
  const values = [20, 0, 98, 98, 2, 4, null, 10, null, 1];
  const { segments, points } = plotLine(values, 100, '#fff');
  assert.deepEqual(
    segments.map((s) => s.length),
    [81, 1, 1],
  );
  assert.equal(points[6], null);
  for (const { x, y } of segments.flat()) {
    const idx = Math.round(x * 9 * 1e5) / 1e5;
    const from = points[Math.floor(idx)].y,
      to = points[Math.ceil(idx)].y;
    assert.ok(y >= Math.min(from, to) - 1e-6 && y <= Math.max(from, to) + 1e-6);
  }
});
test('unavailable breakdown preserves total; malformed or mixed snapshots fail closed', () => {
  const partial = read({ ...anchor, today: { ...period(80), capabilities: { tokenComponents: false } } });
  assert.equal(partial.today.input, null);
  assert.equal(partial.today.total, 80);
  assert.throws(() => read({ ...anchor, month: period(88) }));
  assert.throws(() => read({ ...anchor, today: { ...period(80), models: { foo: 4 } } }));
  assert.throws(() => read({ ...anchor, today: { ...period(80), cacheReadTokens: 90 } }));
});
