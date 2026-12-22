import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Volume2, VolumeX } from 'lucide-react';
import { listArtworks } from './api';
import { hum, sound } from './sound';
import type { Artwork, Plan } from './types';
import { UniverseContext } from './universe/context';
import { World } from './universe/World';
import Muse, { type MuseHandle } from './components/Muse';
import Story from './pages/Story';
import Sky from './pages/Sky';
import Work from './pages/Work';
import Collide from './pages/Collide';
import Works from './pages/Works';
import About from './pages/About';
import Admin from './pages/Admin';

const hex = (c: number[]) => `rgb(${c.map(v => Math.round(Math.min(1, v) * 255)).join(' ')})`;

function Header() {
  const [on, setOn] = useState(false);
  return (
    <header className="top">
      <NavLink className="brand" to="/" aria-label="Anamika, back to the story">Anamika</NavLink>
      <nav>
        <NavLink to="/" end>Story</NavLink>
        <NavLink to="/sky">Sky</NavLink>
        <NavLink to="/collide">Collide</NavLink>
        <NavLink to="/works">Works</NavLink>
        <NavLink to="/about">About</NavLink>
        <button className="icon" aria-pressed={on} aria-label={on ? 'Turn sound off' : 'Turn sound on'} title="Each painting hums its own colours"
          onClick={() => { sound(!on); setOn(!on); }}>
          {on ? <Volume2 size={18} /> : <VolumeX size={18} />}
        </button>
      </nav>
    </header>
  );
}

export default function App() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const muse = useRef<MuseHandle>(null);
  const [world, setWorld] = useState<World | null>(null);
  const [works, setWorks] = useState<Artwork[]>([]);
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState(false);
  const [calm, setCalm] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const { pathname } = useLocation();
  const go = useNavigate();

  useEffect(() => {
    let w: World | null = null, gone = false;
    (async () => {
      const list = await listArtworks();
      if (gone) return;
      setWorks(list);
      try { w = new World(canvas.current!); } catch { setFailed(true); return; }
      let palette: number[][] = [];
      w.onMood = m => {
        const s = document.documentElement;
        s.classList.toggle('on-paper', m.paper);
        if (!m.palette.length) return;
        palette = m.palette;
        m.palette.slice(0, 3).forEach((c, i) => s.style.setProperty(`--pig${i + 1}`, hex(c)));
        hum(palette);
      };
      await w.load(list, (d, n) => setProgress(d / n));
      if (gone) return;
      if (!w.galaxies.length) { setFailed(true); return; }
      w.start();
      setWorld(w);
      if (import.meta.env.DEV) (window as unknown as { world: World }).world = w;
    })();
    return () => { gone = true; w?.dispose(); };
  }, []);

  const still = failed || calm;
  const paged = /^\/(works|about|admin)/.test(pathname);
  useEffect(() => { if (world && (paged || (still && pathname === '/'))) world.setMode({ kind: 'page' }); }, [world, paged, still, pathname]);
  useEffect(() => { if (pathname !== '/') scrollTo(0, 0); }, [pathname]);
  useEffect(() => { if (!world) document.documentElement.classList.toggle('on-paper', pathname === '/' && !still); }, [world, pathname, still]);

  const run = useCallback((p: Plan) => muse.current?.run(p), []);
  const ask = useCallback((t: string) => muse.current?.ask(t), []);
  const value = useMemo(() => ({ world, works, still, setStill: (v: boolean) => setCalm(v), run, ask }), [world, works, still, run, ask]);
  const waiting = !world && !failed && !paged;

  return (
    <UniverseContext.Provider value={value}>
      <canvas ref={canvas} className="universe" aria-hidden="true" hidden={failed} />
      <Header />
      {waiting ? (
        <main className="loading" role="status">
          <p>Grinding the pigments</p>
          <progress value={progress} max={1} aria-label="Paintings loaded" />
        </main>
      ) : (
        <Routes>
          <Route path="/" element={still ? <Works intro /> : <Story />} />
          <Route path="/sky" element={failed ? <Works /> : <Sky />} />
          <Route path="/explore" element={failed ? <Works /> : <Sky />} />
          <Route path="/art/:id" element={<Work />} />
          <Route path="/collide" element={failed ? <Works /> : <Collide />} />
          <Route path="/works" element={<Works />} />
          <Route path="/about" element={<About />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="*" element={<main className="sheet"><h1>Nothing here but dust.</h1><p>That address does not lead to a painting.</p><button className="solid" onClick={() => go('/sky')}>Go to the sky</button></main>} />
        </Routes>
      )}
      {!waiting && !pathname.startsWith('/admin') && <Muse ref={muse} />}
    </UniverseContext.Provider>
  );
}
