import { artworks as bundled } from './data';
import { PORTABLE } from './base';
import type { Artwork, Plan } from './types';

export const BASE = import.meta.env.VITE_API_URL || '/api';

async function json<T>(path: string, options?: RequestInit): Promise<T> {
  const r = await fetch(`${BASE}${path}`, options);
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
  if (!r.headers.get('content-type')?.includes('json')) throw new Error('No API here');
  return r.json();
}

/** Works from the API when it is running, otherwise the ones built into the site. */
export async function listArtworks(): Promise<Artwork[]> {
  let items = bundled;
  if (!PORTABLE) {
    try {
      const d = await json<{ items: Artwork[] }>('/artworks?limit=100', { signal: AbortSignal.timeout(4000) });
      // the database holds the words; the forge holds positions, neighbours and story chapters
      if (d.items.length) items = d.items.map(a => {
        const forged = bundled.find(b => b.id === a.id);
        return forged ? { ...forged, ...a, x: forged.x, y: forged.y, accent: forged.accent } : a;
      });
    } catch { /* offline: use the bundled works */ }
  }
  // the order of works.json is the order of the story; anything newer goes last
  const at = (a: Artwork) => { const i = bundled.findIndex(b => b.id === a.id); return i < 0 ? 1e6 : i; };
  return [...items].sort((a, b) => at(a) - at(b));
}

let serverGuide = !PORTABLE;
/** Ask Claude, through our own backend. Null means it is not there, so think on this device. */
export async function askServer(message: string, here: string | null): Promise<Plan | null> {
  if (!serverGuide) return null;
  try {
    return await json<Plan>('/muse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, here }),
      signal: AbortSignal.timeout(45000),
    });
  } catch (e) {
    // 503 is "no key configured"; do not keep knocking
    if (/^(503|404|No API)|No API here|Failed to fetch/.test(String((e as Error).message))) serverGuide = false;
    return null;
  }
}
