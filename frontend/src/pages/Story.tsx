import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useUniverse } from '../universe/context';
import { CHAPTER, PROLOGUE, chapterAt, storyLength } from '../universe/World';

let remembered = 0; // coming back from a painting returns you to the same moment

export default function Story() {
  const { world, works } = useUniverse();
  const path = useMemo(() => works.filter(w => w.chapter && world?.path.some(g => g.art.id === w.id)), [works, world]);
  const cues = useRef<HTMLElement[]>([]);
  const [now, setNow] = useState(-1);
  const n = path.length, end = PROLOGUE + n * CHAPTER;

  useEffect(() => {
    if (!world) return;
    const read = () => {
      const t = scrollY / innerHeight;
      remembered = scrollY;
      world.setMode({ kind: 'story', t });
      for (const el of cues.current) {
        if (!el) continue;
        const from = +el.dataset.from!, to = +el.dataset.to!;
        const o = Math.min(1, Math.max(0, Math.min((t - from) / 0.16, (to - t) / 0.16)));
        el.style.opacity = String(o);
        el.style.transform = `translateY(${(t < (from + to) / 2 ? 1 - o : o - 1) * 26}px)`;
        el.inert = o < 0.4;
      }
      setNow(Math.floor((t - PROLOGUE - 0.4) / CHAPTER));
    };
    scrollTo(0, remembered);
    read();
    addEventListener('scroll', read, { passive: true });
    addEventListener('resize', read);
    return () => { removeEventListener('scroll', read); removeEventListener('resize', read); };
  }, [world, n]);

  const cue = (i: number, from: number, to: number) => ({
    ref: (el: HTMLElement | null) => { if (el) cues.current[i] = el; }, 'data-from': from, 'data-to': to,
  });
  const jump = (t: number) => scrollTo({ top: t * innerHeight, behavior: 'instant' });

  return (
    <main className="story" style={{ height: `${(storyLength(n) + 1) * 100}vh` }}>
      <section className="cue opening" {...cue(0, -1, 0.5)}>
        <h1>Before there was a sky, there was a sheet of paper.</h1>
        <p>Scroll to let go of the drop.</p>
      </section>
      <section className="cue opening" {...cue(1, 0.62, 1.2)}><h2>Then one drop fell.</h2></section>
      <section className="cue mid" {...cue(2, 1.95, 2.75)}><h2>It had no name. It had every colour.</h2></section>
      {path.map((w, i) => {
        const s = PROLOGUE + i * CHAPTER;
        return (
          <section className="cue chapter" key={w.id} {...cue(3 + i, s + 0.8, s + CHAPTER - 0.45)}>
            <h2>{w.chapter!.head}</h2>
            <p>{w.chapter!.body}</p>
            <p className="plate"><Link to={`/art/${w.id}`}>{w.title}{w.year_created ? `, ${w.year_created}` : ''}</Link>{i === 0 && <span>Move across the painting. It comes apart.</span>}</p>
          </section>
        );
      })}
      <section className="cue mid" {...cue(3 + n, end + 0.3, end + 1.15)}><h2>It never did find a name.</h2></section>
      <section className="cue opening" {...cue(4 + n, end + 2.35, 999)}>
        <h2>It had been every colour instead.</h2>
        <p>Anamika means the one without a name. Look into the drop: all of it is still in there.</p>
        <div className="row">
          <Link className="solid" to="/sky">Roam the sky</Link>
          <Link className="line" to="/collide">Collide two paintings</Link>
          <button className="line" onClick={() => jump(0)}>Begin again</button>
        </div>
      </section>
      <nav className="thread" aria-label="Chapters">
        {path.map((w, i) => (
          <button key={w.id} aria-label={w.chapter!.head} aria-current={now === i ? 'step' : undefined} onClick={() => jump(chapterAt(i))}><span>{w.title}</span></button>
        ))}
      </nav>
    </main>
  );
}
