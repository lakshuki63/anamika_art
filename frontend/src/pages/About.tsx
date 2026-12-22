import { Link } from 'react-router-dom';
import { PORTABLE } from '../base';

export default function About() {
  return (
    <main className="sheet">
      <h1>Every star here is a fleck of paint.</h1>
      <p className="lede">Nothing in this sky is stock. Each galaxy is one painting, taken apart pixel by pixel and sorted by colour. Fly close and the pixels remember where they belong.</p>
      <dl>
        <dt>How a painting becomes a galaxy</dt>
        <dd>The page finds the handful of pigments a painting is mixed from. Bright paint falls to the core, and every pigment winds its own spiral arm, so no two paintings can make the same galaxy.</dd>
        <dt>Why some sit close together</dt>
        <dd>A vision network has looked at every work and placed the ones that resemble each other side by side. It was never told that two of them are eyes. It found that out.</dd>
        <dt>What happens in a collision</dt>
        <dd>One network reads a painting's manner into a hundred numbers. A second repaints another picture with them. Both run on your own device, and what they make is labelled as theirs, never as the artist's.</dd>
        <dt>Who answers when you talk to the sky</dt>
        <dd>A small guide that plans a route: it compares your words with every work, lights the sky by closeness, then flies you there. A language network on your device does the comparing. If the studio has connected Claude, your words go to Claude, which can look at the paintings before it answers.</dd>
        <dt>What the hum is</dt>
        <dd>Turn the sound on and each painting plays its own colours. Hue picks the note, brightness picks the octave.</dd>
      </dl>
      <div className="row"><Link className="solid" to="/">Begin the story</Link>{!PORTABLE && <Link className="line" to="/admin">Studio door</Link>}</div>
    </main>
  );
}
