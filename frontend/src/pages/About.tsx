import { Link } from 'react-router-dom';

export default function About() {
  return (
    <main className="about">
      <section>
        <span className="kicker">About the practice</span>
        <h1>
          Drawing is how I
          <br />
          <em>listen back.</em>
        </h1>
        <p className="lede">
          Anamika is an evolving studio practice shaped by observation, memory, and the small
          negotiations between control and accident.
        </p>
      </section>

      <section className="about-body">
        <div className="about-shape">
          <span>A</span>
        </div>
        <div>
          <p>
            The work moves between graphite, ink, watercolor, and digital fragments. Each piece
            begins without a fixed destination&mdash;only a question about a shape, a tension, or a
            feeling that has not found language yet.
          </p>
          <p>
            This archive uses machine vision as another way of looking. Not to explain the work, but
            to reveal quiet relationships across years: recurring gestures, shared moods, and visual
            echoes the artist may not have noticed alone.
          </p>
          <blockquote>
            &ldquo;The map is not the meaning. It is simply another path through.&rdquo;
          </blockquote>
          <Link to="/">Wander the collection &rarr;</Link>
        </div>
      </section>
    </main>
  );
}
