import { asset } from '../base';
import StyleWorker from './style.worker?worker';

export type Stage = 'load' | 'read' | 'paint';
let worker: Worker | null = null, count = 0;
const SIDE = 384;

function pixels(img: CanvasImageSource, w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.imageSmoothingQuality = 'high';
  x.drawImage(img, 0, 0, w, h);
  return x.getImageData(0, 0, w, h);
}

/** Paint `a` in the manner of `b`. `pull` (0..1) is how strongly b's manner wins. */
export async function collide(a: HTMLImageElement, b: HTMLImageElement, pull: number, onStage: (s: Stage) => void): Promise<HTMLCanvasElement> {
  worker ??= new StyleWorker();
  const w = worker, id = ++count;
  const job = {
    id, pull, wasm: asset('/wasm/'), models: asset('/models/'),
    content: pixels(a, SIDE, SIDE).data, contentStyle: pixels(a, 256, 256).data, style: pixels(b, 256, 256).data,
  };
  const rgba = await new Promise<Uint8ClampedArray<ArrayBuffer>>((ok, no) => {
    const fail = (m: string) => { w.removeEventListener('message', hear); w.terminate(); worker = null; no(new Error(m)); };
    const hear = (e: MessageEvent) => {
      if (e.data.id !== id) return;
      if (e.data.stage === 'done') { w.removeEventListener('message', hear); ok(e.data.rgba); }
      else if (e.data.stage === 'error') fail(e.data.message);
      else onStage(e.data.stage);
    };
    w.addEventListener('message', hear);
    w.onerror = e => fail(e.message || 'The painting network stopped');
    w.postMessage(job);
  });
  return finish(a, rgba);
}

/** The network paints 384 px wide. Enlarge it, then lay the original's fine brushwork back on top. */
function finish(a: HTMLImageElement, rgba: Uint8ClampedArray<ArrayBuffer>) {
  const H = Math.min(1200, a.naturalHeight), W = Math.round((H * a.naturalWidth) / a.naturalHeight);
  const small = document.createElement('canvas');
  small.width = small.height = SIDE;
  small.getContext('2d')!.putImageData(new ImageData(rgba, SIDE, SIDE), 0, 0);
  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const x = out.getContext('2d', { willReadFrequently: true })!;
  x.imageSmoothingQuality = 'high';
  x.drawImage(small, 0, 0, W, H);
  const base = x.getImageData(0, 0, W, H), full = pixels(a, W, H).data;
  const soft = document.createElement('canvas');
  soft.width = W; soft.height = H;
  const tiny = document.createElement('canvas');
  tiny.width = Math.round(W / 6); tiny.height = Math.round(H / 6);
  const t = tiny.getContext('2d')!, s = soft.getContext('2d', { willReadFrequently: true })!;
  t.imageSmoothingQuality = s.imageSmoothingQuality = 'high';
  t.drawImage(a, 0, 0, tiny.width, tiny.height);
  s.drawImage(tiny, 0, 0, W, H);
  const low = s.getImageData(0, 0, W, H).data, d = base.data;
  for (let i = 0; i < d.length; i += 4) {
    const detail = 0.55 * (0.3 * (full[i] - low[i]) + 0.59 * (full[i + 1] - low[i + 1]) + 0.11 * (full[i + 2] - low[i + 2]));
    d[i] += detail; d[i + 1] += detail; d[i + 2] += detail;
  }
  x.putImageData(base, 0, 0);
  return out;
}
