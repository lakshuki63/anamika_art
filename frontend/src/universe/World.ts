import * as THREE from 'three';
import type { Artwork } from '../types';
import { asset } from '../base';
import { Galaxy, glowing } from './galaxy';
import {
  dropFragment, dropVertex, nebulaFragment, screenVertex, skyFragment,
  starFragment, starVertex, streakFragment, streakVertex, trailFragment, trailVertex,
} from './shaders';

const V = THREE.Vector3;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const ease = (v: number) => { v = clamp01(v); return v * v * v * (v * (v * 6 - 15) + 10); };
const span = (v: number, a: number, b: number) => ease((v - a) / (b - a));
const mix = THREE.MathUtils.lerp;
export const DROP_BLUE = '#2a55b8';

/** Story time is counted in screens of scroll. */
export const PROLOGUE = 2.6, CHAPTER = 2.35, EPILOGUE = 3.2;
const DIVE = CHAPTER - 0.65; // when the camera starts through the paint
export const storyLength = (n: number) => PROLOGUE + n * CHAPTER + EPILOGUE;
export const chapterAt = (i: number) => PROLOGUE + i * CHAPTER + 1.3;

const hue = ([r, g, b]: number[]) => new THREE.Color(r, g, b).getHSL({ h: 0, s: 0, l: 0 }).h;
type Shot = { pos: THREE.Vector3; quat: THREE.Quaternion; shiftX: number; shiftY: number };
export type Mode =
  | { kind: 'story'; t: number }
  | { kind: 'sky' }
  | { kind: 'work'; id: string }
  | { kind: 'collide'; a: string; b: string; phase: 'ready' | 'falling' | 'born' }
  | { kind: 'page' };
export type Label = { id: string; x: number; y: number; near: number; /** half its height on screen */ r: number };

export async function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = url;
  await img.decode();
  return img;
}

export class World {
  galaxies: Galaxy[] = [];
  works: Artwork[] = [];
  /** The galaxies on the story's path, in order. */
  path: Galaxy[] = [];
  onLabels?: (labels: Label[], w: number, h: number) => void;
  onMood?: (mood: { paper: boolean; near: string | null; palette: number[][] }) => void;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(45, 1, 0.1, 900);
  private shared = {
    uTime: { value: 0 }, uBang: { value: 0 }, uPx: { value: 800 },
    uOrigin: { value: new V(0, 0, 36) }, uPaper: { value: 1 }, uGrow: { value: 1.5 }, uPlanet: { value: 1 }, uCam: { value: new V() }, uVel: { value: new V() },
  };
  private nebScene = new THREE.Scene();
  private neb = new THREE.WebGLRenderTarget(16, 16, { depthBuffer: false });
  private nebMat: THREE.ShaderMaterial;
  private skyMat: THREE.ShaderMaterial;
  private drop: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private trail: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private trailHead = new V();
  private mode: Mode = { kind: 'story', t: 0 };
  private storyT = 0;
  private shot: Shot = { pos: new V(0, 0, 60), quat: new THREE.Quaternion(), shiftX: 0, shiftY: 0 };
  private from: Shot | null = null;
  private flight = 1; private flightTime = 2.4;
  private ink = 0; private bang = 0;
  private orbit = { yaw: 0.16, pitch: 0.12, zoom: 1, vYaw: 0, vPitch: 0 };
  private lean = new THREE.Vector2(); private leanTo = new THREE.Vector2();
  private ray = new THREE.Raycaster();
  private ndc = new THREE.Vector2(9, 9); private stir = 0;
  private scores: Record<string, number> | null = null;
  private pair: Galaxy[] = []; private child: Galaxy | null = null; private birth = 0; private fall = 0;
  private middle = new V(0, 0, -200); private half = new THREE.Vector2(60, 34);
  /** 0: strung along the story. 1: laid out as the map of likeness. */
  private spread = 0; private spreadFrom = 0; private hovered: string | null = null;
  private lastCam = new V();
  private raf = 0; private last = 0; private frame = 0; private slow = 0; private quality = 1; private ratio: number;
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private images = new Map<string, HTMLImageElement>();
  private moodKey = '';
  private dead = false; private arrived = false;

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // shaders already speak screen colours
    this.ratio = Math.min(devicePixelRatio || 1, 1.75);
    const quad = new THREE.PlaneGeometry(2, 2);
    const color = () => ({ value: new THREE.Color(0.1, 0.2, 0.5) });
    this.nebMat = new THREE.ShaderMaterial({
      vertexShader: screenVertex, fragmentShader: nebulaFragment, depthTest: false, depthWrite: false,
      uniforms: {
        uInvProj: { value: this.camera.projectionMatrixInverse }, uCamWorld: { value: this.camera.matrixWorld },
        uA: color(), uB: color(), uC: color(), uTime: this.shared.uTime, uGain: { value: 1 },
      },
    });
    const nq = new THREE.Mesh(quad, this.nebMat);
    nq.frustumCulled = false;
    this.nebScene.add(nq);
    const drop = new THREE.Color().setStyle(DROP_BLUE, THREE.LinearSRGBColorSpace);
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: screenVertex, fragmentShader: skyFragment, depthTest: false, depthWrite: false,
      uniforms: {
        uNeb: { value: this.neb.texture }, uInk: { value: 0 }, uAspect: { value: 1 }, uTime: this.shared.uTime,
        uCenter: { value: new THREE.Vector2(0.5, 0.5) }, uDrop: { value: drop },
      },
    });
    const sq = new THREE.Mesh(quad, this.skyMat);
    sq.frustumCulled = false; sq.renderOrder = -10;
    this.scene.add(sq);

    this.drop = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), new THREE.ShaderMaterial({
      vertexShader: dropVertex, fragmentShader: dropFragment, transparent: true,
      uniforms: {
        uTime: this.shared.uTime, uWobble: { value: 0.12 }, uGlow: { value: 0 },
        uPig: { value: Array.from({ length: 6 }, () => new V(0.3, 0.45, 0.9)) }, uDrop: { value: drop },
      },
    }));
    this.drop.renderOrder = 6; this.drop.frustumCulled = false;
    this.scene.add(this.drop);

    const N = 420, g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCol', new THREE.BufferAttribute(new Float32Array(N * 3).fill(0.4), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAge', new THREE.BufferAttribute(Float32Array.from({ length: N }, (_, i) => i / N), 1));
    this.trail = new THREE.Points(g, new THREE.ShaderMaterial({
      vertexShader: trailVertex, fragmentShader: trailFragment, transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uPx: this.shared.uPx, uTime: this.shared.uTime, uAlpha: { value: 0 } },
    }));
    this.trail.frustumCulled = false; this.trail.renderOrder = 5;
    this.scene.add(this.trail);
    this.addStars();
    this.resize();
    addEventListener('resize', this.resize);
    addEventListener('pointermove', this.move, { passive: true });
  }

  private addStars() {
    const glow = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
    const make = (n: number, ends: number) => {
      const g = new THREE.BufferGeometry(), P = new Float32Array(n * ends * 3), S = new Float32Array(n * ends), E = new Float32Array(n * ends);
      for (let i = 0; i < n; i++) {
        const p = [Math.random() * 170, Math.random() * 170, Math.random() * 170], s = Math.random();
        for (let j = 0; j < ends; j++) { const k = i * ends + j; P.set(p, k * 3); S[k] = s; E[k] = j; }
      }
      g.setAttribute('position', new THREE.BufferAttribute(P, 3));
      g.setAttribute('aSeed', new THREE.BufferAttribute(S, 1));
      g.setAttribute('aEnd', new THREE.BufferAttribute(E, 1));
      return g;
    };
    const stars = new THREE.Points(make(5200, 1), new THREE.ShaderMaterial({ ...glow, uniforms: this.shared, vertexShader: starVertex, fragmentShader: starFragment }));
    const streaks = new THREE.LineSegments(make(1500, 2), new THREE.ShaderMaterial({ ...glow, uniforms: this.shared, vertexShader: streakVertex, fragmentShader: streakFragment }));
    for (const o of [stars, streaks]) { o.frustumCulled = false; o.renderOrder = -5; this.scene.add(o); }
  }

  /** Load every painting and give it two places: one in the story, one on the map of likeness. */
  async load(works: Artwork[], progress: (done: number, total: number) => void) {
    const small = innerWidth < 760 || (navigator.hardwareConcurrency || 8) <= 4;
    const budget = Math.min(small ? 26000 : 62000, (small ? 300000 : 1100000) / Math.max(1, works.length));
    let done = 0;
    const loaded = await Promise.all(works.map(async w => {
      let img: HTMLImageElement | null = null;
      for (const url of [w.texture_url, w.image_url]) {
        if (!url || img) continue;
        try { img = await loadImage(asset(url)); } catch { /* try the next source */ }
      }
      progress(++done, works.length);
      return img;
    }));
    if (this.dead) return;
    for (let i = 0; i < works.length; i++) {
      const img = loaded[i];
      if (!img) continue;
      this.images.set(works[i].id, img);
      this.works.push(works[i]);
      this.galaxies.push(new Galaxy(works[i], img, budget, this.shared));
      await new Promise(r => setTimeout(r)); // stay responsive between paintings
    }
    this.path = this.galaxies.filter((_, i) => this.works[i].chapter);
    if (!this.path.length) this.path = this.galaxies.slice(0, 8);
    const work = (g: Galaxy) => this.works[this.galaxies.indexOf(g)];
    let prev = new V(0, 0, 40);
    this.path.forEach((g, i) => {
      const w = work(g);
      g.home.c.set((w.x - 50) * 0.42 + (i % 2 ? 10 : -10), (50 - w.y) * 0.26, -i * 44);
      const n = prev.clone().sub(g.home.c).normalize().add(new V(0, 0, 1.4));
      g.home.n.set(n.x, n.y * 0.4, n.z).normalize();
      prev = g.home.c;
    });
    // the rest drift beside the story painting they most resemble, clear of the path
    const crowd = new Map<Galaxy, number>();
    this.galaxies.filter(g => !this.path.includes(g)).forEach((g, i) => {
      const w = work(g);
      const kin = this.path.find(p => p.art.id === w.near?.find(id => this.path.some(q => q.art.id === id)))
        ?? this.path[i % this.path.length];
      const k = crowd.get(kin) ?? 0;
      crowd.set(kin, k + 1);
      const side = (i + k) % 2 ? 1 : -1;
      g.home.c.set(side * (40 + 9 * k), kin.home.c.y + ((i * 13) % 29) - 14, kin.home.c.z - 14 + ((i * 17) % 23) - 11);
      g.home.n.set(-side * 0.55, 0, 1).normalize();
    });
    this.chart(work);
    this.galaxies.forEach(g => { g.settle(0); this.scene.add(g.group); });
    // the drop holds a little of every colour in the story
    const accents = this.path.map(g => new THREE.Color().setStyle(work(g).accent, THREE.LinearSRGBColorSpace))
      .map(c => glowing([c.r, c.g, c.b], 1.25, 0.95)).sort((a, b) => hue(a) - hue(b));
    const pig = this.drop.material.uniforms.uPig.value as THREE.Vector3[];
    pig.forEach((v, i) => v.set(...accents[Math.floor((i * accents.length) / 6)]));
  }

  /** The map: the network's 2D view of the paintings, opened out until no two touch. */
  private chart(work: (g: Galaxy) => Artwork) {
    const gs = this.galaxies, tall = innerWidth / innerHeight < 0.95;
    const xs = gs.map(g => work(g).x), ys = gs.map(g => work(g).y);
    const fit = (v: number, all: number[]) => { const a = Math.min(...all), b = Math.max(...all); return b > a ? ((v - a) / (b - a)) * 2 - 1 : 0; };
    const W = tall ? 28 : 54, H = tall ? 54 : 25;
    const p = gs.map((_, i) => tall ? [fit(ys[i], ys) * W, -fit(xs[i], xs) * H] : [fit(xs[i], xs) * W, -fit(ys[i], ys) * H]);
    const gap = 1.02 * Math.sqrt((4 * W * H) / Math.max(1, gs.length));
    for (let it = 0; it < 240; it++) for (let i = 0; i < p.length; i++) {
      for (let j = 0; j < i; j++) {
        let dx = p[i][0] - p[j][0], dy = p[i][1] - p[j][1], d = Math.hypot(dx, dy);
        if (d >= gap) continue;
        if (d < 0.01) { dx = 0.1 * (i - j); dy = 0.07; d = Math.hypot(dx, dy); }
        const push = ((gap - d) / d) * 0.25;
        p[i][0] += dx * push; p[i][1] += dy * push; p[j][0] -= dx * push; p[j][1] -= dy * push;
      }
      p[i][0] = Math.min(W * 1.08, Math.max(-W * 1.08, p[i][0])); p[i][1] = Math.min(H * 1.08, Math.max(-H * 1.08, p[i][1]));
    }
    const mid = [0, 1].map(k => (Math.min(...p.map(q => q[k])) + Math.max(...p.map(q => q[k]))) / 2);
    p.forEach(q => { q[0] -= mid[0]; q[1] -= mid[1]; });
    gs.forEach((g, i) => {
      g.star.c.set(p[i][0], p[i][1], ((i * 37) % 15) - 7).add(this.middle);
      g.star.n.set(-p[i][0] / 260, -p[i][1] / 260, 1).normalize();
    });
    this.half.set(Math.max(...p.map(q => Math.abs(q[0]))) + (tall ? 17 : 13), Math.max(...p.map(q => Math.abs(q[1]))) + 15);
  }

  image(id: string) { return this.images.get(id); }
  get(id: string) { return this.galaxies.find(g => g.art.id === id); }

  start() {
    this.last = performance.now();
    const tick = (now: number) => {
      this.raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.pace(now - this.last);
      this.last = now;
      this.step(dt);
    };
    this.raf = requestAnimationFrame(tick);
  }

  setMode(m: Mode) {
    const old = this.mode;
    // someone who arrives by a direct link finds the universe already there
    if (!this.arrived) { this.arrived = true; if (m.kind !== 'story') { this.ink = 3; this.bang = m.kind === 'page' ? 1 : 0.55; this.spread = 1; } }
    const same = old.kind === m.kind && (m.kind === 'story' || JSON.stringify(old) === JSON.stringify(m));
    if (same && m.kind === 'story') { this.mode = m; return; }
    if (same) return;
    if (m.kind === 'story') this.storyT = m.t;
    if (m.kind === 'collide') this.pairUp(m.a, m.b);
    if (m.kind === 'collide' && m.phase === 'ready') this.clearChild();
    if (m.kind === 'collide' && m.phase === 'falling') this.fall = 0;
    // a new place is reached by flying there; phases of one collision are not a journey
    if (!(old.kind === 'collide' && m.kind === 'collide')) {
      this.from = { ...this.shot, pos: this.shot.pos.clone(), quat: this.shot.quat.clone() };
      this.flight = 0; this.spreadFrom = this.spread; this.hovered = null;
      this.flightTime = this.calm ? 0.01 : old.kind === 'page' || m.kind === 'page' ? 1.8 : 2.8;
    }
    if (old.kind === 'collide' && m.kind !== 'collide') { this.clearChild(); this.pair = []; this.galaxies.forEach(g => g.group.rotation.set(0, 0, 0)); }
    this.mode = m;
  }

  /** Light the sky by how closely each work matched what was asked. */
  light(scores: Record<string, number> | null) { this.scores = scores; }

  /** Pointing at a galaxy in the sky gathers it into its painting. */
  hover(id: string | null) { this.hovered = id; }

  drag(dx: number, dy: number) { this.orbit.vYaw = -dx * 0.0042; this.orbit.vPitch = dy * 0.0034; }
  zoom(f: number) { this.orbit.zoom = Math.min(1.7, Math.max(0.35, this.orbit.zoom * f)); }

  bear(img: HTMLCanvasElement, accent: string) {
    this.clearChild();
    this.child = new Galaxy({ id: `child-${Date.now()}`, title: '', accent }, img, 52000, this.shared);
    this.child.hang(new V(0, 400, 0), new V(0, 0, 1));
    this.scene.add(this.child.group);
    this.birth = 0;
  }
  private clearChild() { this.child?.dispose(); this.child = null; this.birth = 0; }
  private pairUp(a: string, b: string) { this.pair = [this.get(a), this.get(b)].filter(Boolean) as Galaxy[]; }

  private move = (e: PointerEvent) => {
    const x = (e.clientX / innerWidth) * 2 - 1, y = 1 - (e.clientY / innerHeight) * 2;
    this.stir = Math.min(1, this.stir + Math.hypot(x - this.ndc.x, y - this.ndc.y) * 1.6);
    this.ndc.set(x, y);
    if (e.pointerType !== 'touch') this.leanTo.set(x, y);
  };

  resize = () => {
    const w = innerWidth, h = innerHeight;
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    const s = 420 / Math.max(w, h);
    this.neb.setSize(Math.round(w * s), Math.round(h * s));
    this.skyMat.uniforms.uAspect.value = w / h;
  };

  /** Give up resolution, then points, when frames run long. */
  private pace(ms: number) {
    if (ms > 400) return;
    this.slow = mix(this.slow, ms, 0.04);
    if (++this.frame % 90) return;
    if (this.slow > 27 && this.ratio > 0.8) { this.ratio = Math.max(0.75, this.ratio * 0.8); this.resize(); }
    else if (this.slow > 30 && this.quality > 0.45) this.quality *= 0.8;
  }

  /** Distance at which a painting sits comfortably beside its words. */
  private fit(g: Galaxy) {
    const wide = innerWidth / innerHeight > 0.95, tan = Math.tan((45 * Math.PI) / 360);
    const fh = wide ? 0.76 : 0.5, fw = wide ? 0.5 : 0.86;
    return {
      d: Math.max(g.size.y / (fh * 2 * tan), g.size.x / (fw * 2 * tan * this.camera.aspect)) + 0.7,
      shiftX: wide ? 0.19 : 0, shiftY: wide ? 0 : 0.17,
    };
  }

  private look(pos: THREE.Vector3, dir: THREE.Vector3) {
    const m = new THREE.Matrix4().lookAt(new V(), dir, new V(0, 1, 0));
    return new THREE.Quaternion().setFromRotationMatrix(m);
  }

  private storyShot(t: number): Shot {
    const gs = this.path, n = gs.length;
    const opening = { pos: new V(0, 0, 60), quat: new THREE.Quaternion(), shiftX: 0, shiftY: 0 };
    if (!n) return opening;
    const face = (g: Galaxy) => this.look(g.home.c, g.home.n.clone().negate());
    const c = (t - PROLOGUE) / CHAPTER, i = Math.min(n - 1, Math.max(0, Math.floor(c)));
    const over = this.skyShot(0.1, 0.1, 1.05);
    if (c < 0) return { ...opening, pos: new V(0, 0, 60 - span(t, 1.3, PROLOGUE) * 6) };
    const g = gs[i], f = this.fit(g), u = (c - i) * CHAPTER;
    const stand = g.home.c.clone().addScaledVector(g.home.n, f.d);
    if (c >= n) {
      const out = gs[n - 1].home.c.clone().addScaledVector(gs[n - 1].home.n, -9);
      const k = span(t, PROLOGUE + n * CHAPTER, PROLOGUE + n * CHAPTER + 1.1);
      return { pos: out.lerp(over.pos, k), quat: face(gs[n - 1]).slerp(over.quat, span(k, 0, 0.8)), shiftX: 0, shiftY: 0 };
    }
    const before = i ? gs[i - 1].home.c.clone().addScaledVector(gs[i - 1].home.n, -9) : new V(0, 0, 54);
    const quat0 = i ? face(gs[i - 1]) : new THREE.Quaternion();
    const arrive = span(u, 0, 1.05);
    if (u < DIVE) {
      const pos = before.lerp(stand, arrive);
      pos.y += Math.sin(arrive * Math.PI) * 3;
      pos.addScaledVector(g.home.n, -(u - 1.05) * 0.8 * (u > 1.05 ? 1 : 0));
      // lean around the picture, so the relief can be seen for what it is
      const near = arrive * (1 - span(u, DIVE - 0.3, DIVE));
      pos.add(this.sway(g).multiplyScalar(near));
      const quat = quat0.slerp(face(g), span(u, 0, 0.95)).slerp(this.look(pos, g.home.c.clone().sub(pos)), near);
      return { pos, quat, shiftX: f.shiftX * arrive, shiftY: f.shiftY * arrive };
    }
    // and straight through, between the layers of paint
    const k = (u - DIVE) / (CHAPTER - DIVE), kk = k * k * (3 - 2 * k);
    const s0 = stand.addScaledVector(g.home.n, -0.8);
    return {
      pos: s0.lerp(g.home.c.clone().addScaledVector(g.home.n, -9), kk), quat: face(g),
      shiftX: f.shiftX * (1 - kk), shiftY: f.shiftY * (1 - kk),
    };
  }

  private sway(g: Galaxy) {
    const time = this.calm ? 0 : this.shared.uTime.value;
    const v = new V(1, 0, 0).applyQuaternion(g.group.quaternion).multiplyScalar(this.lean.x * 3 + Math.sin(time * 0.42) * 0.9);
    v.y += this.lean.y * 1.9 + Math.cos(time * 0.33) * 0.4;
    return v;
  }

  private skyShot(yaw: number, pitch: number, zoom: number): Shot {
    const tan = Math.tan((45 * Math.PI) / 360);
    const fit = Math.max(this.half.y / tan, this.half.x / (tan * this.camera.aspect));
    const dir = new V(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    const pos = this.middle.clone().addScaledVector(dir, fit * zoom);
    return { pos, quat: this.look(pos, dir.clone().negate()), shiftX: 0, shiftY: 0 };
  }

  private step(dt: number) {
    const time = (this.shared.uTime.value += dt * (this.calm ? 0.2 : 1));
    const m = this.mode, n = this.galaxies.length;
    const damp = (a: number, b: number, k: number) => mix(a, b, 1 - Math.exp(-k * dt));
    let goal: Shot, ink = 3, bang = 1, spread = 1, drink = 0;
    const form = new Array<number>(n).fill(0), scatter = new Array<number>(n).fill(0);
    let dropAt: { pos: THREE.Vector3; size: number; cam: boolean; glow: number };
    const wide = innerWidth / innerHeight > 0.95;
    this.lean.lerp(this.leanTo, 1 - Math.exp(-3 * dt));

    if (m.kind === 'story') {
      this.storyT = this.calm ? m.t : damp(this.storyT, m.t, 5.5);
      const t = this.storyT, end = PROLOGUE + this.path.length * CHAPTER;
      goal = this.storyShot(t);
      ink = t < end ? (t < 1.02 ? 0 : 3 * ((t - 1.02) / 1.35) ** 1.6) : mix(3, 0, span(t, end + 1.05, end + 2.1));
      spread = span(t, end - 0.1, end + 1.0);
      drink = span(t, end + 0.85, end + 1.75);
      bang = span(t, 1.25, PROLOGUE + 0.25);
      this.path.forEach((g, c) => {
        const u = t - PROLOGUE - c * CHAPTER, i = this.galaxies.indexOf(g);
        form[i] = span(u, 0.35, 1.25) * (u < CHAPTER ? 1 : 1 - span(u, CHAPTER, CHAPTER + 0.5));
        scatter[i] = u < CHAPTER ? clamp01((u - DIVE + 0.05) / (CHAPTER - DIVE)) : 1 - span(u, CHAPTER, CHAPTER + 0.5);
      });
      // the drop: held in the light, let go, carried along, and at the end, looked into
      const big = wide ? 1.05 : 0.78;
      if (t < 1.1) {
        const k = clamp01((t - 0.4) / 0.62), fall = k * k;
        dropAt = { pos: new V(wide ? mix(1.55, 0, ease(k * 1.1)) : 0, wide ? mix(0.02, 0, k) : mix(0.62, 0, k), -mix(5, 26, fall)), size: big * mix(1, 0.62, fall) * (1 - span(t, 1.0, 1.08)), cam: true, glow: 0 };
      } else if (t > end + 0.35) {
        // it comes to rest in the middle, drinks the sky, then rolls back to where it began
        const k = span(t, end + 1.95, end + 2.6), fat = mix(0.07, 0.62, drink) * span(t, end + 0.35, end + 0.8);
        dropAt = { pos: new V(wide ? 1.55 * k : 0, wide ? 0.02 * k : 0.62 * k, -5), size: mix(fat, big, k), cam: true, glow: 0.5 * (1 - drink) };
      } else {
        const c = Math.floor((t - PROLOGUE) / CHAPTER), u = t - PROLOGUE - c * CHAPTER, g = this.path[c];
        if (g && u > 0.75 && u < DIVE) dropAt = this.circle(g, time);
        else dropAt = { pos: new V(Math.sin(time * 0.3) * 0.25, -1.5 + Math.sin(time * 0.4) * 0.1, -7), size: 0.085 * span(t, 1.5, 2.1), cam: true, glow: 0.7 };
      }
    } else if (m.kind === 'sky' || m.kind === 'page') {
      const o = this.orbit;
      if (m.kind === 'sky') {
        o.yaw += o.vYaw; o.pitch = Math.min(1.25, Math.max(-0.5, o.pitch + o.vPitch));
        o.vYaw *= Math.exp(-4 * dt); o.vPitch *= Math.exp(-5 * dt);
      }
      const drift = this.calm ? 0 : Math.sin(time * 0.11) * 0.16;
      goal = this.skyShot(o.yaw + drift, o.pitch, o.zoom);
      if (m.kind === 'sky' && this.hovered) form[this.galaxies.findIndex(g => g.art.id === this.hovered)] = 1;
      dropAt = { pos: new V(Math.sin(time * 0.5) * 2, Math.cos(time * 0.37) * 1.1, -9), size: 0.06, cam: true, glow: 0.7 };
    } else if (m.kind === 'work') {
      const i = this.galaxies.findIndex(g => g.art.id === m.id), g = this.galaxies[i];
      if (g) {
        const f = this.fit(g);
        spread = this.spreadFrom > 0.5 || this.flight >= 1 ? this.spread : 0;
        const pos = g.center.clone().addScaledVector(g.normal, f.d).add(this.sway(g));
        goal = { pos, quat: this.look(pos, g.center.clone().sub(pos)), shiftX: f.shiftX, shiftY: f.shiftY };
        form[i] = ease((this.flight - 0.3) / 0.62);
        dropAt = this.circle(g, time);
      } else { goal = this.skyShot(0.6, 0.35, 1); dropAt = { pos: new V(0, 0, -9), size: 0.05, cam: true, glow: 0.7 }; }
    } else {
      // two galaxies in a room of their own, high above the others
      const close = m.phase === 'born' ? ease((this.birth - 0.25) / 0.75) : 0;
      goal = {
        pos: new V(this.lean.x * mix(1.5, 4, close), 400 + this.lean.y * mix(1, 2.4, close), mix(wide ? 38 : 48, wide ? 21 : 29, close)),
        quat: new THREE.Quaternion(), shiftX: wide ? 0.14 * close : 0, shiftY: wide ? mix(0.13, 0.1, close) : 0.12,
      };
      goal.quat = this.look(goal.pos, new V(0, 400, 0).sub(goal.pos));
      if (m.phase !== 'ready') this.fall += dt * (this.calm ? 4 : 0.34);
      const k = m.phase === 'born' ? 1 : Math.min(0.86, 1 - Math.exp(-this.fall));
      if (m.phase === 'born') this.birth = Math.min(1, this.birth + dt / (this.calm ? 0.1 : 3.4));
      const apart = mix(wide ? 9.5 : 6.2, 0, k ** 1.5), turn = k * k * 9 + (m.phase === 'ready' ? 0 : this.fall * 0.3);
      this.pair.forEach((g, j) => {
        const s = j ? 1 : -1;
        g.group.position.set(s * Math.cos(turn) * apart, 400 + s * Math.sin(turn) * apart * 0.55, s * Math.sin(turn) * apart * 0.6);
        g.group.rotation.set(0, 0, -turn * 0.7);
        g.group.updateMatrixWorld(true);
      });
      dropAt = { pos: new V(0, 400, 0), size: 0.18 + 0.5 * Math.sin(Math.PI * clamp01(this.birth * 2)), cam: false, glow: 1 };
      if (m.phase === 'born' && this.birth > 0.5) dropAt.size = Math.max(0, 0.18 * (1 - (this.birth - 0.5) * 3));
    }
    this.ink = m.kind === 'story' ? ink : damp(this.ink, 3, 1.4);
    this.bang = m.kind === 'story' ? bang : damp(this.bang, 1, 1.6);

    /* where everything hangs */
    this.spread = m.kind === 'story' && this.flight >= 1 ? spread : mix(this.spreadFrom, spread, ease(this.flight));
    if (m.kind !== 'collide') this.galaxies.forEach((g, i) => g.settle(ease(this.spread * 1.3 - (0.3 * i) / n)));
    this.shared.uGrow.value = mix(1.5, 1.15, this.spread);
    this.shared.uPlanet.value = 1 - this.spread; // planets on the journey, galaxies on the map

    /* camera */
    const s = this.shot;
    if (this.flight < 1 && this.from) {
      this.flight = Math.min(1, this.flight + dt / this.flightTime);
      const k = ease(this.flight), far = this.from.pos.distanceTo(goal.pos);
      s.pos.lerpVectors(this.from.pos, goal.pos, k);
      if (far < 300) s.pos.y += Math.sin(k * Math.PI) * Math.min(14, far * 0.1);
      s.quat.copy(this.from.quat).slerp(goal.quat, k);
      s.shiftX = mix(this.from.shiftX, goal.shiftX, k); s.shiftY = mix(this.from.shiftY, goal.shiftY, k);
    } else { s.pos.copy(goal.pos); s.quat.copy(goal.quat); s.shiftX = goal.shiftX; s.shiftY = goal.shiftY; }
    this.camera.position.copy(s.pos);
    this.camera.quaternion.copy(s.quat);
    if (m.kind === 'story' && !this.calm) {
      this.camera.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(this.lean.y * 0.018, -this.lean.x * 0.026, 0)));
    }
    // stars smear along the way the camera travels
    const vel = this.camera.position.clone().sub(this.lastCam).multiplyScalar(this.calm ? 0 : 0.055 / Math.max(dt, 0.008));
    this.lastCam.copy(this.camera.position);
    if (vel.length() > 16) vel.setLength(vel.length() > 90 ? 0 : 16);
    this.shared.uVel.value.lerp(vel, 1 - Math.exp(-9 * dt));
    this.shared.uCam.value.copy(this.camera.position);
    const w = innerWidth, h = innerHeight;
    this.camera.setViewOffset(w, h, -s.shiftX * w, s.shiftY * h, w, h);
    this.camera.updateMatrixWorld(true);
    this.shared.uPx.value = (h * this.ratio) / (2 * Math.tan((45 * Math.PI) / 360));
    this.shared.uPaper.value = 1 - clamp01(this.ink - 0.6);
    this.shared.uBang.value = this.bang;

    const target = dropAt.cam ? dropAt.pos.clone().applyMatrix4(this.camera.matrixWorld) : dropAt.pos;

    /* galaxies */
    this.stir = damp(this.stir, 0, 1.1);
    this.ray.setFromCamera(this.ndc, this.camera);
    let near: Galaxy | null = null;
    const top = this.scores ? Math.max(...Object.values(this.scores)) : 0;
    this.galaxies.forEach((g, i) => {
      const inPair = this.pair.includes(g);
      if (m.kind === 'collide') {
        g.form = damp(g.form, 0, 2.2); g.scatter = 0;
        g.dim = damp(g.dim, inPair ? 1 - ease((this.birth - 0.12) / 0.3) : 0, 3);
        g.glow = damp(g.glow, inPair && m.phase !== 'ready' ? 0.9 : 0, 2);
      } else {
        g.form = m.kind === 'story' ? form[i] : damp(g.form, form[i], 4.5);
        g.scatter = m.kind === 'story' ? scatter[i] : damp(g.scatter, 0, 2.5);
        const sc = this.scores ? clamp01((this.scores[g.art.id] ?? 0) / (top || 1)) ** 2 : 0;
        g.glow = damp(g.glow, m.kind === 'sky' ? sc : 0, 2.5);
        const others = form.some((f, j) => j !== i && f > 0.5);
        g.dim = damp(g.dim, this.scores && m.kind === 'sky' ? 0.2 + 0.8 * sc : m.kind === 'page' ? 0.55 : others ? 0.28 * this.spread : 1, 2.5);
        // on the journey only what is near can be seen, so nothing piles up
        const haze = mix(1 - THREE.MathUtils.smoothstep(g.group.position.distanceTo(this.camera.position), 55, 95), 1, this.spread);
        g.dim = Math.min(g.dim, haze);
        // one after another they spiral into the drop
        const d = ease(drink * 1.6 - (0.6 * i) / n);
        if (d > 0) {
          const away = g.center.clone().sub(target).applyAxisAngle(new V(0, 0, 1).applyQuaternion(this.camera.quaternion), d * 2.6);
          g.group.position.copy(target).addScaledVector(away, 1 - d);
        }
        g.group.scale.setScalar(Math.max(0.0001, 1 - d));
        if (d > 0.985) g.dim = 0;
      }
      if (g.form > 0.5) near = g;
      if (m.kind === 'sky') g.touch = 0; else this.touchUp(g, dt, damp);
      g.update(this.camera.position, this.bang, this.quality, 1 - this.spread);
    });
    if (this.child) {
      this.child.form = ease((this.birth - 0.34) / 0.66);
      this.child.dim = ease((this.birth - 0.2) / 0.2);
      this.child.glow = 1 - this.birth;
      if (this.birth > 0.6) near = this.child;
      this.touchUp(this.child, dt, damp);
      this.child.update(this.camera.position, 1, this.quality);
    }

    /* space takes its colours from whatever painting is closest */
    const nearest = (near as Galaxy | null) ?? this.closest();
    // far from any one painting, space is every colour at once
    const all = !near && (m.kind === 'sky' || m.kind === 'page' || (m.kind === 'story' && (this.storyT < PROLOGUE + 0.3 || spread > 0)));
    if (nearest) {
      const every = this.drop.material.uniforms.uPig.value as THREE.Vector3[];
      const u = this.nebMat.uniforms, p = all ? [every[4], every[5], every[1]].map(v => v.toArray()) : nearest.palette, k = 1 - Math.exp(-1.3 * dt);
      (['uA', 'uB', 'uC'] as const).forEach((key, j) => {
        const c = glowing(p[j % p.length] as [number, number, number], 1.7, 0.8), c0 = u[key].value as THREE.Color;
        c0.setRGB(mix(c0.r, c[0], k), mix(c0.g, c[1], k), mix(c0.b, c[2], k), THREE.LinearSRGBColorSpace);
      });
      u.uGain.value = damp(u.uGain.value, near ? 0.72 : 1, 1.5);
    }

    /* the drop and its trail */
    if (this.drop.position.distanceTo(target) > 90) this.drop.position.copy(target);
    // while it is large it must sit exactly where the page expects it
    this.drop.position.lerp(target, dropAt.size > 0.3 || this.calm ? 1 : 1 - Math.exp(-2.6 * dt));
    this.drop.scale.setScalar(Math.max(dropAt.size, 0.0001));
    this.drop.visible = dropAt.size > 0.002;
    this.drop.quaternion.copy(this.camera.quaternion);
    this.drop.material.uniforms.uGlow.value = dropAt.glow;
    this.drop.material.uniforms.uWobble.value = dropAt.size > 0.3 ? 0.13 : 0.3;
    this.layTrail(nearest);
    this.trail.material.uniforms.uAlpha.value = damp(this.trail.material.uniforms.uAlpha.value, dropAt.size < 0.3 && this.ink > 1.2 && m.kind !== 'collide' ? 0.5 : 0, 2.5);

    this.skyMat.uniforms.uInk.value = this.ink;
    this.renderer.setRenderTarget(this.neb);
    this.renderer.render(this.nebScene, this.camera);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.scene, this.camera);

    if (m.kind === 'sky') this.labels();
    this.tell(near as Galaxy | null, nearest);
  }

  private touchUp(g: Galaxy, dt: number, damp: (a: number, b: number, k: number) => number) {
    const p = g.form > 0.97 && g.scatter < 0.02 ? g.point(this.ray.ray) : null;
    const on = p && Math.abs(p.x) < g.size.x / 2 + 0.6 && Math.abs(p.y) < g.size.y / 2 + 0.6;
    if (p) g.pointer(p);
    g.touch = damp(g.touch, on ? this.stir : 0, on ? 5 : 2.2);
  }

  private circle(g: Galaxy, time: number) {
    const a = time * 0.55;
    const p = new V(Math.cos(a) * (g.size.x * 0.5 + 0.9), Math.sin(a) * (g.size.y * 0.5 + 0.7), 1.4 + Math.sin(a * 2) * 0.8);
    return { pos: g.group.localToWorld(p), size: 0.13, cam: false, glow: 0.7 };
  }

  private closest() {
    let best: Galaxy | null = null, d = Infinity;
    for (const g of this.pair.length && this.mode.kind === 'collide' ? this.pair : this.galaxies) {
      const k = g.group.position.distanceTo(this.camera.position);
      if (k < d) { d = k; best = g; }
    }
    return best;
  }

  private layTrail(from: Galaxy | null) {
    const pos = this.trail.geometry.attributes.position as THREE.BufferAttribute;
    const col = this.trail.geometry.attributes.aCol as THREE.BufferAttribute;
    const P = pos.array as Float32Array, C = col.array as Float32Array, d = this.drop.position;
    if (this.trailHead.distanceTo(d) > 60) for (let i = 0; i < P.length; i += 3) P.set([d.x, d.y, d.z], i);
    this.trailHead.copy(d);
    const shift = 9; // a few points a frame
    P.copyWithin(shift, 0, P.length - shift); C.copyWithin(shift, 0, C.length - shift);
    const pal = from?.palette ?? [[0.3, 0.45, 0.9]];
    for (let j = 0; j < 3; j++) {
      P.set([d.x, d.y, d.z], j * 3);
      const c = glowing(pal[(Math.random() * Math.min(4, pal.length)) | 0] as [number, number, number]), b = 1;
      C.set([c[0] * b, c[1] * b, c[2] * b], j * 3);
    }
    pos.needsUpdate = col.needsUpdate = true;
  }

  private labels() {
    if (!this.onLabels) return;
    const v = new V();
    this.onLabels(this.galaxies.map(g => {
      v.copy(g.group.position);
      const near = this.camera.position.distanceTo(v);
      v.project(this.camera);
      return { id: g.art.id, x: (v.x * 0.5 + 0.5) * innerWidth, y: (0.5 - v.y * 0.5) * innerHeight, near: v.z < 1 ? near : -1, r: (this.shared.uPx.value / this.ratio) * 7 / near };
    }), innerWidth, innerHeight);
  }

  private tell(near: Galaxy | null, nearest: Galaxy | null) {
    const paper = this.ink < 0.6, id = near && near !== this.child ? near.art.id : null;
    const key = `${paper}|${id}|${nearest?.art.id}`;
    if (key === this.moodKey) return;
    this.moodKey = key;
    this.onMood?.({ paper, near: id, palette: nearest?.palette ?? [] });
  }

  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    removeEventListener('resize', this.resize);
    removeEventListener('pointermove', this.move);
    this.galaxies.forEach(g => g.dispose());
    this.clearChild();
    this.neb.dispose();
    this.renderer.dispose();
  }
}
