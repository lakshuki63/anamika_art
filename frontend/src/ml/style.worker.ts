/* Neural style transfer, off the main thread so the galaxies keep turning.
   Two small networks (Ghiasi et al. 2017, as distilled by Magenta):
   the first reads a painting's manner into 100 numbers, the second repaints another picture with them. */
import { loadAndCompile, loadLiteRt, Tensor, type CompiledModel } from '@litertjs/core';

const scope = self as unknown as { importScripts: (u: string) => void; postMessage: (m: unknown, t?: Transferable[]) => void; onmessage: unknown; Module?: { locateFile: (name: string) => string } };
if (import.meta.env.DEV) {
  // Vite's dev server runs workers as modules, where importScripts is not allowed
  scope.importScripts = url => {
    const x = new XMLHttpRequest();
    x.open('GET', url, false);
    x.send();
    (0, eval)(x.responseText);
  };
}

const STYLE = 256, SIDE = 384;
let nets: Promise<[CompiledModel, CompiledModel]> | null = null;

async function load(wasm: string, models: string) {
  // inside a worker the runtime would look for its binary beside this script
  scope.Module = { locateFile: name => wasm + name };
  await loadLiteRt(wasm);
  const read = async (name: string) => {
    const r = await fetch(models + name);
    if (!r.ok) throw new Error(`Could not load ${name}`);
    return new Uint8Array(await r.arrayBuffer());
  };
  const [a, b] = await Promise.all([read('style-predict.tflite'), read('style-transfer.tflite')]);
  return [await loadAndCompile(a, { accelerator: 'wasm' }), await loadAndCompile(b, { accelerator: 'wasm' })] as [CompiledModel, CompiledModel];
}

const floats = (rgba: Uint8ClampedArray) => {
  const out = new Float32Array((rgba.length / 4) * 3);
  for (let i = 0, j = 0; i < rgba.length; i += 4) { out[j++] = rgba[i] / 255; out[j++] = rgba[i + 1] / 255; out[j++] = rgba[i + 2] / 255; }
  return out;
};

async function run(net: CompiledModel, inputs: [Float32Array, number[]][]) {
  const ts = inputs.map(([d, s]) => new Tensor(d, s));
  const [out] = await net.run(ts);
  const data = Float32Array.from(out.toTypedArray() as Float32Array);
  ts.forEach(t => t.delete());
  out.delete();
  return data;
}

type Job = { id: number; wasm: string; models: string; content: Uint8ClampedArray; contentStyle: Uint8ClampedArray; style: Uint8ClampedArray; pull: number };
scope.onmessage = async (e: MessageEvent<Job>) => {
  const j = e.data;
  try {
    scope.postMessage({ id: j.id, stage: nets ? 'read' : 'load' });
    nets ??= load(j.wasm, j.models);
    const [read, paint] = await nets.catch(err => { nets = null; throw err; });
    scope.postMessage({ id: j.id, stage: 'read' });
    const s = await run(read, [[floats(j.style), [1, STYLE, STYLE, 3]]]);
    const own = await run(read, [[floats(j.contentStyle), [1, STYLE, STYLE, 3]]]);
    // whose gravity wins: slide between the painting's own manner and the other's
    const z = s.map((v, i) => v * j.pull + own[i] * (1 - j.pull));
    scope.postMessage({ id: j.id, stage: 'paint' });
    const out = await run(paint, [[floats(j.content), [1, SIDE, SIDE, 3]], [z, [1, 1, 1, 100]]]);
    const rgba = new Uint8ClampedArray(SIDE * SIDE * 4);
    for (let i = 0, k = 0; k < out.length; i += 4) { rgba[i] = out[k++] * 255; rgba[i + 1] = out[k++] * 255; rgba[i + 2] = out[k++] * 255; rgba[i + 3] = 255; }
    scope.postMessage({ id: j.id, stage: 'done', rgba }, [rgba.buffer]);
  } catch (err) {
    scope.postMessage({ id: j.id, stage: 'error', message: (err as Error).message });
  }
};
