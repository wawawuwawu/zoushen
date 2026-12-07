/**
 * 择神时的「仙尘 / 细碎风铃」短音。
 * 纯 Web Audio 合成，无外部资源；静音/不支持时静默失败。
 */

let sharedCtx: AudioContext | null = null;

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

/**
 * 在用户手势回调中调用：3–4 个高频泛音错开轻响，约 0.45s。
 * 失败不抛错。
 */
export function playCelestialDust() {
  try {
    const ctx = getCtx();
    if (!ctx) return;

    const start = () => {
      try {
        const now = ctx.currentTime;
        // 空灵风铃感：偏高、略错开的纯音
        const tones = [
          { freq: 1318.5, delay: 0, gain: 0.028 }, // E6
          { freq: 1568.0, delay: 0.048, gain: 0.022 }, // G6
          { freq: 2093.0, delay: 0.096, gain: 0.018 }, // C7
          { freq: 2637.0, delay: 0.148, gain: 0.012 }, // E7
        ] as const;

        const master = ctx.createGain();
        master.gain.setValueAtTime(0.85, now);
        master.connect(ctx.destination);

        for (const tone of tones) {
          const t0 = now + tone.delay;
          const osc = ctx.createOscillator();
          osc.type = "sine";
          osc.frequency.setValueAtTime(tone.freq, t0);

          // 极轻泛音，增加星尘颗粒感
          const partial = ctx.createOscillator();
          partial.type = "sine";
          partial.frequency.setValueAtTime(tone.freq * 2.01, t0);

          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.exponentialRampToValueAtTime(tone.gain, t0 + 0.018);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42);

          const pg = ctx.createGain();
          pg.gain.setValueAtTime(0.0001, t0);
          pg.gain.exponentialRampToValueAtTime(tone.gain * 0.22, t0 + 0.014);
          pg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);

          osc.connect(g);
          partial.connect(pg);
          g.connect(master);
          pg.connect(master);

          osc.start(t0);
          partial.start(t0);
          osc.stop(t0 + 0.45);
          partial.stop(t0 + 0.32);
        }
      } catch {
        // ignore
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
