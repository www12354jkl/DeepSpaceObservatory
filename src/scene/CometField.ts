import type { WorldKey } from '@/config/worlds';

export type CometKind = 'meteor' | 'comet';

interface CometPalette {
  core: string;
  ionRgb: [number, number, number];
  dustRgb: [number, number, number];
}

interface ActiveComet {
  kind: CometKind;
  startTime: number;
  durationMs: number;
  x0: number;
  y0: number;
  cx: number;
  cy: number;
  x1: number;
  y1: number;
  tailLength: number;
  peakOpacity: number;
  coreRadius: number;
  comaRadius: number;
  dustSpreadRad: number;
  palette: CometPalette;
  abortedAt: number | null;
}

const PALETTES: Record<WorldKey, CometPalette> = {
  earth: {
    core: '#f5fbff',
    ionRgb: [158, 218, 255],
    dustRgb: [222, 238, 255],
  },
  moon: {
    core: '#f8fbff',
    ionRgb: [204, 220, 242],
    dustRgb: [232, 240, 250],
  },
  mars: {
    core: '#fff8f2',
    ionRgb: [255, 198, 164],
    dustRgb: [255, 232, 212],
  },
  saturn: {
    core: '#fffbf2',
    ionRgb: [238, 214, 156],
    dustRgb: [248, 236, 206],
  },
  uranus: {
    core: '#f0ffff',
    ionRgb: [145, 218, 222],
    dustRgb: [206, 239, 238],
  },
};

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function rgba([r, g, b]: [number, number, number], a: number): string {
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, a)).toFixed(4)})`;
}

function evalQuad(p0: number, c: number, p1: number, t: number): number {
  const mt = 1 - t;
  return mt * mt * p0 + 2 * mt * t * c + t * t * p1;
}

function evalQuadDeriv(p0: number, c: number, p1: number, t: number): number {
  return 2 * (1 - t) * (c - p0) + 2 * t * (p1 - c);
}

/**
 * 轻量深空彗星 / 流星场：
 * - 平时完全休眠（零常驻 RAF 开销），随机间隔唤醒；
 * - 约 75% 纤细掠空流星 + 25% 缓慢柔和深空大彗星（含彗发、离子尾与极淡尘埃尾）；
 * - 飞行跃迁、打开星图、页面切后台或开启减弱动态时自动礼让暂停。
 */
export class CometField {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private ratio = 1;

  private world: WorldKey = 'earth';
  private paused = false;
  private reducedMotion = false;
  private disposed = false;

  private active: ActiveComet | null = null;
  private timerId: number | null = null;
  private rafId: number | null = null;
  private hasGreeted = false;

  constructor(
    canvas: HTMLCanvasElement,
    initialWorld: WorldKey,
    reducedMotion: boolean,
    initialPaused = false,
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize 2D context for CometField');
    }
    this.ctx = ctx;
    this.world = initialWorld;
    this.reducedMotion = reducedMotion;
    this.paused = initialPaused;
    this.resize(window.innerWidth, window.innerHeight);
    if (!this.paused) this.scheduleNext();
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.width = width;
    this.height = height;
    this.ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(width * this.ratio);
    this.canvas.height = Math.round(height * this.ratio);
    this.ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    if (!this.active) {
      this.ctx.clearRect(0, 0, this.width + 1, this.height + 1);
    }
  }

  setWorld(world: WorldKey): void {
    this.world = world;
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    if (paused) {
      this.clearTimer();
      if (this.active && this.active.abortedAt === null) {
        this.active.abortedAt = performance.now();
      }
    } else if (!this.disposed && !this.reducedMotion && !this.active) {
      this.scheduleNext();
    }
  }

  setReducedMotion(reduced: boolean): void {
    if (this.reducedMotion === reduced) return;
    this.reducedMotion = reduced;
    if (reduced) {
      this.clearTimer();
      this.stopRaf();
      this.active = null;
      this.ctx.clearRect(0, 0, this.width + 1, this.height + 1);
    } else if (!this.disposed && !this.paused && !this.active) {
      this.scheduleNext();
    }
  }

  spawn(forceKind?: CometKind): void {
    if (this.disposed || this.reducedMotion || this.paused) return;
    if (this.width <= 0 || this.height <= 0) return;

    this.clearTimer();
    const kind: CometKind = forceKind ?? (Math.random() < 0.25 ? 'comet' : 'meteor');
    const isComet = kind === 'comet';
    const compact = this.width <= 760;
    const minDim = Math.min(this.width, this.height);

    // 桌面端把起终点锚定在上方开放深空与星球左上地平线之间，避免整段躲在右侧星球背面；
    // 右向左时恰好从星球背后优雅探出，左向右时横掠天区或没入星球边缘
    const fromRight = Math.random() < 0.55;
    const x0 = compact
      ? this.width * (fromRight ? rand(0.56, 0.90) : rand(0.08, 0.42))
      : this.width * (fromRight ? rand(0.52, 0.64) : rand(0.14, 0.36));
    const y0 = compact
      ? this.height * rand(0.06, 0.24)
      : this.height * (isComet ? rand(0.08, 0.24) : rand(0.06, 0.28));

    const angleDeg = isComet ? rand(13, 24) : rand(16, 32);
    const angleRad = (angleDeg * Math.PI) / 180;
    const dirX = fromRight ? -1 : 1;
    const distance = minDim * (isComet ? rand(0.18, 0.27) : rand(0.24, 0.38));

    const x1 = x0 + Math.cos(angleRad) * distance * dirX;
    const y1 = y0 + Math.sin(angleRad) * distance;

    // 极轻的天文弧度弯曲，避免死板直线
    const midX = (x0 + x1) * 0.5;
    const midY = (y0 + y1) * 0.5;
    const curveOffset = distance * (isComet ? rand(0.04, 0.08) : rand(0.02, 0.05));
    const cx = midX - Math.sin(angleRad) * curveOffset * dirX;
    const cy = midY - Math.cos(angleRad) * curveOffset;

    this.active = {
      kind,
      startTime: performance.now(),
      durationMs: isComet ? rand(3900, 5400) : rand(1050, 1550),
      x0,
      y0,
      cx,
      cy,
      x1,
      y1,
      tailLength: isComet
        ? Math.min(220, Math.max(120, minDim * rand(0.18, 0.25)))
        : Math.min(165, Math.max(85, minDim * rand(0.13, 0.20))),
      peakOpacity: isComet ? rand(0.56, 0.70) : rand(0.62, 0.78),
      coreRadius: isComet ? rand(1.6, 2.1) : rand(1.15, 1.55),
      comaRadius: isComet ? rand(13, 19) : rand(5.5, 8.5),
      dustSpreadRad: (rand(4.2, 6.2) * Math.PI) / 180 * (fromRight ? 1 : -1),
      palette: PALETTES[this.world],
      abortedAt: null,
    };

    this.startRaf();
  }

  private scheduleNext(): void {
    if (this.disposed || this.reducedMotion || this.paused) return;
    this.clearTimer();
    const delayMs = !this.hasGreeted ? rand(5500, 8500) : rand(14000, 26000);
    this.timerId = window.setTimeout(() => {
      this.timerId = null;
      this.hasGreeted = true;
      this.spawn();
    }, delayMs);
  }

  private clearTimer(): void {
    if (this.timerId !== null) {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
  }

  private startRaf(): void {
    if (this.rafId !== null) return;
    this.rafId = window.requestAnimationFrame(this.tick);
  }

  private stopRaf(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private tick = (now: number): void => {
    this.rafId = null;
    if (this.disposed || this.reducedMotion) {
      this.active = null;
      this.ctx.clearRect(0, 0, this.width + 1, this.height + 1);
      return;
    }

    const comet = this.active;
    if (!comet) return;

    const rawProgress = (now - comet.startTime) / comet.durationMs;
    const abortFade =
      comet.abortedAt !== null ? Math.max(0, 1 - (now - comet.abortedAt) / 260) : 1;

    if (rawProgress >= 1 || abortFade <= 0.001) {
      this.active = null;
      this.ctx.clearRect(0, 0, this.width + 1, this.height + 1);
      if (!this.paused) this.scheduleNext();
      return;
    }

    const p = Math.max(0, Math.min(1, rawProgress));
    // 流星略带燃烧减速感；深空大彗星更匀速从容
    const motionT =
      comet.kind === 'meteor'
        ? 1 - Math.pow(1 - p, 1.38)
        : p * 0.82 + (1 - Math.pow(1 - p, 1.18)) * 0.18;

    const x = evalQuad(comet.x0, comet.cx, comet.x1, motionT);
    const y = evalQuad(comet.y0, comet.cy, comet.y1, motionT);
    const vx = evalQuadDeriv(comet.x0, comet.cx, comet.x1, motionT);
    const vy = evalQuadDeriv(comet.y0, comet.cy, comet.y1, motionT);
    const vLen = Math.hypot(vx, vy) || 1;
    // 尾迹反方向单位向量
    const bx = -vx / vLen;
    const by = -vy / vLen;

    let envelope: number;
    if (comet.kind === 'meteor') {
      const fadeIn = Math.min(1, p / 0.16);
      const fadeOut = Math.pow(Math.max(0, 1 - Math.max(0, p - 0.34) / 0.66), 1.45);
      envelope = fadeIn * fadeOut;
    } else {
      envelope = Math.pow(Math.sin(Math.PI * p), 1.2);
    }

    const alpha = comet.peakOpacity * envelope * abortFade;
    this.ctx.clearRect(0, 0, this.width + 1, this.height + 1);

    if (alpha > 0.004) {
      this.drawComet(comet, x, y, bx, by, alpha, p);
    }

    this.rafId = window.requestAnimationFrame(this.tick);
  };

  private drawComet(
    comet: ActiveComet,
    x: number,
    y: number,
    bx: number,
    by: number,
    alpha: number,
    progress: number,
  ): void {
    const ctx = this.ctx;
    const { ionRgb, dustRgb, core } = comet.palette;
    const isComet = comet.kind === 'comet';

    // 尾迹长度随出现与消散自然伸展/收拢
    const lengthScale = isComet
      ? 0.55 + 0.45 * Math.sin(Math.PI * progress)
      : 0.45 + 0.55 * Math.min(1, progress / 0.25) * (1 - progress * 0.35);
    const tailLen = comet.tailLength * lengthScale;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';

    const drawSoftPlume = (
      endX: number,
      endY: number,
      rgb: [number, number, number],
      baseAlpha: number,
      passes: readonly [number, number][],
    ) => {
      for (const [lineWidth, weight] of passes) {
        const g = ctx.createLinearGradient(x, y, endX, endY);
        g.addColorStop(0, rgba(rgb, baseAlpha * weight));
        g.addColorStop(0.32, rgba(rgb, baseAlpha * weight * 0.48));
        g.addColorStop(0.72, rgba(rgb, baseAlpha * weight * 0.12));
        g.addColorStop(1, rgba(rgb, 0));
        ctx.strokeStyle = g;
        ctx.lineWidth = lineWidth;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(endX, endY);
        ctx.stroke();
      }
    };

    // 1. 慢速深空大彗星独有的偏角尘埃尾（多层柔光羽化，无硬边）
    if (isComet) {
      const cosS = Math.cos(comet.dustSpreadRad);
      const sinS = Math.sin(comet.dustSpreadRad);
      const dbx = bx * cosS - by * sinS;
      const dby = bx * sinS + by * cosS;
      const dustLen = tailLen * 0.68;
      drawSoftPlume(x + dbx * dustLen, y + dby * dustLen, dustRgb, alpha, [
        [11, 0.08],
        [6.5, 0.14],
        [3.2, 0.22],
      ]);
    }

    // 2. 主离子尾（柔和外晕 + 锐利细光丝脊线）
    const txEnd = x + bx * tailLen;
    const tyEnd = y + by * tailLen;

    if (isComet) {
      drawSoftPlume(txEnd, tyEnd, ionRgb, alpha, [
        [8.5, 0.12],
        [4.5, 0.24],
        [2.2, 0.4],
      ]);
    } else {
      // 掠空流星加一层极淡银青柔晕，让细线更有大气发光感
      drawSoftPlume(txEnd, tyEnd, ionRgb, alpha, [[3.6, 0.24]]);
    }

    const spineGrad = ctx.createLinearGradient(x, y, txEnd, tyEnd);
    spineGrad.addColorStop(0, rgba([255, 255, 255], alpha * (isComet ? 0.84 : 0.94)));
    spineGrad.addColorStop(0.18, rgba(ionRgb, alpha * (isComet ? 0.64 : 0.74)));
    spineGrad.addColorStop(0.58, rgba(ionRgb, alpha * 0.18));
    spineGrad.addColorStop(1, rgba(ionRgb, 0));

    ctx.strokeStyle = spineGrad;
    ctx.lineWidth = isComet ? 1.45 : 1.3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(txEnd, tyEnd);
    ctx.stroke();

    // 3. 彗发晕轮（Coma）
    const comaGrad = ctx.createRadialGradient(x, y, 0, x, y, comet.comaRadius);
    comaGrad.addColorStop(0, rgba([255, 255, 255], alpha * (isComet ? 0.75 : 0.68)));
    comaGrad.addColorStop(0.28, rgba(ionRgb, alpha * (isComet ? 0.36 : 0.28)));
    comaGrad.addColorStop(1, rgba(ionRgb, 0));

    ctx.fillStyle = comaGrad;
    ctx.beginPath();
    ctx.arc(x, y, comet.comaRadius, 0, Math.PI * 2);
    ctx.fill();

    // 4. 针尖亮核
    ctx.fillStyle = core;
    ctx.globalAlpha = Math.min(1, alpha * 1.15);
    ctx.beginPath();
    ctx.arc(x, y, comet.coreRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  dispose(): void {
    this.disposed = true;
    this.clearTimer();
    this.stopRaf();
    this.active = null;
    this.ctx.clearRect(0, 0, this.width + 1, this.height + 1);
  }
}
