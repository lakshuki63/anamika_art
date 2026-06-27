import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { artworks as fallback } from '../data';
import { listArtworks } from '../api';
import type { Artwork } from '../types';

export default function Explore() {
  const [items, setItems] = useState<Artwork[]>(fallback);
  const [active, setActive] = useState<Artwork | null>(null);

  useEffect(() => {
    listArtworks().then(setItems);
  }, []);

  return (
    <main className="explore">
      <div className="explore-title">
        <span className="kicker">The visual landscape</span>
        <h1>
          A map of
          <br />
          <em>becoming.</em>
        </h1>
        <p>
          Distance means resemblance. Pieces that sit close together share visual rhythms, moods,
          and materials.
        </p>
      </div>

      <div className="map-frame">
        <div className="map-axis y">organic &larr; visual language &rarr; geometric</div>
        <div className="map-axis x">quiet &larr; emotional temperature &rarr; vivid</div>

        {items.map((a, i) => (
          <button
            key={a.id}
            className={`map-point ${active?.id === a.id ? 'active' : ''}`}
            style={{ left: `${a.x}%`, top: `${a.y}%`, borderColor: a.accent }}
            onClick={() => setActive(a)}
          >
            <img src={a.image_url} alt={a.title} />
            <span>{String(i + 1).padStart(2, '0')}</span>
          </button>
        ))}

        {active && (
          <div className="map-card">
            <img src={active.image_url} alt={active.title} />
            <div>
              <small>
                {active.year_created} &middot; {active.medium}
              </small>
              <h3>{active.title}</h3>
              <Link to={`/art/${active.id}`}>View work &rarr;</Link>
            </div>
          </div>
        )}

        <div className="year-legend">
          <span>2021</span>
          <i />
          <span>2025</span>
        </div>
      </div>
    </main>
  );
}
