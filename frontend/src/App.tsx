import { useEffect, useState } from 'react';
import { Routes, Route, Link, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import Home from './pages/Home';
import Detail from './pages/Detail';
import Explore from './pages/Explore';
import About from './pages/About';
import Admin from './pages/Admin';
import ChatWidget from './components/ChatWidget';

function Header() {
  const [open, setOpen] = useState(false);
  const loc = useLocation();

  useEffect(() => setOpen(false), [loc.pathname]);

  return (
    <header>
      <Link className="brand" to="/">
        <span className="brand-mark">A</span>
        <span>
          anamika<span className="dot">.</span>
        </span>
      </Link>
      <nav className={open ? 'open' : ''}>
        <Link to="/">Collection</Link>
        <Link to="/explore">Style map</Link>
        <Link to="/about">About</Link>
        <Link className="studio-link" to="/admin">
          Studio &nearr;
        </Link>
      </nav>
      <button className="menu" onClick={() => setOpen(!open)} aria-label="Menu">
        {open ? <X /> : <Menu />}
      </button>
    </header>
  );
}

export default function App() {
  return (
    <>
      <Header />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/art/:id" element={<Detail />} />
        <Route path="/explore" element={<Explore />} />
        <Route path="/about" element={<About />} />
        <Route path="/admin" element={<Admin />} />
      </Routes>
      <ChatWidget />
      <footer>
        <div className="brand footer-brand">
          <span className="brand-mark">A</span>anamika<span className="dot">.</span>
        </div>
        <p>Drawn slowly. Seen differently.</p>
        <div>
          <Link to="/">Collection</Link>
          <Link to="/explore">Style map</Link>
          <Link to="/about">About</Link>
        </div>
        <small>&copy; 2026 Anamika Studio</small>
      </footer>
    </>
  );
}
