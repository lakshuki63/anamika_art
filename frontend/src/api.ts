import { artworks as fallback } from './data';
import type { Artwork } from './types';

const BASE = import.meta.env.VITE_API_URL || '/api';

async function json<T>(path: string, options?: RequestInit): Promise<T> {
  const r = await fetch(`${BASE}${path}`, options);
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export async function listArtworks(): Promise<Artwork[]> {
  try {
    const d = await json<{ items: Artwork[] }>('/artworks');
    return d.items.length ? d.items : fallback;
  } catch {
    return fallback;
  }
}

export async function getArtwork(id: string) {
  try {
    return await json<Artwork>(`/artworks/${id}`);
  } catch {
    return fallback.find(a => a.id === id);
  }
}

export async function searchArtworks(q: string) {
  try {
    return (await json<{ items: Artwork[] }>(`/search?q=${encodeURIComponent(q)}`)).items;
  } catch {
    const words = q.toLowerCase().split(/\s+/);
    return fallback
      .map(a => ({
        ...a,
        score: words.reduce(
          (s, w) =>
            s +
            ((a.tags.join(' ') + ' ' + a.artist_note + ' ' + a.title)
              .toLowerCase()
              .includes(w)
              ? 1
              : 0),
          0
        ),
      }))
      .sort((a, b) => (b as any).score - (a as any).score);
  }
}

export async function chat(message: string, artwork_id?: string) {
  try {
    return await json<{ reply: string }>('/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, artwork_id }),
    });
  } catch {
    const q = message.toLowerCase();
    if (q.includes('change') || q.includes('evol'))
      return {
        reply: 'The work moves from the spare, circular attention of Quiet Orbit toward richer figuration in The Listener and finally the luminous geometry of After Rain. The palette opens up over time, while the interest in structure remains.',
      };
    const a =
      fallback.find(x => (artwork_id ? x.id === artwork_id : q.includes(x.title.toLowerCase()))) ||
      fallback.find(x => x.tags.some(t => q.includes(t))) ||
      fallback[2];
    return {
      reply: `I'd begin with ${a!.title} (${a!.year_created}). ${a!.ai_caption} The artist writes: "${a!.artist_note}"`,
    };
  }
}

export { BASE };
