import works from './works.json';
import type { Artwork } from './types';

/** Written by `python -m app.forge`; the site runs from this alone when the API is off. */
export const artworks = works as Artwork[];
