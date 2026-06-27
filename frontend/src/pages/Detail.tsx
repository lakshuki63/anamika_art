import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, Expand, Share2 } from 'lucide-react';
import { getArtwork, listArtworks } from '../api';
import type { Artwork } from '../types';
import ArtworkCard from '../components/ArtworkCard';

export default function Detail() {
  const { id } = useParams();
  const [art, setArt] = useState<Artwork>();
  const [all, setAll] = useState<Artwork[]>([]);
  const [full, setFull] = useState(false);

  useEffect(() => {
    if (id) getArtwork(id).then(a => a && setArt(a));
    listArtworks().then(setAll);
    window.scrollTo(0, 0);
  }, [id]);

  if (!art) return <main className="loading">Opening the archive&hellip;</main>;

  return (
    <main className="detail">
      <Link to="/" className="back">
        <ArrowLeft size={16} /> Back to collection
      </Link>

      <section className="detail-grid">
        <div className="detail-art" onClick={() => setFull(true)}>
          <img src={art.image_url} alt={art.title} />
          <button>
            <Expand size={16} /> View full screen
          </button>
        </div>

        <aside>
          <span className="kicker">{art.year_created} &middot; Original work</span>
          <h1>{art.title}</h1>
          <p className="medium">{art.medium}</p>
          <div className="rule" />
          <blockquote>&ldquo;{art.artist_note}&rdquo;</blockquote>
          <div className="tags">
            {art.tags.map(t => (
              <span key={t}>{t}</span>
            ))}
          </div>
          <button
            className="share"
            onClick={() => navigator.clipboard?.writeText(location.href)}
          >
            <Share2 size={16} /> Copy link
          </button>
        </aside>
      </section>

      <section className="similar">
        <span className="kicker">Visual echoes</span>
        <h2>Works that speak nearby</h2>
        <div className="art-grid">
          {all
            .filter(a => a.id !== art.id)
            .slice(0, 3)
            .map((a, i) => (
              <ArtworkCard art={a} index={i} key={a.id} />
            ))}
        </div>
      </section>

      {full && (
        <div className="lightbox" onClick={() => setFull(false)}>
          <button>Close &times;</button>
          <img src={art.image_url} alt={art.title} />
        </div>
      )}
    </main>
  );
}
