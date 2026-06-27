export type Artwork = {
  id: string;
  title: string;
  year_created: number;
  medium: string;
  artist_note: string;
  ai_caption: string;
  tags: string[];
  image_url: string;
  is_published: boolean;
  x: number;
  y: number;
  accent: string;
};

export type ChatMessage = {
  role: 'user' | 'assistant';
  content: string;
};
