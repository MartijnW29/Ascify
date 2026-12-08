// Startup animations for the ASCIFY logo. Each one draws a frame for progress p (0..1)
// and time T (seconds since start). The logo is a 5-row block font on a 41x11 grid.

export const W = 41;
export const H = 11;
export const DURATION = 1.0;

const OX = 4;
const OY = 3;

export interface Colors {
  bg: string;
  accent: string;
  accent2: string;
  live: string;
}

export interface Ctx {
  ctx: CanvasRenderingContext2D;
  cw: number;
  ch: number;
  c: Colors;
  put(x: number, y: number, ch: string, col: string, a?: number, glow?: number): void;
  rect(x: number, y: number, w: number, h: number, col: string, a?: number, glow?: number): void;
}

type Anim = (g: Ctx, p: number, T: number) => void;

const FONT: Record<string, string[]> = {
  A: [' ███ ', '█   █', '█████', '█   █', '█   █'],
  S: [' ████', '█    ', ' ███ ', '    █', '████ '],
  C: [' ████', '█    ', '█    ', '█    ', ' ████'],
  I: ['███', ' █ ', ' █ ', ' █ ', '███'],
  F: ['█████', '█    ', '████ ', '█    ', '█    '],
  Y: ['█   █', ' █ █ ', '  █  ', '  █  ', '  █  ']
};

interface Cell {
  x: number;
  y: number;
}
const cells: Cell[] = [];
const letters: { x0: number; w: number; cells: Cell[] }[] = [];
{
  let x0 = OX;
  for (const L of 'ASCIFY') {
    const g = FONT[L];
    const w = g[0].length;
    const lc: Cell[] = [];
    g.forEach((row, y) =>
      [...row].forEach((c, x) => {
        if (c !== ' ') {
          const o = { x: x0 + x, y: OY + y };
          cells.push(o);
          lc.push(o);
        }
      })
    );
    letters.push({ x0, w, cells: lc });
    x0 += w + 1;
  }
}
const LOGO = new Set(cells.map((c) => c.x + ',' + c.y));

const hash = (a: number, b = 0, c = 0) => {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const eo = (p: number) => 1 - Math.pow(1 - p, 3);
const eio = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const back = (q: number) => 1 + 2.70158 * Math.pow(q - 1, 3) + 1.70158 * Math.pow(q - 1, 2);
const bounce = (q: number) => {
  const n = 7.5625;
  const d = 2.75;
  if (q < 1 / d) return n * q * q;
  if (q < 2 / d) return n * (q -= 1.5 / d) * q + 0.75;
  if (q < 2.5 / d) return n * (q -= 2.25 / d) * q + 0.9375;
  return n * (q -= 2.625 / d) * q + 0.984375;
};
const RAMP = ' .:-=+*#%▓█';
const NOISE = '!#$%&*+=?@ABCDEFGHKXZ<>/\\|01';
const rch = (x: number, y: number, T: number) =>
  NOISE[Math.floor(hash(x, y, Math.floor(T * 24)) * NOISE.length)];
const solid = (g: Ctx, a = 1, col = g.c.accent, gl = 0.4) => {
  for (const c of cells) g.put(c.x, c.y, '█', col, a, gl);
};
const flash = (g: Ctx, T: number) => {
  const f = 1 - (T - DURATION) / 0.18;
  if (T >= DURATION && f > 0) solid(g, f, g.c.accent2, 1.2);
};
const SEEDS = [0, 1, 2, 3, 4].map((i) => cells[Math.floor(hash(i, 19) * cells.length)]);
const TRACE = letters.map((L) => {
  const cx = L.x0 + (L.w - 1) / 2;
  const cy = OY + 2;
  const f = (c: Cell) => (Math.atan2(c.y - cy, (c.x - cx) * 0.6) + Math.PI / 2 + Math.PI * 4) % (Math.PI * 2);
  return [...L.cells].sort((a, b) => f(a) - f(b));
});
const BOOT = ['> ascify 0.1', '> gpu ........ ok', '> glyphs ..... ok', '> camera ..... ok'];

export const ANIMS: Record<string, Anim> = {
  decrypt(g, p, T) {
    for (const c of cells) {
      const s = ((c.x - OX) / 33) * 0.75 + hash(c.x, c.y, 1) * 0.15;
      if (p >= s) g.put(c.x, c.y, '█', g.c.accent, 1, 0.4);
      else g.put(c.x, c.y, rch(c.x, c.y, T), g.c.accent2, 0.75, 0.3);
    }
    flash(g, T);
  },
  scanline(g, p, T) {
    const L = eo(p) * (H + 1) - 0.5;
    for (const c of cells) {
      if (c.y + 1 <= L) g.put(c.x, c.y, '█', g.c.accent, 1, 0.4);
      else if (c.y < L) g.put(c.x, c.y, '▓', g.c.accent2, 1, 0.6);
    }
    if (p < 1) for (let x = 0; x < W; x++) g.put(x, L - 0.5, '─', g.c.accent2, 0.6 + 0.4 * Math.sin(x * 0.7 + T * 30), 0.8);
  },
  density(g, p) {
    for (const c of cells) {
      const q = clamp(eo(p) * 1.15 - hash(c.x, c.y, 3) * 0.15);
      g.put(c.x, c.y, RAMP[Math.round(q * (RAMP.length - 1))], q < 1 ? g.c.accent2 : g.c.accent, 0.6 + 0.4 * q, q * 0.5);
    }
  },
  typing(g, p, T) {
    const n = Math.floor(clamp(p / 0.9) * 6);
    letters.slice(0, n).forEach((L) => L.cells.forEach((c) => g.put(c.x, c.y, '█', g.c.accent, 1, 0.4)));
    const cx = n < 6 ? letters[n].x0 : letters[5].x0 + letters[5].w + 1;
    if (p < 1 || Math.floor(T * 3) % 2 === 0) for (let y = OY; y < OY + 5; y++) g.put(cx, y, '▌', g.c.accent2, 0.9, 0.6);
  },
  rain(g, p, T) {
    for (let x = OX; x < OX + 33; x++) {
      const hd = (p * 1.5 - hash(x, 5) * 0.5) * (H + 3) - 1;
      for (let k = 0; k < 6; k++) {
        const y = Math.floor(hd) - k;
        if (y >= 0 && y < H) g.put(x, y, rch(x, y, T), k ? g.c.accent : g.c.accent2, (1 - k / 6) * (1 - Math.pow(p, 4)), k ? 0 : 0.6);
      }
      for (let y = OY; y < OY + 5; y++) if (LOGO.has(x + ',' + y) && y <= hd) g.put(x, y, '█', g.c.accent, 1, 0.4);
    }
  },
  ripple(g, p) {
    const cx = W / 2 - 0.5;
    const cy = H / 2 - 0.5;
    const R = eo(p) * 15;
    const d = (x: number, y: number) => Math.hypot((x - cx) * 0.6, y - cy);
    if (p < 1)
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++)
          if (Math.abs(d(x, y) - R) < 0.6) g.put(x, y, hash(x, y, 6) < 0.5 ? 'o' : '·', g.c.accent2, 1 - p, 0.6);
    for (const c of cells) if (d(c.x, c.y) < R - 1.2) g.put(c.x, c.y, '█', g.c.accent, 1, 0.4);
  },
  glitch(g, p, T) {
    const k = Math.pow(1 - p, 2);
    const fr = Math.floor(T * 18);
    if (p < 0.4 && hash(fr, 11) < 0.25) return;
    for (const c of cells) {
      const off = Math.round((hash(c.y, fr, 7) - 0.5) * 10 * k);
      const ch = hash(c.x, c.y, fr) < k * 0.9 ? '▒' : '█';
      if (k > 0.01) {
        g.put(c.x + off - 1, c.y, ch, g.c.live, 0.6 * k, 0);
        g.put(c.x + off + 1, c.y, ch, '#3df2ff', 0.6 * k, 0);
      }
      g.put(c.x + off, c.y, ch, g.c.accent, 1, 0.4);
    }
    if (k > 0.02)
      for (let i = 0; i < 6; i++) {
        const y = Math.floor(hash(i, fr, 8) * H);
        const x = Math.floor(hash(i, fr, 9) * W);
        const w = 2 + Math.floor(hash(i, fr, 10) * 8);
        for (let j = 0; j < w; j++) g.put(x + j, y, '▀', g.c.accent2, 0.5 * k, 0);
      }
  },
  converge(g, p) {
    for (const c of cells) {
      const sx = hash(c.x, c.y, 12) * W;
      const sy = hash(c.x, c.y, 13) * H;
      const q = eio(clamp(p * 1.3 - hash(c.x, c.y, 14) * 0.3));
      const ch = q >= 1 ? '█' : q > 0.7 ? '#' : q > 0.35 ? '+' : '·';
      g.put(sx + (c.x - sx) * q, sy + (c.y - sy) * q, ch, q < 1 ? g.c.accent2 : g.c.accent, 0.4 + 0.6 * q, 0.4);
    }
  },
  dissolve(g, p) {
    const q = eo(p) * 1.08;
    for (const c of cells) {
      const h = hash(c.x, c.y, 15);
      if (h < q - 0.08) g.put(c.x, c.y, '█', g.c.accent, 1, 0.4);
      else if (h < q) g.put(c.x, c.y, '▓', g.c.accent2, 1, 0.9);
    }
  },
  diagonal(g, p) {
    const f = eo(p) * 45;
    for (const c of cells) {
      const v = clamp((f - (c.x - OX) - (c.y - OY) * 1.5) / 6);
      if (v > 0) g.put(c.x, c.y, RAMP[Math.round(v * (RAMP.length - 1))], v < 1 ? g.c.accent2 : g.c.accent, 1, v * 0.5);
    }
  },
  boot(g, p, T) {
    let n = Math.floor(clamp(p / 0.6) * BOOT.join('').length);
    const fd = 1 - clamp((p - 0.6) / 0.1);
    if (fd > 0)
      BOOT.forEach((l, r) => {
        const k = Math.min(l.length, Math.max(0, n));
        n -= l.length;
        for (let i = 0; i < k; i++)
          g.put(2 + i, 2 + r * 2, l[i], l.endsWith('ok') && i >= l.length - 2 ? g.c.accent : g.c.accent2, 0.85 * fd, 0);
      });
    if (p >= 0.65) solid(g, clamp((p - 0.65) / 0.1));
    flash(g, T);
  },
  trace(g, p) {
    const q = eo(p);
    for (const L of TRACE) {
      const n = q * L.length;
      L.forEach((c, i) => {
        if (i < n - 1) g.put(c.x, c.y, '█', g.c.accent, 1, 0.4);
        else if (i < n) g.put(c.x, c.y, '█', g.c.accent2, 1, 1.2);
      });
    }
  },
  neon(g, p, T) {
    const fr = Math.floor(T * 22);
    letters.forEach((L, i) => {
      const s = clamp(p * 1.25 - i * 0.05);
      const on = s < 0.1 ? 0 : s < 0.9 ? (hash(i, fr, 16) < s * 1.1 ? 1 : 0) : 1;
      for (const c of L.cells) g.put(c.x, c.y, '█', g.c.accent, on ? 1 : 0.08, on ? 1 : 0);
    });
  },
  flip(g, p) {
    letters.forEach((L, i) => {
      const q = clamp((p - i * 0.08) / 0.5);
      if (q <= 0) return;
      const s = back(q);
      const cy = OY + 2.5;
      for (const c of L.cells) g.rect(c.x, cy + (c.y + 0.5 - cy) * s - s / 2, 1, s, q < 1 ? g.c.accent2 : g.c.accent, 1, 0.4);
    });
  },
  wave(g, p, T) {
    const k = 1 - eo(p);
    for (const c of cells)
      g.put(c.x, c.y + Math.sin(c.x * 0.55 - T * 9) * 3 * k, '█', k > 0.05 ? g.c.accent2 : g.c.accent, clamp(p * 4), 0.4);
  },
  zoom(g, p, T) {
    const s = 1 + 5 * (1 - eo(p));
    const { ctx } = g;
    const cx = (W / 2) * g.cw;
    const cy = (H / 2) * g.ch;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(s, s);
    ctx.translate(-cx, -cy);
    solid(g, clamp(p * 1.5));
    ctx.restore();
    flash(g, T);
  },
  binary(g, p, T) {
    const fr = Math.floor(T * 14);
    const bgA = 0.18 * (1 - eo(p));
    if (bgA > 0.01)
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++)
          if (!LOGO.has(x + ',' + y)) g.put(x, y, hash(x, y, fr) < 0.5 ? '0' : '1', g.c.accent, bgA, 0);
    for (const c of cells) {
      const s = hash(c.x, c.y, 17) * 0.5 + ((c.x - OX) / 33) * 0.4;
      if (p >= s) g.put(c.x, c.y, '█', g.c.accent, 1, 0.4);
      else g.put(c.x, c.y, hash(c.x, c.y, fr) < 0.5 ? '0' : '1', g.c.accent2, 0.9, 0.3);
    }
  },
  radar(g, p) {
    const cx = W / 2 - 0.5;
    const cy = H / 2 - 0.5;
    const Am = eo(p) * Math.PI * 2.04;
    const ang = (x: number, y: number) => (Math.atan2(y - cy, (x - cx) * 0.6) + Math.PI / 2 + Math.PI * 4) % (Math.PI * 2);
    if (p < 1)
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const d = Am - ang(x, y);
          if (d >= 0 && d < 0.5) g.put(x, y, '·', g.c.accent2, (1 - d / 0.5) * 0.8, 0);
        }
    for (const c of cells) {
      const d = Am - ang(c.x, c.y);
      if (d >= 0) g.put(c.x, c.y, '█', d < 0.3 ? g.c.accent2 : g.c.accent, 1, d < 0.3 ? 1 : 0.4);
    }
  },
  frost(g, p) {
    const f = eo(p) * 22;
    const dist = (x: number, y: number) => Math.min(...SEEDS.map((s) => Math.hypot((x - s.x) * 0.6, y - s.y)));
    if (p < 1)
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++)
          if (!LOGO.has(x + ',' + y) && Math.abs(dist(x, y) - f) < 0.7 && hash(x, y, 21) < 0.35)
            g.put(x, y, '·', g.c.accent2, 0.5, 0);
    for (const c of cells) {
      const d = dist(c.x, c.y);
      if (d < f - 1.5) g.put(c.x, c.y, '█', g.c.accent, 1, 0.4);
      else if (d < f) g.put(c.x, c.y, '*+·'[Math.floor(hash(c.x, c.y, 20) * 3)], g.c.accent2, 1, 0.8);
    }
  },
  heartbeat(g, p, T) {
    const hd = p * (W + 4) - 2;
    const my = OY + 2;
    if (p < 1) {
      for (let x = 0; x < W; x++) if (x < hd) g.put(x, my, '─', g.c.live, clamp(1 - (hd - x) / 12) * 0.8, 0);
      for (let y = my - 3; y <= my + 2; y++) g.put(hd, y, '│', g.c.live, 1, 1);
    }
    const col = p < 0.85 ? g.c.live : g.c.accent;
    for (const c of cells) if (c.x < hd - 1) g.put(c.x, c.y, '█', col, 1, 0.5);
    flash(g, T);
  },
  bounce(g, p) {
    letters.forEach((L, i) => {
      const q = clamp((p - i * 0.07) / 0.6);
      if (q <= 0) return;
      const off = -(1 - bounce(q)) * (OY + 6);
      for (const c of L.cells) g.put(c.x, c.y + off, '█', g.c.accent, 1, 0.4);
    });
  }
};

export type AnimId = keyof typeof ANIMS;

/** Draw one frame of animation `id` at time T (seconds) on a canvas sized to the grid. */
export function drawFrame(canvas: HTMLCanvasElement, id: string, T: number, c: Colors) {
  const ctx = canvas.getContext('2d')!;
  const cw = canvas.width / W;
  const ch = canvas.height / H;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.shadowBlur = 0;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = `500 ${ch * 0.95}px 'IBM Plex Mono', Consolas, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const g: Ctx = {
    ctx,
    cw,
    ch,
    c,
    put(x, y, s, col, a = 1, gl = 0) {
      if (a <= 0) return;
      ctx.globalAlpha = Math.min(1, a);
      ctx.fillStyle = col;
      ctx.shadowColor = col;
      ctx.shadowBlur = gl * ch * 0.7;
      if (s === '█') ctx.fillRect(x * cw, y * ch, cw + 0.5, ch + 0.5);
      else ctx.fillText(s, (x + 0.5) * cw, (y + 0.5) * ch);
    },
    rect(x, y, w, h, col, a = 1, gl = 0) {
      ctx.globalAlpha = a;
      ctx.fillStyle = col;
      ctx.shadowColor = col;
      ctx.shadowBlur = gl * ch * 0.7;
      ctx.fillRect(x * cw, y * ch, w * cw + 0.5, h * ch + 0.5);
    }
  };
  (ANIMS[id] ?? ANIMS.decrypt)(g, clamp(T / DURATION), T);
}
