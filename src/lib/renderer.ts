/**
 * WebGL2 ASCII renderer.
 * The source (camera, video or image) is a texture. A fragment shader splits the
 * screen into a grid of character cells, measures the brightness of each cell and
 * draws the matching glyph from a pre-rendered glyph atlas. A blurred copy of the
 * atlas gives the neon glow at no extra render pass.
 */

export type ColorModeId = 0 | 1 | 2 | 3; // theme, original, single, gradient

export interface RenderOptions {
  columns: number;
  brightness: number;
  contrast: number;
  gamma: number;
  glow: number;
  invert: boolean;
  mirror: boolean;
  textMode: boolean;
  /** Glyphs stretched to fill the whole cell: no gaps between characters. */
  fill: boolean;
  colorMode: ColorModeId;
  fg: string;
  fg2: string;
  bg: string;
}

export type Drawable = HTMLVideoElement | HTMLImageElement | ImageBitmap | HTMLCanvasElement;

export function drawableSize(el: Drawable): { w: number; h: number } {
  if (el instanceof HTMLVideoElement) return { w: el.videoWidth, h: el.videoHeight };
  if (el instanceof HTMLImageElement) return { w: el.naturalWidth, h: el.naturalHeight };
  return { w: el.width, h: el.height };
}

const VERT = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
precision highp usampler2D;
precision highp sampler2DArray;
uniform sampler2D uSrc;
uniform sampler2DArray uAtlas;
uniform sampler2DArray uGlowAtlas;
uniform usampler2D uIdx;
uniform vec2 uGrid;
uniform float uLod;
uniform float uN;
uniform float uBright, uContrast, uGamma, uGlow;
uniform bool uInvert, uMirror, uTextMode;
uniform int uColorMode;
uniform vec3 uFg, uFg2, uBg;
in vec2 vUv;
out vec4 outColor;

float tone(float raw) {
  float l = clamp((raw - 0.5) * uContrast + 0.5 + uBright, 0.0, 1.0);
  l = pow(l, 1.0 / uGamma);
  return uInvert ? 1.0 - l : l;
}

void main() {
  vec2 g = vUv * uGrid;
  vec2 cell = min(floor(g), uGrid - 1.0);
  vec2 local = fract(g);
  vec2 suv = (cell + 0.5) / uGrid;
  if (uMirror) suv.x = 1.0 - suv.x;

  vec2 q = 0.25 / uGrid;
  vec3 c = texture(uSrc, suv + vec2(-q.x, -q.y)).rgb
         + texture(uSrc, suv + vec2( q.x, -q.y)).rgb
         + texture(uSrc, suv + vec2(-q.x,  q.y)).rgb
         + texture(uSrc, suv + vec2( q.x,  q.y)).rgb;
  c *= 0.25;

  float raw = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float l = tone(raw);

  float idx;
  float intensity = 1.0;
  if (uTextMode) {
    idx = float(texelFetch(uIdx, ivec2(cell), 0).r);
    intensity = smoothstep(0.06, 0.9, l);
  } else {
    idx = floor(l * (uN - 1.0) + 0.5);
  }
  // Explicit level: the cell edges would make automatic mip selection jump.
  float ink = textureLod(uAtlas, vec3(local, idx), uLod).a;
  float halo = textureLod(uGlowAtlas, vec3(local, idx), uLod).a;

  vec3 col;
  if (uColorMode == 0) col = mix(uFg, uFg2, l);
  else if (uColorMode == 1) col = clamp(c * (max(l, 0.02) / max(raw, 0.02)), 0.0, 1.0);
  else if (uColorMode == 2) col = uFg;
  else col = mix(uFg, uFg2, suv.x);

  // Blend toward the glyph color, so dark ink also shows on a light background.
  vec3 o = mix(uBg, col, clamp(ink * intensity, 0.0, 1.0)) + (col - uBg) * halo * uGlow * intensity * 0.9;
  outColor = vec4(clamp(o, 0.0, 1.0), 1.0);
}`;

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/./g, (x) => x + x) : h.slice(0, 6), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** Ink coverage of each character, used to sort custom sets from dark to bright. */
export function sortByDensity(chars: string, fontCss: string): string {
  const list = [...new Set([...chars])];
  const cv = document.createElement('canvas');
  cv.width = cv.height = 48;
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  ctx.font = `40px ${fontCss}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  const score = (ch: string) => {
    ctx.clearRect(0, 0, 48, 48);
    ctx.fillText(ch, 24, 26);
    const d = ctx.getImageData(0, 0, 48, 48).data;
    let s = 0;
    for (let i = 3; i < d.length; i += 4) s += d[i];
    return s;
  };
  return list
    .map((ch) => [ch, score(ch)] as const)
    .sort((a, b) => a[1] - b[1])
    .map((x) => x[0])
    .join('');
}

export class AsciiRenderer {
  readonly canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private srcTex: WebGLTexture;
  private atlasTex: WebGLTexture;
  private glowTex: WebGLTexture;
  private idxTex: WebGLTexture;

  private glyphs = ' ';
  private fontCss = 'monospace';
  private fill = false;
  /** Pixel size of one glyph in the atlas. */
  private glyphPx = { w: 1, h: 1 };
  private cellAspect = 0.6; // width / height of one character cell
  private glyphIndex = new Map<string, number>();
  private text = '';
  private idxKey = '';

  grid = { cols: 1, rows: 1 };
  /** Pixel size of the character grid in the last render (the canvas minus letterboxing). */
  view = { w: 0, h: 0 };
  private srcSize = { w: 0, h: 0 };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    this.prog = this.link();
    gl.useProgram(this.prog);
    for (const n of [
      'uSrc', 'uAtlas', 'uGlowAtlas', 'uIdx', 'uGrid', 'uLod', 'uN', 'uBright', 'uContrast',
      'uGamma', 'uGlow', 'uInvert', 'uMirror', 'uTextMode', 'uColorMode', 'uFg', 'uFg2',
      'uBg'
    ])
      this.u[n] = gl.getUniformLocation(this.prog, n);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(this.prog, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    this.srcTex = this.tex(gl.LINEAR);
    this.atlasTex = this.arrayTex();
    this.glowTex = this.arrayTex();
    this.idxTex = this.tex(gl.NEAREST);
    gl.uniform1i(this.u.uSrc, 0);
    gl.uniform1i(this.u.uAtlas, 1);
    gl.uniform1i(this.u.uGlowAtlas, 2);
    gl.uniform1i(this.u.uIdx, 3);
    this.uploadIdx(new Uint16Array([0]), 1, 1);
  }

  private link(): WebGLProgram {
    const gl = this.gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
    return p;
  }

  private tex(filter: number): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  /** One layer per glyph, with mipmaps: small cells stay smooth instead of flickering. */
  private arrayTex(): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  /** Rebuild the glyph atlas. `chars` are ordered dark to bright (ramp) or are the text's unique chars. */
  setGlyphs(chars: string, fontCss: string, fill = false) {
    const gl = this.gl;
    const maxLayers = gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS) as number;
    const list = [...chars].slice(0, maxLayers);
    if (!list.length) list.push(' ');
    const key = list.join('') + '|' + fontCss + '|' + fill;
    if (key === this.glyphs + '|' + this.fontCss + '|' + this.fill) return;
    this.glyphs = list.join('');
    this.fontCss = fontCss;
    this.fill = fill;
    this.glyphIndex = new Map(list.map((c, i) => [c, i]));

    // Large glyphs: sharp in 4x exports too; mipmaps take care of small cells.
    const fs = 64;
    const probe = document.createElement('canvas').getContext('2d')!;
    probe.font = `${fs}px ${fontCss}`;
    const cw = Math.ceil(probe.measureText('M').width);
    const ch = Math.ceil(fs * 1.25);
    this.cellAspect = cw / ch;
    this.glyphPx = { w: cw, h: ch };

    const ink = document.createElement('canvas');
    ink.width = cw;
    ink.height = ch;
    const ictx = ink.getContext('2d')!;
    const glow = document.createElement('canvas');
    glow.width = cw;
    glow.height = ch;
    const gctx = glow.getContext('2d')!;

    const alloc = (t: WebGLTexture) => {
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
      gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA, cw, ch, list.length, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    };
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.activeTexture(gl.TEXTURE1);
    alloc(this.atlasTex);
    gl.activeTexture(gl.TEXTURE2);
    alloc(this.glowTex);

    // Fill: one scale for all glyphs, from the union of their ink boxes. Letters then touch
    // their neighbours, while a dot stays a dot (no stretched blocks).
    let box = { l: 0, r: cw, t: 0, b: ch };
    if (fill) {
      ictx.font = `${fs}px ${fontCss}`;
      ictx.textAlign = 'left';
      ictx.textBaseline = 'alphabetic';
      let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
      for (const c of list) {
        const m = ictx.measureText(c);
        if (m.actualBoundingBoxLeft + m.actualBoundingBoxRight < 0.5) continue;
        l = Math.min(l, -m.actualBoundingBoxLeft);
        r = Math.max(r, m.actualBoundingBoxRight);
        t = Math.min(t, -m.actualBoundingBoxAscent);
        b = Math.max(b, m.actualBoundingBoxDescent);
      }
      if (r > l && b > t) box = { l, r, t, b };
    }

    list.forEach((c, i) => {
      ictx.setTransform(1, 0, 0, 1, 0, 0);
      ictx.clearRect(0, 0, cw, ch);
      ictx.font = `${fs}px ${fontCss}`;
      ictx.fillStyle = '#fff';
      if (fill) {
        ictx.textAlign = 'left';
        ictx.textBaseline = 'alphabetic';
        const sx = cw / (box.r - box.l);
        const sy = ch / (box.b - box.t);
        ictx.setTransform(sx, 0, 0, sy, -box.l * sx, -box.t * sy);
        ictx.fillText(c, 0, 0);
      } else {
        ictx.textAlign = 'center';
        ictx.textBaseline = 'middle';
        ictx.fillText(c, cw / 2, ch / 2 + fs * 0.04);
      }
      gctx.clearRect(0, 0, cw, ch);
      gctx.filter = 'blur(9px)';
      gctx.drawImage(ink, 0, 0);
      gctx.drawImage(ink, 0, 0);
      gctx.filter = 'none';

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.atlasTex);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, cw, ch, 1, gl.RGBA, gl.UNSIGNED_BYTE, ink);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.glowTex);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, cw, ch, 1, gl.RGBA, gl.UNSIGNED_BYTE, glow);
    });
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.atlasTex);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.glowTex);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    this.idxKey = '';
  }

  /** Text mode: the text is laid out cell by cell over the whole grid, repeating. */
  setText(text: string) {
    this.text = text.replace(/\s+/g, ' ');
    this.idxKey = '';
  }

  private uploadIdx(data: Uint16Array, w: number, h: number) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.idxTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16UI, w, h, 0, gl.RED_INTEGER, gl.UNSIGNED_SHORT, data);
  }

  private ensureIdx() {
    const { cols, rows } = this.grid;
    const key = `${cols}x${rows}|${this.text}|${this.glyphs}`;
    if (key === this.idxKey) return;
    this.idxKey = key;
    const src = [...(this.text || ' ')];
    const data = new Uint16Array(cols * rows);
    for (let i = 0; i < data.length; i++) data[i] = this.glyphIndex.get(src[i % src.length]) ?? 0;
    this.uploadIdx(data, cols, rows);
  }

  /** Upload a new frame. Call every frame for video, once for an image. */
  upload(el: Drawable) {
    const { w, h } = drawableSize(el);
    if (!w || !h) return false;
    this.srcSize = { w, h };
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.srcTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, el);
    return true;
  }

  get hasSource() {
    return this.srcSize.w > 0;
  }

  /** `size` renders at a fixed pixel size (off-screen output) instead of the canvas's CSS size. */
  render(o: RenderOptions, draw = true, size?: { w: number; h: number }) {
    const gl = this.gl;
    const cv = this.canvas;
    const dpr = window.devicePixelRatio || 1;
    const W = size?.w ?? Math.max(1, Math.round(cv.clientWidth * dpr));
    const H = size?.h ?? Math.max(1, Math.round(cv.clientHeight * dpr));
    if (cv.width !== W || cv.height !== H) {
      cv.width = W;
      cv.height = H;
    }

    const bg = hexToRgb(o.bg);
    gl.viewport(0, 0, W, H);
    gl.clearColor(bg[0], bg[1], bg[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!this.hasSource || !draw) {
      this.grid = { cols: 0, rows: 0 };
      return;
    }

    const cols = Math.max(8, Math.round(o.columns));
    const srcAspect = this.srcSize.w / this.srcSize.h;
    const rows = Math.max(4, Math.round((cols / srcAspect) * this.cellAspect));
    this.grid = { cols, rows };

    // Fit the character grid into the canvas, keeping the source's aspect ratio.
    const gridAspect = (cols * this.cellAspect) / rows;
    let vw = W,
      vh = W / gridAspect;
    if (vh > H) {
      vh = H;
      vw = H * gridAspect;
    }
    gl.viewport(Math.round((W - vw) / 2), Math.round((H - vh) / 2), Math.round(vw), Math.round(vh));
    this.view = { w: vw, h: vh };

    if (o.textMode) this.ensureIdx();

    gl.useProgram(this.prog);
    const cellW = vw / cols;
    const cellH = vh / rows;
    gl.uniform2f(this.u.uGrid, cols, rows);
    gl.uniform1f(
      this.u.uLod,
      Math.max(0, Math.log2(Math.max(this.glyphPx.w / cellW, this.glyphPx.h / cellH)))
    );
    gl.uniform1f(this.u.uN, [...this.glyphs].length);
    gl.uniform1f(this.u.uBright, o.brightness);
    gl.uniform1f(this.u.uContrast, o.contrast);
    gl.uniform1f(this.u.uGamma, o.gamma);
    gl.uniform1f(this.u.uGlow, o.glow);
    gl.uniform1i(this.u.uInvert, o.invert ? 1 : 0);
    gl.uniform1i(this.u.uMirror, o.mirror ? 1 : 0);
    gl.uniform1i(this.u.uTextMode, o.textMode ? 1 : 0);
    gl.uniform1i(this.u.uColorMode, o.colorMode);
    gl.uniform3fv(this.u.uFg, hexToRgb(o.fg));
    gl.uniform3fv(this.u.uFg2, hexToRgb(o.fg2));
    gl.uniform3fv(this.u.uBg, bg);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** The last frame as RGBA, bottom row first, written into `dst` from `offset`. */
  readPixels(dst: Uint8Array, offset = 0) {
    const gl = this.gl;
    gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
    gl.readPixels(0, 0, this.canvas.width, this.canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, dst, offset);
  }

  /**
   * The same math as the shader, on the CPU: one character and one color per cell,
   * for text and HTML export. Colors are 0..255 RGB, already scaled by text-mode intensity.
   */
  sampleCells(el: Drawable, o: RenderOptions): Cells {
    const { cols, rows } = this.grid;
    const cv = document.createElement('canvas');
    cv.width = cols;
    cv.height = rows;
    const ctx = cv.getContext('2d', { willReadFrequently: true })!;
    if (o.mirror) {
      ctx.translate(cols, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(el, 0, 0, cols, rows);
    const d = ctx.getImageData(0, 0, cols, rows).data;
    const glyphs = [...this.glyphs];
    const text = [...(this.text || ' ')];
    const fg = hexToRgb(o.fg);
    const fg2 = hexToRgb(o.fg2);
    const bgc = hexToRgb(o.bg);
    const chars: string[] = new Array(cols * rows);
    const colors = new Uint8Array(cols * rows * 3);
    const levels = new Float32Array(cols * rows);
    const smooth = (a: number, b: number, x: number) => {
      const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const k = y * cols + x;
        const i = k * 4;
        const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
        const raw = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        let l = Math.min(1, Math.max(0, (raw - 0.5) * o.contrast + 0.5 + o.brightness));
        l = Math.pow(l, 1 / o.gamma);
        if (o.invert) l = 1 - l;
        levels[k] = l;
        let intensity = 1;
        if (o.textMode) {
          chars[k] = text[k % text.length];
          intensity = smooth(0.06, 0.9, l);
        } else {
          chars[k] = glyphs[Math.round(l * (glyphs.length - 1))];
        }
        let c: [number, number, number];
        const mix = (t: number): [number, number, number] => [
          fg[0] + (fg2[0] - fg[0]) * t,
          fg[1] + (fg2[1] - fg[1]) * t,
          fg[2] + (fg2[2] - fg[2]) * t
        ];
        if (o.colorMode === 0) c = mix(l);
        else if (o.colorMode === 1) {
          const s = Math.max(l, 0.02) / Math.max(raw, 0.02);
          c = [Math.min(1, r * s), Math.min(1, g * s), Math.min(1, b * s)];
        } else if (o.colorMode === 2) c = fg;
        else c = mix((x + 0.5) / cols);
        // Final color on the background, as on screen.
        for (let i = 0; i < 3; i++) colors[k * 3 + i] = Math.round((bgc[i] + (c[i] - bgc[i]) * intensity) * 255);
      }
    }
    return { cols, rows, chars, colors, levels };
  }

  /** Plain text, for "copy as text" and .txt export. */
  toText(el: Drawable, o: RenderOptions): string {
    const { cols, rows, chars, levels } = this.sampleCells(el, o);
    let out = '';
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const k = y * cols + x;
        // Text mode: dark cells stay empty, like the faded characters on screen.
        out += o.textMode && levels[k] <= 0.35 ? ' ' : chars[k];
      }
      out += '\n';
    }
    return out;
  }
}

export interface Cells {
  cols: number;
  rows: number;
  chars: string[];
  colors: Uint8Array;
  /** Brightness 0..1 after contrast, gamma and invert. */
  levels: Float32Array;
}
