import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { asset, PORTABLE } from '../base';
import { collide, type Stage } from '../ml/collide';
import { useUniverse } from '../universe/context';
import type { Artwork } from '../types';

const SAYS: Record<Stage, string> = {
  load: 'Waking the painting network',
  read: 'Reading how each one was painted',
  paint: 'Painting something that never existed',
};

function Pick({ label, works, value, other, onPick }: { label: string; works: Artwork[]; value: string; other: string; onPick: (id: string) => void }) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const r = row.current, b = r?.querySelector<HTMLElement>('[aria-checked=true]');
    if (r && b) r.scrollTo({ left: b.offsetLeft - r.clientWidth / 2 + b.clientWidth / 2 });
  }, [value]);
  return (
    <div className="pick">
      <h2>{label}: <b>{works.find(w => w.id === value)?.title}</b></h2>
      <div className="strip" role="radiogroup" aria-label={label} ref={row}>
        {works.map(w => (
          <button key={w.id} role="radio" aria-checked={w.id === value} disabled={w.id === other} aria-label={w.title} title={w.title} onClick={() => onPick(w.id)}>
            <img src={asset(w.texture_url ?? w.image_url)} alt="" loading="lazy" />
          </button>
        ))}
      </div>
    </div>
  );
}

export default function Collide() {
  const { world, works } = useUniverse();
  const [query, setQuery] = useSearchParams();
  const usable = works.filter(w => world?.get(w.id));
  const has = (id: string | null) => (id && usable.some(w => w.id === id) ? id : null);
  const a = has(query.get('a')) ?? has('mother-and-calf') ?? usable[0]?.id ?? '';
  const kin = usable.find(w => w.id !== a && w.id === 'red-tide') ?? usable.find(w => w.id !== a);
  const b = (query.get('b') !== a && has(query.get('b'))) || kin?.id || '';
  const [pull, setPull] = useState(0.85);
  const [stage, setStage] = useState<Stage | 'ready' | 'born'>('ready');
  const [error, setError] = useState('');
  const [child, setChild] = useState<HTMLCanvasElement | null>(null);
  const run = useRef(0);
  const busy = stage !== 'ready' && stage !== 'born';

  useEffect(() => {
    if (!world || !a || !b) return;
    run.current++;
    setStage('ready'); setChild(null); setError('');
    world.setMode({ kind: 'collide', a, b, phase: 'ready' });
    if (!query.get('go')) return;
    const t = setTimeout(() => void begin(), 2600); // let the camera arrive first
    return () => clearTimeout(t);
  }, [world, a, b, query.get('go')]);
  useEffect(() => () => { run.current++; }, []);

  async function begin() {
    if (!world) return;
    const mine = ++run.current, start = performance.now();
    setError(''); setChild(null); setStage('load');
    world.setMode({ kind: 'collide', a, b, phase: 'ready' });
    world.setMode({ kind: 'collide', a, b, phase: 'falling' });
    try {
      const made = await collide(world.image(a)!, world.image(b)!, pull, s => mine === run.current && setStage(s));
      await new Promise(r => setTimeout(r, Math.max(0, 4200 - (performance.now() - start)))); // the fall deserves its time
      if (mine !== run.current) return;
      world.bear(made, works.find(w => w.id === b)!.accent);
      world.setMode({ kind: 'collide', a, b, phase: 'born' });
      setChild(made); setStage('born');
    } catch {
      if (mine !== run.current) return;
      world.setMode({ kind: 'collide', a, b, phase: 'ready' });
      setStage('ready');
      setError('The collision did not finish. Try again, or pick another pair.');
    }
  }
  const choose = (x: string, y: string) => setQuery({ a: x, b: y }, { replace: true });
  const save = () => child?.toBlob(blob => {
    if (!blob) return;
    const l = document.createElement('a');
    l.href = URL.createObjectURL(blob);
    l.download = `${a}-meets-${b}.jpg`;
    l.click();
    setTimeout(() => URL.revokeObjectURL(l.href), 5000);
  }, 'image/jpeg', 0.93);
  const name = (id: string) => works.find(w => w.id === id)?.title;

  return (
    <main className="collide">
      <h1>{stage === 'born' ? <>{name(a)}, if it had been painted like {name(b)}</> : 'Two galaxies fall together. A new painting is born.'}</h1>
      <section className="deck" aria-label="Collision controls">
        {busy ? <p role="status" className="busy">{SAYS[stage as Stage]}</p> : <>
          {stage !== 'born' && <div className="picks">
            <Pick label="The subject" works={usable} value={a} other={b} onPick={id => choose(id, b)} />
            <Pick label="The manner" works={usable} value={b} other={a} onPick={id => choose(a, id)} />
          </div>}
          <div className="row"><label className="pull" htmlFor="pull">Whose gravity wins
            <input id="pull" type="range" min={0.2} max={1} step={0.05} value={pull} onChange={e => setPull(+e.target.value)} />
          </label>
            <button className="solid" onClick={() => void begin()}>{stage === 'born' ? 'Collide again' : 'Collide'}</button>
            {stage === 'born' && <button className="line" onClick={() => choose(b, a)}>Swap them</button>}
            {stage === 'born' && <button className="line" onClick={() => { run.current++; setStage('ready'); setChild(null); world?.setMode({ kind: 'collide', a, b, phase: 'ready' }); }}>Pick others</button>}
            {stage === 'born' && !PORTABLE && <button className="line" onClick={save}>Save the picture</button>}
          </div>
          {stage === 'born' && <p className="soft">Made by a neural network on your device, out of two of the artist's works. It is not one of the artist's own.</p>}
          {error && <p role="alert">{error}</p>}
        </>}
      </section>
    </main>
  );
}
