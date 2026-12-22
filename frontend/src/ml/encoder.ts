import type { TextEmbedder } from '@mediapipe/tasks-text';
import { asset } from '../base';

/* Universal Sentence Encoder, running in the visitor's browser: nothing they type has to leave it. */
let net: Promise<TextEmbedder> | null = null;
const seen = new Map<string, Float32Array>();

export function wake() {
  net ??= (async () => {
    const { TextEmbedder } = await import('@mediapipe/tasks-text');
    return TextEmbedder.createFromOptions(
      { wasmLoaderPath: asset('/wasm/text_wasm_internal.js'), wasmBinaryPath: asset('/wasm/text_wasm_internal.wasm') },
      { baseOptions: { modelAssetPath: asset('/models/sentence-encoder.tflite') }, l2Normalize: true },
    );
  })().catch(e => { net = null; throw e; });
  return net;
}

export async function encode(text: string): Promise<Float32Array> {
  const hit = seen.get(text);
  if (hit) return hit;
  const v = Float32Array.from((await wake()).embed(text).embeddings[0].floatEmbedding ?? []);
  seen.set(text, v);
  return v;
}

export const closeness = (a: Float32Array, b: Float32Array) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
};
