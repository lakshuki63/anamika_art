import { Link } from 'react-router-dom';
import { asset } from '../base';
import { useUniverse } from '../universe/context';

/** Every painting, plainly. Also what a visitor sees first if they prefer less motion or have no WebGL. */
export default function Works({ intro }: { intro?: boolean }) {
  const { works, world, setStill } = useUniverse();
  return (
    <main className="sheet wide">
      <h1>All the works</h1>
      {intro && world && <p>Your device asks for less motion, so here are the paintings on their own. <button className="line" onClick={() => setStill(false)}>Play the animated story</button></p>}
      <div className="wall">
        {works.map(w => (
          <Link key={w.id} to={`/art/${w.id}`}>
            <img src={asset(w.texture_url ?? w.image_url)} alt={w.ai_caption || w.title} loading="lazy" />
            <h2>{w.title}</h2>
            <p>{[w.year_created, w.medium].filter(Boolean).join(', ')}</p>
          </Link>
        ))}
      </div>
    </main>
  );
}
