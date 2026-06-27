import type { Artwork } from './types';

export const artworks: Artwork[] = [
  {
    id: 'quiet-orbit',
    title: 'Quiet Orbit',
    year_created: 2021,
    medium: 'Graphite & watercolor on paper',
    artist_note: 'I kept returning to the circle as a form of attention: complete, but never closed. The blue arrived late, almost like weather.',
    ai_caption: 'A graphite orbit floats through quiet washes of blue and rust.',
    tags: ['calm', 'minimal', 'geometric', 'monochrome', 'meditative'],
    image_url: '/art/quiet-orbit.png',
    is_published: true,
    x: 22,
    y: 66,
    accent: '#6c7c92'
  },
  {
    id: 'fault-lines',
    title: 'Fault Lines',
    year_created: 2022,
    medium: 'Ink & dry brush on paper',
    artist_note: 'Made quickly during a season when every decision felt sharp. The red line is not a wound; it is a direction.',
    ai_caption: 'Black gestures collide around a decisive vermilion line.',
    tags: ['chaotic', 'dark', 'ink', 'expressive', 'abstract'],
    image_url: '/art/fault-lines.png',
    is_published: true,
    x: 76,
    y: 24,
    accent: '#d7432f'
  },
  {
    id: 'the-listener',
    title: 'The Listener',
    year_created: 2024,
    medium: 'Graphite, ink & gouache',
    artist_note: 'A portrait about the kind of listening that changes your shape. The plants are less decoration than a second nervous system.',
    ai_caption: 'A quiet profile dissolves into a nocturnal garden of leaves and moons.',
    tags: ['surreal', 'organic', 'figurative', 'dark', 'tender'],
    image_url: '/art/the-listener.png',
    is_published: true,
    x: 65,
    y: 72,
    accent: '#4e5f56'
  },
  {
    id: 'after-rain',
    title: 'After Rain',
    year_created: 2025,
    medium: 'Watercolor & colored pencil',
    artist_note: 'I wanted to paint the city without painting a city—only the way light pools after rain and makes every hard edge briefly generous.',
    ai_caption: 'Translucent towers of blue and amber shimmer like rain-lit streets.',
    tags: ['vibrant', 'geometric', 'watercolor', 'luminous', 'urban'],
    image_url: '/art/after-rain.png',
    is_published: true,
    x: 37,
    y: 30,
    accent: '#16869a'
  }
];

export const prompts = [
  'Show me something quiet',
  'Which work feels most restless?',
  'How has the style changed?'
];
