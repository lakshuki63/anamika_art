import { askServer } from '../api';
import type { Artwork, Plan, Step } from '../types';
import { closeness, encode } from './encoder';

/* The guide. It turns a sentence into a plan of things to do in the sky.
   With a key on the server, Claude plans. Without one, this small planner does the
   same job on the device: split the request, read each part's intent, retrieve, act. */

const INTENTS: Record<'collide' | 'evolve' | 'tour' | 'feel', string[]> = {
  collide: ['mix two paintings together', 'combine these two artworks', 'crash one painting into another', 'merge them into something new'],
  evolve: ['how has the style changed over time', 'show me the oldest work and then the newest', 'how did the art evolve through the years'],
  tour: ['show me everything', 'take me on a tour of all the paintings', 'guide me around the whole collection'],
  feel: ['show me something calm', 'which painting feels lonely', 'I want to see something angry', 'find a painting with the sea', 'I feel sad today'],
};
const KEYS: [keyof typeof INTENTS, RegExp][] = [
  ['collide', /\b(collide|crash|mix|merge|combine|blend|fuse|smash)\b|\b(painted|drawn|looked|done|repaint\w*) (it )?(like|as|in the style of)\b/i],
  ['evolve', /\b(evol\w*|over time|over the years|changed?|oldest|newest|progress\w*)\b/i],
  ['tour', /\b(tour|everything|all (the |of the )?(works?|paintings?|art)|show me around)\b/i],
];

/* Raw sentence vectors all point roughly the same way, and a few paintings sit close to every
   question. So: measure from the average, then take away how much each work is liked by everything. */
const ORDINARY = ['joy', 'sadness', 'anger', 'calm', 'love', 'fear', 'the sea', 'an animal', 'a face', 'night', 'bright colours', 'a god', 'a child', 'music', 'a hero', 'something strange', 'home', 'energy'];
const STOP = new Set('a an the of to in on at and or but is are was were be i im am me my it its this that with for from so very feel feels feeling something someone anything show find want like closest thing painting picture art today need'.split(' '));
const words = (t: string) => t.toLowerCase().split(/[^a-z]+/).filter(w => w.length > 2 && !STOP.has(w)).map(w => w.replace(/(?:iness|ing|ful|ness|ly|y|ed|es|s|e)$/, ''));

type Read = { parts: Float32Array[]; bias: number; words: Set<string>; title: Set<string> };
let shelf: { key: string; mean: Float32Array; reads: Map<string, Read> } | null = null;

const from = (v: Float32Array, mean: Float32Array) => {
  const o = v.map((x, i) => x - mean[i]);
  const l = Math.hypot(...o) || 1;
  return o.map(x => x / l);
};
const nearness = (q: Float32Array, parts: Float32Array[]) => {
  const c = parts.map(p => closeness(q, p));
  return 0.45 * c[0] + 0.55 * Math.max(...c.slice(1), c[0]);
};
async function read(works: Artwork[]) {
  const key = works.map(w => w.id).join();
  if (shelf?.key === key) return shelf;
  const raw = await Promise.all(works.map(w => Promise.all([`${w.title}. ${w.ai_caption}`, w.title, ...w.tags].map(encode))));
  const usual = await Promise.all(ORDINARY.map(encode));
  const all = [...raw.flat(), ...usual], mean = new Float32Array(all[0].length);
  for (const v of all) for (let i = 0; i < v.length; i++) mean[i] += v[i] / all.length;
  const reads = new Map<string, Read>(), qs = usual.map(q => from(q, mean));
  works.forEach((w, i) => {
    const parts = raw[i].map(v => from(v, mean));
    reads.set(w.id, {
      parts, bias: qs.reduce((s, q) => s + nearness(q, parts), 0) / qs.length,
      words: new Set(words(`${w.ai_caption} ${w.tags.join(' ')} ${w.artist_note}`)), title: new Set(words(w.title)),
    });
  });
  return (shelf = { key, mean, reads });
}

/** How strongly each work answers a request: by meaning, and by the words they share. */
export async function feel(query: string, works: Artwork[]): Promise<Record<string, number>> {
  const { mean, reads } = await read(works);
  const q = from(await encode(query), mean), asked = words(query), out: Record<string, number> = {};
  const each = await Promise.all(asked.map(async w => from(await encode(w), mean)));
  for (const w of works) {
    const r = reads.get(w.id)!;
    const meaning = nearness(q, r.parts) - r.bias;
    const single = each.length > 1 ? each.reduce((s, e) => s + nearness(e, r.parts) - r.bias, 0) / each.length : meaning;
    const shared = asked.reduce((s, a) => s + (r.title.has(a) ? 0.5 : r.words.has(a) ? 0.4 : 0), 0);
    out[w.id] = Math.max(0, 0.25 + 0.6 * meaning + 0.4 * single + shared + (query.toLowerCase().includes(w.title.toLowerCase()) ? 1 : 0));
  }
  return out;
}
const best = (s: Record<string, number>, skip?: string) =>
  Object.entries(s).filter(([id]) => id !== skip).sort((a, b) => b[1] - a[1])[0]?.[0];

async function intent(text: string): Promise<keyof typeof INTENTS> {
  const key = KEYS.find(([, r]) => r.test(text));
  if (key) return key[0];
  const q = await encode(text);
  const near = async (name: keyof typeof INTENTS) => Math.max(...await Promise.all(INTENTS[name].map(async l => closeness(q, await encode(l)))));
  // a feeling is the usual request, so anything else has to be clearly nearer
  let top: keyof typeof INTENTS = 'feel', score = Math.max(0.5, await near('feel')) + 0.06;
  for (const name of ['collide', 'evolve', 'tour'] as const) { const c = await near(name); if (c > score) { score = c; top = name; } }
  return top;
}

async function plan(text: string, works: Artwork[], here: string | null): Promise<Plan> {
  const by = new Map(works.map(w => [w.id, w]));
  const steps: Step[] = [], trace: string[] = [];
  let last = here;
  const parts = text.split(/\s*(?:[.;!?]+|,?\s*\b(?:and then|then|after that)\b)\s*/i).filter(p => p.length > 2);
  for (const part of parts.length ? parts : [text]) {
    const want = await intent(part);
    if (want === 'evolve' || want === 'tour') {
      // only works with a known year can say anything about change
      const dated = works.filter(w => w.year_created).sort((a, b) => a.year_created! - b.year_created!);
      const old = want === 'evolve' && dated.length > 1;
      const stops = old ? [dated[0], dated[(dated.length / 2) | 0], dated[dated.length - 1]].filter((w, i, a) => a.indexOf(w) === i) : works.slice(0, 8);
      trace.push(old ? `Sorted the ${dated.length} dated works by year` : `Planned a route past ${stops.length} galaxies`);
      stops.forEach((w, i) => steps.push({ do: 'fly', id: w.id, say: old ? `${w.year_created}: ${w.title}.` : `Stop ${i + 1} of ${stops.length}: ${w.title}.` }));
      last = stops[stops.length - 1]?.id ?? last;
    } else if (want === 'collide') {
      const named = works.filter(w => part.toLowerCase().includes(w.title.toLowerCase())).map(w => w.id);
      const [l, r] = part.replace(/^.*?\b(collide|crash|mix|merge|combine|blend|fuse|smash)\b|^what if\b/i, '').split(/\b(?:into|with|and|against|to|(?:was |were |is )?(?:painted|drawn|looked|done|repainted) (?:it )?(?:like|as|in the style of))\b/i);
      const it = /\b(it|this|that)\b/i.test(l ?? '') && last;
      const a = named[0] ?? (it || best(await feel(l?.trim() || part, works)));
      const b = named[1] ?? best(await feel(r?.trim() || part, works), a ?? undefined);
      if (a && b && a !== b) {
        trace.push(`Chose ${by.get(a)!.title} and ${by.get(b)!.title}`, 'Set them on a collision course');
        steps.push({ do: 'collide', a, b, say: `${by.get(a)!.title} is about to meet ${by.get(b)!.title}.` });
      }
    } else {
      const scores = await feel(part, works), id = best(scores, /\b(other|else|another|different)\b/i.test(part) ? last ?? undefined : undefined);
      if (!id) continue;
      trace.push(`Compared "${part}" with ${works.length} works`, `Closest: ${by.get(id)!.title}`);
      steps.push({ do: 'light', scores, say: 'The brighter a galaxy, the closer it is to what you said.' });
      steps.push({ do: 'fly', id, say: `${by.get(id)!.title} is the closest I have to "${part.trim()}".` });
      last = id;
    }
  }
  return { reply: steps[0]?.say ?? 'I could not find a way through that one. Try a feeling, a colour, or a title.', steps, trace, by: 'device' };
}

export async function ask(text: string, works: Artwork[], here: string | null): Promise<Plan> {
  const p = await askServer(text, here);
  if (p) {
    const ids = new Set(works.map(w => w.id));
    p.steps = p.steps.filter(s => (s.do === 'fly' ? ids.has(s.id) : s.do === 'collide' ? ids.has(s.a) && ids.has(s.b) : true));
    return p;
  }
  return plan(text, works, here);
}
