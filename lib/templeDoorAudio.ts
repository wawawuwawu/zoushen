/**
 * 首次择神时的「老木门缓缓推开」音效。
 * 纯 Web Audio 合成，无外部资源；静音/不支持时静默失败。
 */

let sharedCtx: AudioContext | null = null;
let playedOnce = false;

function getCtx() {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as typeof window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedCtx) sharedCtx = new Ctx();
  return sharedCtx;
}

function makeNoiseBuffer(ctx: AudioContext, seconds: number) {
  const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < length; i += 1) {
    // 轻微褐噪，更接近木质摩擦
    const white = Math.random() * 2 - 1;
    last = last * 0.92 + white * 0.08;
    data[i] = last;
  }
  return buffer;
}

/**
 * 仅在「尚未选神 → 首次点选」时播放一次门轴吱呀声。
 * 可在用户手势回调中直接调用；失败不抛错。
 */
export function playTempleDoorOpenOnce() {
  if (playedOnce) return;
  playedOnce = true;

  try {
    const ctx = getCtx();
    if (!ctx) return;

    const start = () => {
      try {
        const now = ctx.currentTime;
        const duration = 1.25;

        // —— 木质摩擦：带通噪声 ——
        const noise = ctx.createBufferSource();
        noise.buffer = makeNoiseBuffer(ctx, duration + 0.2);

        const band = ctx.createBiquadFilter();
        band.type = "bandpass";
        band.frequency.setValueAtTime(420, now);
        band.frequency.exponentialRampToValueAtTime(180, now + duration);
        band.Q.value = 0.85;

        const noiseGain = ctx.createGain();
        noiseGain.gain.setValueAtTime(0.0001, now);
        noiseGain.gain.exponentialRampToValueAtTime(0.045, now + 0.08);
        noiseGain.gain.exponentialRampToValueAtTime(0.028, now + 0.45);
        noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

        // —— 门轴共鸣：低频滑降正弦 ——
        const creak = ctx.createOscillator();
        creak.type = "sine";
        creak.frequency.setValueAtTime(145, now);
        creak.frequency.exponentialRampToValueAtTime(62, now + duration);

        const creakGain = ctx.createGain();
        creakGain.gain.setValueAtTime(0.0001, now);
        creakGain.gain.exponentialRampToValueAtTime(0.055, now + 0.12);
        creakGain.gain.exponentialRampToValueAtTime(0.02, now + 0.7);
        creakGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

        // 二次轻微泛音，增加木质质感
        const harmonic = ctx.createOscillator();
        harmonic.type = "triangle";
        harmonic.frequency.setValueAtTime(290, now);
        harmonic.frequency.exponentialRampToValueAtTime(110, now + duration);
        const harmGain = ctx.createGain();
        harmGain.gain.setValueAtTime(0.0001, now);
        harmGain.gain.exponentialRampToValueAtTime(0.018, now + 0.15);
        harmGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

        // —— 极轻混响感：延迟短尾 ——
        const delay = ctx.createDelay(0.35);
        delay.delayTime.value = 0.06;
        const delayGain = ctx.createGain();
        delayGain.gain.value = 0.22;
        const master = ctx.createGain();
        master.gain.value = 0.85;

        noise.connect(band);
        band.connect(noiseGain);
        noiseGain.connect(master);

        creak.connect(creakGain);
        creakGain.connect(master);

        harmonic.connect(harmGain);
        harmGain.connect(master);

        master.connect(ctx.destination);
        master.connect(delay);
        delay.connect(delayGain);
        delayGain.connect(ctx.destination);

        noise.start(now);
        creak.start(now);
        harmonic.start(now);
        noise.stop(now + duration + 0.05);
        creak.stop(now + duration + 0.05);
        harmonic.stop(now + duration + 0.05);
      } catch {
        // 静音模式 / 中断等：忽略
      }
    };

    if (ctx.state === "suspended") {
      void ctx.resume().then(start).catch(() => {
        // ignore
      });
    } else {
      start();
    }
  } catch {
    // ignore
  }
}

/** 再问一尊时允许再次推门（新一轮仪式） */
export function resetTempleDoorSound() {
  playedOnce = false;
}
