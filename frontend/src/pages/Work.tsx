import { useEffect, useRef } from 'react';
import { Link, useParams } from 'react-router-dom';
import { asset } from '../base';
import { useUniverse } from '../universe/context';

export default function Work() {
  const { id } = useParams();
  const { world, works, ask } = useUniverse();
  const flat = useRef<HTMLDialogElement>(null);
  const i = works.findIndex(w => w.id === id), art = works[i];
  useEffect(() => { if (world && id) world.setMode({ kind: 'work', id }); }, [world, id]);

  if (!art) return <main className="sheet"><h1>That painting is not in this sky.</h1><p><Link className="line" to="/sky">See the ones that are</Link></p></main>;
  const near = (art.near ?? []).map(n => works.find(w => w.id === n)).filter(w => !!w);
  const prev = works[(i - 1 + works.length) % works.length], next = works[(i + 1) % works.length];
  return (
    <main className="work">
      {!world && <img className="fallback" src={asset(art.texture_url ?? art.image_url)} alt={art.ai_caption || art.title} />}
      <article>
        <h1>{art.title}</h1>
        <p className="soft">{[art.year_created, art.medium].filter(Boolean).join(', ')}</p>
        {art.ai_caption && <p>{art.ai_caption}</p>}
        {art.artist_note && <blockquote>{art.artist_note}</blockquote>}
        {!!art.tags.length && <div className="tags">{art.tags.map(t => <button key={t} title={`Find more that feel ${t}`} onClick={() => ask(`something else ${t}`)}>{t}</button>)}</div>}
        <div className="row">
          <button className="solid" onClick={() => flat.current?.showModal()}>See it flat</button>
          <Link className="line" to={`/collide?a=${art.id}`}>Collide it</Link>
        </div>
        {!!near.length && <div className="near">
          <h2>Nearest in the sky</h2>
          <div>{near.map(w => <Link key={w.id} to={`/art/${w.id}`}><img src={asset(w.texture_url ?? w.image_url)} alt="" loading="lazy" /><span>{w.title}</span></Link>)}</div>
        </div>}
        <nav className="row pair" aria-label="Other works"><Link to={`/art/${prev.id}`}>Previous</Link><Link to={`/art/${next.id}`}>Next</Link></nav>
      </article>
      <dialog ref={flat} className="flat" onClick={() => flat.current?.close()} aria-label={art.title}>
        <img src={asset(art.image_url)} alt={art.ai_caption || art.title} />
        <button className="solid">Close</button>
      </dialog>
    </main>
  );
}
