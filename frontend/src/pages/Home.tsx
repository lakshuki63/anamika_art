import { useEffect, useState } from 'react';
import { ArrowDown, Search, Sparkles, X } from 'lucide-react';
import ArtworkCard from '../components/ArtworkCard';
import { listArtworks, searchArtworks } from '../api';
import type { Artwork } from '../types';

export default function Home() {
  const [items, setItems] = useState<Artwork[]>([]);
  const [q, setQ] = useState('');
  const [searched, setSearched] = useState(false);

  useEffect(() => {
    listArtworks().then(setItems);
  }, []);

  async function run() {
    if (!q.trim()) return;
    setItems(await searchArtworks(q));
    setSearched(true);
  }

  return (
    <main>
      <section className="hero">
        <div className="eyebrow">
          <span />A living archive &middot; 2020&ndash;2026
        </div>
        <h1>
          Art that remembers
          <br />
          <em>how it felt.</em>
        </h1>
        <p className="hero-copy">
          A collection of drawings, fragments, and visual thoughts&mdash;explored not just by what
          they are, but by the feeling they leave behind.
        </p>
        <div className="vibe-search">
          <Sparkles size={18} />
          <input
            value={q}
            onChange={e => setQ(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && run()}
            placeholder='Try "quiet and a little strange"'
          />
          <button onClick={run}>
            Search by feeling <Search size={17} />
          </button>
        </div>
        <div className="search-hints">
          Try{' '}
          <button
            onClick={() => {
              setQ('dark and restless');
              setTimeout(run);
            }}
          >
            dark &amp; restless
          </button>
          <button
            onClick={() => {
              setQ('calm and minimal');
              setTimeout(run);
            }}
          >
            calm &amp; minimal
          </button>
          <button
            onClick={() => {
              setQ('vibrant geometry');
              setTimeout(run);
            }}
          >
            vibrant geometry
          </button>
        </div>
        <a href="#collection" className="scroll-note">
          <ArrowDown /> Scroll to wander
        </a>
      </section>

      <section id="collection" className="collection">
        <div className="section-heading">
          <div>
            <span className="kicker">Selected works</span>
            <h2>{searched ? 'What the feeling found' : 'The collection'}</h2>
          </div>
          {searched ? (
            <button
              className="clear"
              onClick={() => {
                setQ('');
                setSearched(false);
                listArtworks().then(setItems);
              }}
            >
              <X size={15} /> Clear search
            </button>
          ) : (
            <p>{String(items.length).padStart(2, '0')} works in the archive</p>
          )}
        </div>
        <div className="art-grid">
          {items.map((a, i) => (
            <ArtworkCard art={a} index={i} key={a.id} />
          ))}
        </div>
      </section>

      <section className="map-tease">
        <div>
          <span className="kicker">A different way in</span>
          <h2>
            See the work
            <br />
            as a <em>constellation.</em>
          </h2>
          <p>
            Every piece plotted by visual similarity. Nearby works share a language&mdash;even when
            they were made years apart.
          </p>
          <a href="/explore">Enter the style map &rarr;</a>
        </div>
        <div className="mini-map">
          {items.map((a, i) => (
            <span
              key={a.id}
              style={{ left: `${a.x}%`, top: `${a.y}%`, background: a.accent }}
            >
              <img src={a.image_url} alt={a.title} />
              <i>{String(i + 1).padStart(2, '0')}</i>
            </span>
          ))}
        </div>
      </section>
    </main>
  );
}
