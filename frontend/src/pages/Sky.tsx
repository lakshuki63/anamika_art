import { useEffect, useRef, type PointerEvent, type WheelEvent } from 'react';
import { Link } from 'react-router-dom';
import { useUniverse } from '../universe/context';

export default function Sky() {
  const { world, works } = useUniverse();
  const labels = useRef<Record<string, HTMLAnchorElement | null>>({});
  const held = useRef(new Map<number, { x: number; y: number }>());

  useEffect(() => {
    if (!world) return;
    world.setMode({ kind: 'sky' });
    world.onLabels = list => {
      const taken: { x: number; y: number }[] = [];
      for (const l of [...list].sort((a, b) => a.near - b.near)) {
        const el = labels.current[l.id];
        if (!el) continue;
        const off = l.near < 0 || l.x < 0 || l.y < 60 || l.x > innerWidth || l.y > innerHeight;
        el.style.visibility = off ? 'hidden' : 'visible';
        el.style.transform = `translate(${l.x}px, ${l.y}px)`;
        el.style.setProperty('--r', `${Math.max(22, Math.min(110, l.r))}px`);
        // names give way to closer names; a galaxy shows its name when pointed at
        const crowded = taken.some(t => Math.abs(t.x - l.x) < 150 && Math.abs(t.y - l.y) < 26);
        el.classList.toggle('quiet', crowded);
        if (!crowded && !off) taken.push(l);
      }
    };
    return () => { world.onLabels = undefined; };
  }, [world]);

  const down = (e: PointerEvent) => { e.currentTarget.setPointerCapture(e.pointerId); held.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); };
  const move = (e: PointerEvent) => {
    const p = held.current.get(e.pointerId);
    if (!p) return;
    if (held.current.size === 2) {
      const o = [...held.current].find(([id]) => id !== e.pointerId)![1];
      world?.zoom(Math.hypot(p.x - o.x, p.y - o.y) / Math.max(1, Math.hypot(e.clientX - o.x, e.clientY - o.y)));
    } else world?.drag(e.clientX - p.x, e.clientY - p.y);
    held.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const up = (e: PointerEvent) => held.current.delete(e.pointerId);

  return (
    <main className="sky">
      <h1 className="unseen">The sky</h1>
      <div className="grab" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onWheel={(e: WheelEvent) => world?.zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.0016))} />
      {works.map(w => (
        <Link key={w.id} to={`/art/${w.id}`} className="star" ref={el => { labels.current[w.id] = el; }}
          onPointerEnter={() => world?.hover(w.id)} onPointerLeave={() => world?.hover(null)} onFocus={() => world?.hover(w.id)} onBlur={() => world?.hover(null)}>
          <span>{w.title}</span>
        </Link>
      ))}
      <p className="hint">{works.length} paintings, {works.length} galaxies. The ones that look alike sit close together. <span className="mouse">Point at one to gather it into its picture. </span>Drag to turn, <span className="mouse">scroll</span><span className="finger">pinch</span> to move nearer.</p>
    </main>
  );
}
