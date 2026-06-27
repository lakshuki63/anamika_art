import { useState } from 'react';
import { Sparkles, X, Send } from 'lucide-react';
import { chat } from '../api';
import { prompts } from '../data';
import type { ChatMessage } from '../types';

export default function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [msgs, setMsgs] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      content:
        "Hello \u2014 I'm your quiet guide through Anamika's work. Ask me about a feeling, a piece, or how the practice has changed.",
    },
  ]);

  async function send(v = text) {
    if (!v.trim() || loading) return;
    setMsgs(m => [...m, { role: 'user', content: v }]);
    setText('');
    setLoading(true);
    const r = await chat(v);
    setMsgs(m => [...m, { role: 'assistant', content: r.reply }]);
    setLoading(false);
  }

  return (
    <div className="chat-wrap">
      {open && (
        <section className="chat-panel">
          <div className="chat-head">
            <div>
              <span>
                <Sparkles size={14} />
              </span>
              <div>
                <b>Gallery guide</b>
                <small>Grounded in the collection</small>
              </div>
            </div>
            <button onClick={() => setOpen(false)}>
              <X />
            </button>
          </div>

          <div className="messages">
            {msgs.map((m, i) => (
              <div key={i} className={`bubble ${m.role}`}>
                {m.content}
              </div>
            ))}
            {loading && <div className="bubble assistant typing">Thinking through the collection&hellip;</div>}
          </div>

          {msgs.length === 1 && (
            <div className="suggestions">
              {prompts.map(p => (
                <button onClick={() => send(p)} key={p}>
                  {p}
                </button>
              ))}
            </div>
          )}

          <div className="chat-input">
            <input
              value={text}
              onChange={e => setText(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && send()}
              placeholder="Ask about the art\u2026"
            />
            <button onClick={() => send()}>
              <Send size={17} />
            </button>
          </div>
        </section>
      )}

      <button className="chat-button" onClick={() => setOpen(!open)}>
        {open ? <X /> : <Sparkles />}
        <span>{open ? 'Close' : 'Ask the art'}</span>
      </button>
    </div>
  );
}
