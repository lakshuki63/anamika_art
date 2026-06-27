import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import type { Artwork } from '../types';

export default function ArtworkCard({ art, index = 0 }: { art: Artwork; index?: number }) {
  return (
    <Link to={`/art/${art.id}`} className={`art-card card-${index % 4}`}>
      <div className="art-image">
        <img src={art.image_url} alt={art.title} />
        <span className="view-pill">
          View work <ArrowUpRight size={14} />
        </span>
      </div>
      <div className="art-meta">
        <div>
          <h3>{art.title}</h3>
          <p>{art.medium}</p>
        </div>
        <span>{art.year_created}</span>
      </div>
    </Link>
  );
}
