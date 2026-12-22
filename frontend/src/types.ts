export type Artwork = {
  id: string;
  title: string;
  /** Null when nobody has said when it was made. */
  year_created: number | null;
  medium: string;
  artist_note: string;
  ai_caption: string;
  tags: string[];
  image_url: string;
  texture_url?: string;
  is_published: boolean;
  x: number;
  y: number;
  accent: string;
  /** Closest works by image embedding, nearest first. */
  near?: string[];
  /** This painting's part in the drop's story. Works without one sit off the path. */
  chapter?: { head: string; body: string };
};

/** One thing the guide does on stage. */
export type Step =
  | { do: 'fly'; id: string; say: string }
  | { do: 'light'; scores: Record<string, number>; say: string }
  | { do: 'collide'; a: string; b: string; say: string };

export type Plan = { reply: string; steps: Step[]; trace: string[]; by: 'claude' | 'device' };
