/* Each painting hums its own colours: hue picks the note, brightness the octave, amount of colour the strength. */
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
let ctx: AudioContext | null = null, bus: GainNode, voices: { osc: OscillatorNode; gain: GainNode }[] = [];

function notes(palette: number[][]) {
  return palette.slice(0, 5).map(([r, g, b]) => {
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min || 1e-6;
    const hue = ((max === r ? (g - b) / d : max === g ? 2 + (b - r) / d : 4 + (r - g) / d) / 6 + 1) % 1;
    const note = SCALE[Math.floor(hue * SCALE.length)] + (max > 0.75 ? 12 : max < 0.3 ? -12 : 0);
    return { f: 130.8 * 2 ** (note / 12), v: 0.025 + (max - min) * 0.07 };
  });
}

export function sound(on: boolean) {
  if (on && !ctx) {
    ctx = new AudioContext();
    bus = ctx.createGain();
    bus.gain.value = 0;
    const low = ctx.createBiquadFilter(), echo = ctx.createDelay(2), back = ctx.createGain();
    low.type = 'lowpass'; low.frequency.value = 1400;
    echo.delayTime.value = 0.62; back.gain.value = 0.48;
    bus.connect(low); low.connect(ctx.destination); low.connect(echo); echo.connect(back); back.connect(echo); echo.connect(ctx.destination);
    voices = Array.from({ length: 5 }, (_, i) => {
      const osc = ctx!.createOscillator(), gain = ctx!.createGain(), lfo = ctx!.createOscillator(), depth = ctx!.createGain();
      osc.type = i % 2 ? 'triangle' : 'sine'; gain.gain.value = 0;
      lfo.frequency.value = 0.05 + i * 0.023; depth.gain.value = 0.012;
      lfo.connect(depth); depth.connect(gain.gain);
      osc.connect(gain); gain.connect(bus); osc.start(); lfo.start();
      return { osc, gain };
    });
  }
  if (!ctx) return;
  if (on) void ctx.resume();
  bus.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.6);
}

export function hum(palette: number[][]) {
  if (!ctx) return;
  notes(palette).forEach(({ f, v }, i) => {
    voices[i]?.osc.frequency.setTargetAtTime(f, ctx!.currentTime, 0.9);
    voices[i]?.gain.gain.setTargetAtTime(v, ctx!.currentTime, 1.4);
  });
}
