// Ratios in the same plot rectangle for the WebGL pass, HTML cursor and SVG fallback.
export interface PlotPoint {
  x: number;
  y: number;
}
export interface PlotLine {
  color: string;
  points: (PlotPoint | null)[];
  segments: PlotPoint[][];
}
export interface PlotFrame {
  x: number;
  y: number;
  width: number;
  height: number;
  key: string;
  lines: PlotLine[];
  active: number;
}

export function plotLine(values: (number | null)[], ceiling: number, color: string): PlotLine {
  const points = values.map((v, i) => (v === null ? null : { x: i / (values.length - 1), y: 1 - v / ceiling }));
  const segments: PlotPoint[][] = [];
  let run: PlotPoint[] = [];
  for (const pt of points) {
    if (!pt) {
      run = [];
      continue;
    }
    if (!run.length) segments.push(run);
    run.push(pt);
  }
  return { color, points, segments: segments.map(interpolate) };
}

// Harmonic-mean tangents preserve peaks and plateaux on evenly spaced days.
function interpolate(run: PlotPoint[]) {
  const slopes = run.slice(1).map((p, i) => p.y - run[i].y);
  const tangent = (i: number) => {
    const a = slopes[i - 1],
      b = slopes[i];
    if (!i) return b;
    if (i === slopes.length) return a;
    return a * b > 0 ? (2 * a * b) / (a + b) : 0;
  };
  const samples = [run[0]];
  for (let i = 0; i < slopes.length; i++) {
    const a = run[i],
      b = run[i + 1];
    for (let j = 1; j <= 16; j++) {
      const t = j / 16,
        u = 1 - t;
      samples.push({
        x: a.x * u + b.x * t,
        y: a.y + slopes[i] * t * t * (3 - 2 * t) + t * u * (u * tangent(i) - t * tangent(i + 1)),
      });
    }
  }
  return samples;
}
