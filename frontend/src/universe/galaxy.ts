import * as THREE from 'three';
import type { Artwork } from '../types';
import {
  RELIEF, coreFragment, coreVertex, paintingFragment, paintingVertex, pigmentFragment, pigmentVertex, planetFragment,
} from './shaders';

const AREA = 112; // world units: every painting gets the same area, whatever its shape
type Img = HTMLImageElement | HTMLCanvasElement;
type RGB = [number, number, number];

/** Small seeded random, so a painting always makes the same galaxy. */
function seeded(text: string) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** sRGB (0..1) to OKLab, where distance means visible difference. */
function lab([r, g, b]: RGB): RGB {
  const f = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const R = f(r), G = f(g), B = f(b);
  const l = Math.cbrt(0.4122 * R + 0.5363 * G + 0.0815 * B);
  const m = Math.cbrt(0.2119 * R + 0.6807 * G + 0.1074 * B);
  const s = Math.cbrt(0.0883 * R + 0.2817 * G + 0.63 * B);
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
}

const luma = (c: RGB) => c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114;
/** The same colour as light instead of paint: brighter, further from grey. */
export function glowing(c: RGB, gain = 1.8, floor = 0.72): RGB {
  const l = luma(c);
  const v = c.map(x => Math.max(0, l + (x - l) * gain)) as RGB;
  const top = Math.max(...v, 0.02);
  return v.map(x => Math.min(1, (x / top) * Math.max(floor, Math.min(1, top)))) as RGB;
}

export type Pigments = { colors: RGB[]; labels: Uint8Array; ground: number };

/** k-means in OKLab: find the handful of pigments the painting is mixed from. */
export function pigments(px: Float32Array, w: number, h: number, k = 6): Pigments {
  const n = w * h;
  const L = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) L.set(lab([px[i * 3], px[i * 3 + 1], px[i * 3 + 2]]), i * 3);
  // stretch hue against lightness, so a small red line still earns its own pigment
  for (let i = 0; i < n; i++) { L[i * 3 + 1] *= 2.4; L[i * 3 + 2] *= 2.4; }
  const dist = (i: number, c: RGB) =>
    (L[i * 3] - c[0]) ** 2 + (L[i * 3 + 1] - c[1]) ** 2 + (L[i * 3 + 2] - c[2]) ** 2;
  const at = (i: number): RGB => [L[i * 3], L[i * 3 + 1], L[i * 3 + 2]];
  const step = Math.max(1, Math.floor(n / 4000));
  let cs: RGB[] = [at((n / 2) | 0)];
  while (cs.length < k) {
    let far = 0, best = -1;
    for (let i = 0; i < n; i += step) {
      const d = Math.min(...cs.map(c => dist(i, c)));
      if (d > best) { best = d; far = i; }
    }
    cs.push(at(far));
  }
  const nearest = (i: number) => {
    let b = 0, bd = Infinity;
    for (let c = 0; c < cs.length; c++) { const d = dist(i, cs[c]); if (d < bd) { bd = d; b = c; } }
    return b;
  };
  for (let it = 0; it < 9; it++) {
    const sum = cs.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i += step) {
      const s = sum[nearest(i)];
      s[0] += L[i * 3]; s[1] += L[i * 3 + 1]; s[2] += L[i * 3 + 2]; s[3]++;
    }
    cs = cs.map((c, j) => (sum[j][3] ? [sum[j][0] / sum[j][3], sum[j][1] / sum[j][3], sum[j][2] / sum[j][3]] : c));
  }
  const labels = new Uint8Array(n);
  const mean = cs.map(() => [0, 0, 0, 0]);
  const border = cs.map(() => 0);
  for (let i = 0; i < n; i++) {
    const c = (labels[i] = nearest(i));
    for (let j = 0; j < 3; j++) mean[c][j] += px[i * 3 + j];
    mean[c][3]++;
    const x = i % w, y = (i / w) | 0;
    if (x < 3 || y < 3 || x >= w - 3 || y >= h - 3) border[c]++;
  }
  return {
    colors: mean.map(m => [m[0] / (m[3] || 1), m[1] / (m[3] || 1), m[2] / (m[3] || 1)] as RGB),
    labels,
    ground: border.indexOf(Math.max(...border)),
  };
}

function blur(src: Float32Array, w: number, h: number, r: number) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  const pass = (a: Float32Array, b: Float32Array, len: number, lines: number, at: (l: number, i: number) => number) => {
    for (let l = 0; l < lines; l++) {
      let s = 0;
      for (let i = -r; i <= r; i++) s += a[at(l, Math.min(len - 1, Math.max(0, i)))];
      for (let i = 0; i < len; i++) {
        b[at(l, i)] = s / (2 * r + 1);
        s += a[at(l, Math.min(len - 1, i + r + 1))] - a[at(l, Math.max(0, i - r))];
      }
    }
  };
  pass(src, tmp, w, h, (l, i) => l * w + i);
  pass(tmp, out, h, w, (l, i) => i * w + l);
  return out;
}

const premultiplied = {
  transparent: true, depthWrite: false, depthTest: false,
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
} as const;

/** A painting that can also be a galaxy. Same pixels, two arrangements. */
export class Galaxy {
  group = new THREE.Group();
  center = new THREE.Vector3();
  normal = new THREE.Vector3(0, 0, 1);
  size: THREE.Vector2;
  palette: RGB[];
  /** Its place in the story, and its place on the map of likeness. */
  home = { c: new THREE.Vector3(), n: new THREE.Vector3(0, 0, 1) };
  star = { c: new THREE.Vector3(), n: new THREE.Vector3(0, 0, 1) };
  form = 0; scatter = 0; glow = 0; dim = 1; touch = 0;
  private points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private painting: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private core: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private planet: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private count: number;
  private texture: THREE.Texture;
  private depth: THREE.DataTexture;

  constructor(public art: Pick<Artwork, 'id' | 'title' | 'accent'>, img: Img, budget: number, shared: Record<string, THREE.IUniform>) {
    const aspect = img.width / img.height;
    const W = Math.sqrt(AREA * aspect), H = W / aspect;
    this.size = new THREE.Vector2(W, H);
    const w = Math.max(24, Math.round(Math.sqrt(budget * aspect))), h = Math.max(24, Math.round(w / aspect));
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d', { willReadFrequently: true })!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    const n = (this.count = w * h);
    const px = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) px[i * 3 + j] = data[i * 4 + j] / 255;

    const { colors, labels, ground } = pigments(px, w, h);
    const light = colors.map(c => glowing(c));
    const lum = (i: number) => px[i * 3] * 0.299 + px[i * 3 + 1] * 0.587 + px[i * 3 + 2] * 0.114;
    const paperLum = colors[ground][0] * 0.299 + colors[ground][1] * 0.587 + colors[ground][2] * 0.114;

    // Relief: the ground lies flat, and every pigment floats by how far it departs from it.
    const lift = colors.map(c => Math.hypot(c[0] - colors[ground][0], c[1] - colors[ground][1], c[2] - colors[ground][2]));
    const top = Math.max(...lift, 0.001);
    let depth: Float32Array = new Float32Array(n);
    for (let i = 0; i < n; i++) depth[i] = lift[labels[i]] / top;
    depth = blur(blur(depth, w, h, Math.max(1, Math.round(w / 90))), w, h, Math.max(1, Math.round(w / 130)));
    // the relief settles toward the edges, so the picture keeps a clean border
    const rim = 0.05 * Math.min(w, h);
    for (let i = 0; i < n; i++) {
      const x = i % w, y = (i / w) | 0, e = Math.min(1, Math.min(x, y, w - 1 - x, h - 1 - y) / rim);
      depth[i] *= 0.12 + 0.88 * e * e * (3 - 2 * e);
    }

    // Galaxy: bright pixels fall to the core, and each pigment that is not ground winds its own arm.
    const rnd = seeded(art.id);
    const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.28318 * rnd());
    const arms = colors.map((_, i) => i).filter(i => i !== ground);
    const byLight = Array.from({ length: n }, (_, i) => i).sort((a, b) => lum(b) - lum(a));
    const rank = new Float32Array(n);
    byLight.forEach((i, r) => (rank[i] = r / n));
    const R = 8.6;

    const pos = new Float32Array(n * 3), col = new Uint8Array(n * 3), tint = new Uint8Array(n * 3), gal = new Float32Array(n * 4), seed = new Float32Array(n);
    // Shuffled, so drawing only the first part of the list still shows the whole picture.
    const shuffled = Uint32Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; const t = shuffled[i]; shuffled[i] = shuffled[j]; shuffled[j] = t; }
    for (let k = 0; k < n; k++) {
      const i = shuffled[k], x = i % w, y = (i / w) | 0;
      pos.set([((x + 0.5) / w - 0.5) * W, (0.5 - (y + 0.5) / h) * H, depth[i]], k * 3);
      col.set([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]], k * 3);
      const isGround = labels[i] === ground;
      const arm = isGround ? (rnd() * arms.length) | 0 : arms.indexOf(labels[i]);
      const bulge = rnd() < 0.16 - rank[i] * 0.12;
      const t = 0.62 * rank[i] + 0.38 * rnd();
      const r = bulge ? Math.abs(gauss()) * 0.9 : R * (0.1 + 0.95 * t ** 0.8) * (1 + 0.07 * gauss());
      const spread = isGround ? 0.42 : 0.17;
      const theta = (arm / arms.length) * 6.28318 + 2.15 * Math.log(1 + r * 0.85) + gauss() * spread;
      const y0 = gauss() * (bulge ? 0.62 : 0.2 + 0.25 * Math.exp(-r * 0.4));
      gal.set([r, bulge ? rnd() * 6.283 : theta, y0, rnd() * 6.283], k * 4);
      seed[k] = rnd();
      // bare paper has no colour to shine with, so it borrows from the arm it falls into
      const own = glowing([px[i * 3], px[i * 3 + 1], px[i * 3 + 2]]), lent = light[arms[arm]];
      const grey = 1 - Math.min(1, (Math.max(...own) - Math.min(...own)) / 0.45);
      const b = grey * (bulge ? 0.35 : 0.8);
      for (let j = 0; j < 3; j++) tint[k * 3 + j] = 255 * (own[j] * (1 - b) + lent[j] * b);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aCol', new THREE.BufferAttribute(col, 3, true));
    geo.setAttribute('aTint', new THREE.BufferAttribute(tint, 3, true));
    geo.setAttribute('aGal', new THREE.BufferAttribute(gal, 4));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));

    const tilt = new THREE.Matrix3().setFromMatrix4(
      new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.75 + rnd() * 0.5, rnd() * 6.28, (rnd() - 0.5) * 0.9)),
    );
    const pointer = { value: new THREE.Vector2(99, 99) }, touch = { value: 0 };
    this.points = new THREE.Points(geo, new THREE.ShaderMaterial({
      ...premultiplied, vertexShader: pigmentVertex, fragmentShader: pigmentFragment,
      uniforms: {
        ...shared, uForm: { value: 0 }, uScatter: { value: 0 }, uGlow: { value: 0 }, uDim: { value: 1 }, uShrink: { value: 1 }, uSize: { value: this.size }, uReveal: { value: 0 },
        uCell: { value: H / h }, uTilt: { value: tilt }, uPointer: pointer, uTouch: touch,
      },
    }));
    this.points.frustumCulled = false;

    this.texture = new THREE.Texture(img);
    this.texture.colorSpace = THREE.NoColorSpace;
    this.texture.anisotropy = 4;
    this.texture.needsUpdate = true;
    const d8 = new Uint8Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d8[(h - 1 - y) * w + x] = depth[y * w + x] * 255;
    this.depth = new THREE.DataTexture(d8, w, h, THREE.RedFormat);
    this.depth.unpackAlignment = 1;
    this.depth.minFilter = this.depth.magFilter = THREE.LinearFilter;
    this.depth.needsUpdate = true;
    this.painting = new THREE.Mesh(new THREE.PlaneGeometry(W, H, Math.round(W * 11), Math.round(H * 11)), new THREE.ShaderMaterial({
      ...premultiplied, vertexShader: paintingVertex, fragmentShader: paintingFragment, side: THREE.DoubleSide,
      uniforms: {
        uMap: { value: this.texture }, uDepth: { value: this.depth }, uReveal: { value: 0 }, uTime: shared.uTime,
        uPointer: pointer, uTouch: touch, uSize: { value: this.size },
      },
    }));
    // Pigments ranked by how colourful they are; these tint space, the interface and the sound.
    const chroma = (c: RGB) => { const [, a, b] = lab(c); return Math.hypot(a, b); };
    this.palette = [...colors].sort((a, b) => chroma(b) - chroma(a));
    const warm = colors[ground].map(v => v * (paperLum > 0.5 ? 1 : 1.3)) as RGB;
    this.core = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      ...premultiplied, vertexShader: coreVertex, fragmentShader: coreFragment,
      uniforms: {
        uCol: { value: new THREE.Color().setRGB(...(warm.map((v, i) => v * 0.3 + glowing(this.palette[0])[i] * 0.8) as RGB), THREE.LinearSRGBColorSpace) },
        uAlpha: { value: 0 }, uSizeW: { value: 22 },
      },
    }));
    this.core.frustumCulled = false;
    const skin = (c: RGB) => new THREE.Vector3(...glowing(c, 1.1, 0.66));
    const own = skin(this.palette[0]), shade = own.clone().lerp(skin(this.palette[1]), 0.22).multiplyScalar(0.74);
    this.planet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      ...premultiplied, vertexShader: coreVertex, fragmentShader: planetFragment,
      uniforms: {
        uA: { value: own }, uB: { value: shade }, uTime: shared.uTime,
        uAlpha: { value: 0 }, uSizeW: { value: 11.6 }, uSeed: { value: rnd() * 6.28 },
      },
    }));
    this.planet.frustumCulled = false;
    this.group.add(this.core, this.painting, this.points, this.planet);
  }

  hang(center: THREE.Vector3, normal: THREE.Vector3) {
    this.center.copy(center);
    this.normal.copy(normal).normalize();
    this.group.position.copy(center);
    this.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), this.normal);
    this.group.updateMatrixWorld(true);
  }

  /** Somewhere between the story (0) and the map (1). */
  settle(k: number) {
    this.hang(new THREE.Vector3().lerpVectors(this.home.c, this.star.c, k), new THREE.Vector3().lerpVectors(this.home.n, this.star.n, k));
  }

  /** Where a ray meets the picture plane, in the painting's own coordinates. */
  point(ray: THREE.Ray) {
    const o = this.group.worldToLocal(ray.origin.clone());
    const d = this.group.worldToLocal(ray.origin.clone().add(ray.direction)).sub(o);
    const t = (RELIEF * 0.35 - o.z) / d.z;
    return t > 0 ? new THREE.Vector2(o.x + d.x * t, o.y + d.y * t) : null;
  }

  update(camera: THREE.Vector3, bang: number, quality: number, planet = 0) {
    const u = this.points.material.uniforms, p = this.painting.material.uniforms;
    u.uForm.value = this.form; u.uScatter.value = this.scatter; u.uGlow.value = this.glow; u.uDim.value = this.dim;
    u.uTouch.value = this.touch; u.uShrink.value = this.group.scale.x;
    const reveal = THREE.MathUtils.smoothstep(this.form, 0.72, 1) * (1 - THREE.MathUtils.smoothstep(this.scatter, 0.0, 0.3));
    p.uReveal.value = u.uReveal.value = reveal;
    this.painting.visible = reveal > 0.01;
    this.core.material.uniforms.uAlpha.value = (0.42 + this.glow * 0.4) * this.dim * this.group.scale.x ** 2 * (1 - this.form) * (1 - this.scatter) * THREE.MathUtils.smoothstep(bang, 0.6, 1) * (1 - planet);
    // the globe swells out of the big bang, and gives way as its paint lifts off
    const { smoothstep } = THREE.MathUtils, w = this.planet.material.uniforms;
    const body = planet * this.dim * smoothstep(bang, 0.7, 0.95) * (1 - smoothstep(this.form, 0.12, 0.5));
    w.uAlpha.value = body;
    w.uSizeW.value = 11.6 * this.group.scale.x * (0.6 + 0.4 * smoothstep(bang, 0.7, 1)) * (1 - 0.25 * smoothstep(this.form, 0.12, 0.5));
    this.planet.visible = body > 0.004;
    // Far galaxies need far fewer points; a finished painting only needs them where it is touched.
    const far = camera.distanceTo(this.group.position);
    // nearer things are painted over farther ones
    const order = 1 / (1 + far);
    this.core.renderOrder = order; this.painting.renderOrder = order + 1e-5; this.points.renderOrder = order + 2e-5; this.planet.renderOrder = order + 1e-5;
    const share = this.form > 0.01 ? 1 : THREE.MathUtils.clamp(80 / far, 0.16, 1);
    this.points.geometry.setDrawRange(0, Math.round(this.count * share * quality));
    this.points.visible = !(reveal > 0.995 && this.touch < 0.01);
    this.group.visible = this.dim > 0.004 || this.form > 0.01;
  }

  pointer(v: THREE.Vector2) { this.points.material.uniforms.uPointer.value.lerp(v, 0.25); }

  dispose() {
    this.group.removeFromParent();
    for (const m of [this.points, this.painting, this.core, this.planet]) { m.geometry.dispose(); m.material.dispose(); }
    this.texture.dispose(); this.depth.dispose();
  }
}
