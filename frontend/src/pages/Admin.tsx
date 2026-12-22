import { useEffect, useState, type FormEvent } from 'react';
import { Upload, LogOut, Trash2, Eye, EyeOff, LoaderCircle } from 'lucide-react';
import { BASE } from '../api';
import { asset } from '../base';
import type { Artwork } from '../types';

export default function Admin() {
  const [token, setToken] = useState(localStorage.getItem('token') || '');
  const [items, setItems] = useState<Artwork[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function load(t = token) {
    try {
      const r = await fetch(`${BASE}/admin/artworks`, {
        headers: { Authorization: `Bearer ${t}` },
      });
      if (r.ok) setItems((await r.json()).items);
    } catch {}
  }

  useEffect(() => {
    if (token) load();
  }, [token]);

  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const r = await fetch(`${BASE}/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: f.get('username'), password: f.get('password') }),
    });
    if (!r.ok) {
      setError('Those details did not open the studio.');
      return;
    }
    const d = await r.json();
    localStorage.setItem('token', d.access_token);
    setToken(d.access_token);
  }

  async function upload(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget; // React clears currentTarget once we await
    setBusy(true);
    const r = await fetch(`${BASE}/admin/artworks`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: new FormData(form),
    }).catch(() => null);
    setBusy(false);
    if (r?.ok) {
      setError('');
      form.reset();
      load();
    } else {
      setError('Upload failed. Is the backend running?');
    }
  }

  async function patch(id: string, data: Record<string, unknown>) {
    await fetch(`${BASE}/admin/artworks/${id}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    load();
  }

  async function del(id: string) {
    if (confirm('Delete this work and its stored image?')) {
      await fetch(`${BASE}/admin/artworks/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      load();
    }
  }

  if (!token)
    return (
      <main className="sheet admin-login">
        <form onSubmit={login}>
          <h1>Welcome back.</h1>
          <p>Sign in to tend the archive.</p>
          <label>
            Username
            <input name="username" autoComplete="username" />
          </label>
          <label>
            Password
            <input name="password" type="password" autoComplete="current-password" />
          </label>
          {error && <small className="error">{error}</small>}
          <button>Enter the studio</button>
        </form>
      </main>
    );

  return (
    <main className="sheet wide admin">
      <div className="admin-head">
        <div>
          <h1>Tend the archive.</h1>
        </div>
        <button
          onClick={() => {
            localStorage.removeItem('token');
            setToken('');
          }}
        >
          <LogOut size={16} /> Sign out
        </button>
      </div>

      <section className="upload-panel">
        <div>
          <Upload />
          <h2>Add a new work</h2>
          <p>
            Upload a scan or photo. If Claude is connected, it drafts the caption and tags for you to
            check.
          </p>
        </div>
        <form onSubmit={upload}>
          <input required type="file" name="file" accept="image/*" />
          <input required name="title" placeholder="Title" />
          <div>
            <input name="year_created" type="number" placeholder="Year" />
            <input name="medium" placeholder="Medium" />
          </div>
          <button disabled={busy}>
            {busy ? <LoaderCircle className="spin" /> : <Upload size={16} />}{' '}
            {busy ? 'Reading the image\u2026' : 'Create draft'}
          </button>
          {error && <small className="error">{error}</small>}
        </form>
      </section>

      <section className="admin-list">
        <h2>
          Works <span>{items.length}</span>
        </h2>
        {items.map(a => (
          <article key={a.id}>
            <img src={asset(a.image_url)} alt={a.title} />
            <div>
              <h3>{a.title}</h3>
              <p>
                {[a.year_created, a.medium].filter(Boolean).join(', ')}
              </p>
              <div className="tags">
                {a.tags.slice(0, 3).map(t => (
                  <span key={t}>{t}</span>
                ))}
              </div>
            </div>
            <div className="admin-actions">
              <button onClick={() => patch(a.id, { is_published: !a.is_published })}>
                {a.is_published ? <Eye size={16} /> : <EyeOff size={16} />}{' '}
                {a.is_published ? 'Published' : 'Draft'}
              </button>
              <button onClick={() => del(a.id)}>
                <Trash2 size={16} />
              </button>
            </div>
          </article>
        ))}
      </section>
    </main>
  );
}
