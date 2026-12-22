import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, X } from 'lucide-react';
import { ask as think } from '../ml/muse';
import { wake } from '../ml/encoder';
import { useUniverse } from '../universe/context';
import type { Plan, Step } from '../types';

export type MuseHandle = { ask: (text: string) => void; run: (plan: Plan) => void };
const IDEAS = ['something peaceful, like evening', 'I feel angry today', 'the closest thing to space, then collide it with the sea', 'how has the style changed?'];

/** The guide: say something, watch it plan, then follow it from painting to painting. */
const Muse = forwardRef<MuseHandle>(function Muse(_, ref) {
  const { world, works } = useUniverse();
  const go = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [at, setAt] = useState(0);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const turn = useRef(0);

  function act(s: Step) {
    if (s.do === 'fly') go(`/art/${s.id}`);
    else if (s.do === 'light') { world?.light(s.scores); go('/sky'); }
    else go(`/collide?a=${s.a}&b=${s.b}&go=1`);
  }
  function run(p: Plan) {
    setPlan(p); setAt(0); setOpen(true);
    if (p.steps[0]) act(p.steps[0]);
  }
  function next(p: Plan, i: number) { if (p.steps[i]) { setAt(i); act(p.steps[i]); } }

  async function ask(t: string) {
    if (!t.trim() || busy) return;
    const mine = ++turn.current;
    setText(t); setOpen(true); setBusy(true); setPlan(null); setError('');
    try {
      const p = await think(t.trim().slice(0, 400), works, pathname.match(/^\/art\/(.+)/)?.[1] ?? null);
      if (mine === turn.current) run(p);
    } catch {
      if (mine === turn.current) setError('The language network did not load. Check your connection and ask again.');
    } finally { if (mine === turn.current) setBusy(false); }
  }
  useImperativeHandle(ref, () => ({ ask, run }));

  // lighting the sky is a glance, not a stop: move on by itself
  useEffect(() => {
    if (!plan || plan.steps[at]?.do !== 'light' || !plan.steps[at + 1]) return;
    const t = setTimeout(() => next(plan, at + 1), 4600);
    return () => clearTimeout(t);
  }, [plan, at]);
  useEffect(() => { if (open && !plan) input.current?.focus(); }, [open, plan]);

  function close() { turn.current++; setOpen(false); setPlan(null); setText(''); setBusy(false); setError(''); world?.light(null); }

  if (!open) return <button className={`muse-open${pathname === '/collide' ? ' high' : ''}`} onClick={() => { setOpen(true); wake().catch(() => {}); }}>Tell the sky how you feel</button>;
  const step = plan?.steps[at], more = plan && at + 1 < plan.steps.length;
  return (
    <section className={`muse${pathname === '/collide' ? ' high' : ''}`} aria-label="Guide">
      <form onSubmit={e => { e.preventDefault(); void ask(text); }}>
        <input ref={input} id="muse-input" value={text} maxLength={400} onChange={e => setText(e.target.value)} placeholder="A feeling, a colour, a wish" aria-label="Tell the sky how you feel" />
        <button className="icon" aria-label="Ask" disabled={busy || !text.trim()}><ArrowRight size={18} /></button>
        <button className="icon" type="button" aria-label="Close the guide" onClick={close}><X size={18} /></button>
      </form>
      <div aria-live="polite">
        {busy && <p className="soft">Reading it, and comparing it with {works.length} works</p>}
        {error && <p>{error}</p>}
        {plan && <>
          <p>{plan.by === 'claude' && at === 0 && plan.reply ? plan.reply : step?.say ?? plan.reply}</p>
          <ol className="trace">{plan.trace.slice(0, 5).map((t, i) => <li key={i}>{t}</li>)}</ol>
          {more && step?.do !== 'light' && <button className="line" onClick={() => next(plan, at + 1)}>Next stop <ArrowRight size={15} /></button>}
        </>}
      </div>
      {!plan && !busy && <div className="ideas">{IDEAS.map(i => <button key={i} onClick={() => void ask(i)}>{i}</button>)}</div>}
    </section>
  );
});
export default Muse;
