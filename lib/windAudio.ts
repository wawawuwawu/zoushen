/** Soft procedural wind / leaf rustle via Web Audio (no asset files). */

let sharedCtx: AudioContext | null = null;
let windNodes: {
  gain: GainNode;
  filter: BiquadFilterNode;
  source: AudioBufferSourceNode;
  lfo: OscillatorNode;
  lfoGain: GainNode;
} | null = null;

function getCtx() {
  if (typeof window === "undefined") return null;
  const Ctx = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedCtx) sharedCtx = new Ctx();
  return sharedCtx;
}

function makeNoiseBuffer(ctx: AudioContext) {
  const length = ctx.sampleRate * 2;
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = (Math.random() * 2 - 1) * 0.55;
  }
  return buffer;
}

export async function startWindSound() {
  const ctx = getCtx();
  if (!ctx) return;
  if (ctx.state === "suspended") await ctx.resume();
  stopWindSound();

  const source = ctx.createBufferSource();
  source.buffer = makeNoiseBuffer(ctx);
  source.loop = true;

  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = 780;
  filter.Q.value = 0.55;

  const gain = ctx.createGain();
  gain.gain.value = 0.0001;

  const lfo = ctx.createOscillator();
  lfo.type = "sine";
  lfo.frequency.value = 0.18;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 220;
  lfo.connect(lfoGain);
  lfoGain.connect(filter.frequency);

  source.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  const now = ctx.currentTime;
  gain.gain.exponentialRampToValueAtTime(0.035, now + 0.6);

  source.start();
  lfo.start();
  windNodes = { gain, filter, source, lfo, lfoGain };
}

export function stopWindSound() {
  if (!windNodes || !sharedCtx) {
    windNodes = null;
    return;
  }
  const { gain, source, lfo } = windNodes;
  const now = sharedCtx.currentTime;
  try {
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(Math.max(gain.gain.value, 0.0001), now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
  } catch {
    // ignore
  }
  window.setTimeout(() => {
    try {
      source.stop();
      lfo.stop();
    } catch {
      // ignore
    }
  }, 480);
  windNodes = null;
}

export function gustWindSound() {
  const ctx = getCtx();
  if (!ctx) return;
  void ctx.resume();
  const source = ctx.createBufferSource();
  source.buffer = makeNoiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = "highpass";
  filter.frequency.value = 1200;
  const gain = ctx.createGain();
  gain.gain.value = 0.0001;
  source.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  const now = ctx.currentTime;
  gain.gain.exponentialRampToValueAtTime(0.05, now + 0.08);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
  source.start();
  source.stop(now + 1);
}
