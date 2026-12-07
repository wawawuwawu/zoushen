"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import {
  pickSplashSrc,
  preloadSplashSrc,
  splashUrl,
  SPLASH_POOL,
} from "@/lib/splashPool";

/** 开屏资源：public/ 根路径引用，勿 import / next/image */
export const SPLASH_SRC = SPLASH_POOL[0];
/** ASCII 路径更稳：避免部分手机/代理对中文文件名加载失败 → 纯蓝空屏 */
const CAPTION_CACHE = "v=10";
const ACT1_SRC = `/images/act1-text.png?${CAPTION_CACHE}`;
const ACT3_TOP_SRC = `/images/act3-top.png?${CAPTION_CACHE}`;
const ACT3_BOTTOM_SRC = `/images/act3-bottom.png?${CAPTION_CACHE}`;
/** 文案兜底：图挂/对比度失效时仍可读、可点 */
const ACT1_FALLBACK = "你刚才说啥？我走神了……";
const ACT3_TOP_FALLBACK = "此刻，\n有什么正好闯入你的眼睛？";
const ACT3_BOTTOM_FALLBACK = "拍下三样，\n听听老天奶想和你说些什么。";
export const PROLOGUE_SEEN_KEY = "zoushen:prologue-seen-session-v31";

/** 第一幕文字图：静止 1s 后再开始呼吸闪烁 */
const ACT1_BREATHE_DELAY_MS = 1000;
/** 开场白无人点：自动推进，避免「纯蓝空屏以为坏了」 */
const OPENING_AUTO_ADVANCE_MS = 5200;
const SPLASH_HOLD_MS = 2500;
const GUIDE_GAP_MS = 1600;
const GUIDE_HOLD_MS = 2200;
const FADE_MS = 480;
const PART_FADE_MS = 700;
const AMBIENT_FADE_OUT_MS = 900;
/** 相对「下半渐显」节点再提前 1s 开始淡出鸟鸣 */
const AMBIENT_FADE_EARLY_MS = 1000;
/** 整段序章兜底：超时强制进主流程，避免外网卡死在蓝底遮罩 */
const PROLOGUE_FAILSAFE_MS = 14_000;

type Act =
  | "boot"
  | "opening"
  | "openingFade"
  | "splash"
  | "splashFade"
  | "guide"
  | "guideFade"
  | "gone";

type StoryPrologueProps = {
  onDone?: () => void;
  /** 页面根节点持久 <audio>，手势内同步 play */
  audioRef?: RefObject<HTMLAudioElement | null>;
};

/**
 * 挂到 document.body，避开页面根节点 overflow:hidden
 * （iOS/微信会把内部 fixed 改成相对该祖先定位）
 */
function BodyPortal({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || typeof document === "undefined") return null;
  return createPortal(children, document.body);
}

export function StoryPrologue({ onDone, audioRef }: StoryPrologueProps) {
  const [act, setAct] = useState<Act>("boot");
  const [act1Breathe, setAct1Breathe] = useState(false);
  const [guidePart1, setGuidePart1] = useState(false);
  const [guidePart2, setGuidePart2] = useState(false);
  const [viewH, setViewH] = useState(0);
  const actRef = useRef<Act>("boot");
  const timersRef = useRef<number[]>([]);
  const closedRef = useRef(false);
  const splashHoldStartedRef = useRef(false);
  const guideFlowStartedRef = useRef(false);
  const birdsFadeRafRef = useRef<number | null>(null);
  const [splashIn, setSplashIn] = useState(false);
  /** 字幕图就绪后隐藏文字兜底，避免叠字 */
  const [act1ImgOk, setAct1ImgOk] = useState(false);
  const [act3TopOk, setAct3TopOk] = useState(false);
  const [act3BottomOk, setAct3BottomOk] = useState(false);
  /** 本次序章抽中的开屏图（splash1–4，尽量不连重） */
  const [splashSrc, setSplashSrc] = useState<string>(SPLASH_SRC);

  function setActSafe(next: Act) {
    actRef.current = next;
    setAct(next);
  }

  function clearTimers() {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }

  function markSeen() {
    try {
      sessionStorage.setItem(PROLOGUE_SEEN_KEY, "1");
    } catch {
      // ignore
    }
  }

  function cancelBirdsFade() {
    if (birdsFadeRafRef.current != null) {
      window.cancelAnimationFrame(birdsFadeRafRef.current);
      birdsFadeRafRef.current = null;
    }
  }

  function pauseBirds() {
    cancelBirdsFade();
    const audio = audioRef?.current;
    if (!audio) return;
    try {
      audio.pause();
    } catch {
      // ignore
    }
  }

  /** 第三幕下半出现：约 1s 音量淡出后 pause */
  function fadeOutBirds(durationMs = AMBIENT_FADE_OUT_MS) {
    const audio = audioRef?.current;
    if (!audio) return;
    cancelBirdsFade();
    if (audio.paused) return;
    const from = Math.max(0, audio.volume || 0);
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / Math.max(50, durationMs));
      try {
        audio.volume = from * (1 - t);
      } catch {
        // ignore
      }
      if (t < 1) {
        birdsFadeRafRef.current = window.requestAnimationFrame(tick);
      } else {
        birdsFadeRafRef.current = null;
        try {
          audio.pause();
          audio.volume = 0.8;
        } catch {
          // ignore
        }
      }
    };
    birdsFadeRafRef.current = window.requestAnimationFrame(tick);
  }

  function finishPrologue() {
    if (closedRef.current) return;
    closedRef.current = true;
    clearTimers();
    pauseBirds();
    markSeen();
    setActSafe("gone");
    onDone?.();
  }

  function fadeThen(next: Act, afterFade: () => void) {
    clearTimers();
    setActSafe(next);
    const id = window.setTimeout(afterFade, FADE_MS);
    timersRef.current.push(id);
  }

  /** 第一幕全屏点击：停闪烁 + 同步硬启动鸟鸣 + 淡入第二幕 */
  function goOpeningToSplash() {
    if (closedRef.current) return;
    if (actRef.current !== "opening") return;

    setAct1Breathe(false);

    // 手势栈内尝试启动鸟鸣；失败静默（外网/微信勿弹 alert 卡住）
    const audio = audioRef?.current;
    if (audio) {
      try {
        audio.muted = false;
        audio.volume = 0.8;
        audio.currentTime = 0;
        void audio.play().catch(() => {});
      } catch {
        // ignore
      }
    }

    fadeThen("openingFade", () => {
      if (closedRef.current) return;
      setActSafe("splash");
    });
  }

  function goSplashToGuide() {
    if (closedRef.current) return;
    if (actRef.current !== "splash") return;
    splashHoldStartedRef.current = true;
    fadeThen("splashFade", () => {
      if (closedRef.current) return;
      setGuidePart1(false);
      setGuidePart2(false);
      guideFlowStartedRef.current = false;
      setActSafe("guide");
    });
  }

  function goGuideToGone() {
    if (closedRef.current) return;
    if (actRef.current !== "guide") return;
    pauseBirds();
    fadeThen("guideFade", () => finishPrologue());
  }

  function startSplashHold() {
    if (splashHoldStartedRef.current || closedRef.current) return;
    if (actRef.current !== "splash") return;
    splashHoldStartedRef.current = true;
    const id = window.setTimeout(() => goSplashToGuide(), SPLASH_HOLD_MS);
    timersRef.current.push(id);
  }

  useEffect(() => {
    const sync = () => {
      const vv = window.visualViewport;
      const h = vv?.height || window.innerHeight || document.documentElement.clientHeight || 0;
      setViewH(Math.round(h));
    };
    sync();
    window.addEventListener("resize", sync);
    window.addEventListener("orientationchange", sync);
    window.visualViewport?.addEventListener("resize", sync);
    const iv = window.setInterval(sync, 800);
    return () => {
      window.removeEventListener("resize", sync);
      window.removeEventListener("orientationchange", sync);
      window.visualViewport?.removeEventListener("resize", sync);
      window.clearInterval(iv);
    };
  }, []);

  useEffect(() => {
    const picked = pickSplashSrc();
    setSplashSrc(picked);
    preloadSplashSrc(picked);

    try {
      if (sessionStorage.getItem(PROLOGUE_SEEN_KEY) === "1") {
        setActSafe("gone");
        onDone?.();
        return;
      }
    } catch {
      // 私密模式：仍展示一次
    }

    setActSafe("opening");
    setAct1Breathe(false);
    const breatheId = window.setTimeout(() => {
      if (closedRef.current || actRef.current !== "opening") return;
      setAct1Breathe(true);
    }, ACT1_BREATHE_DELAY_MS);
    timersRef.current.push(breatheId);

    const autoOpenId = window.setTimeout(() => {
      if (closedRef.current || actRef.current !== "opening") return;
      goOpeningToSplash();
    }, OPENING_AUTO_ADVANCE_MS);
    timersRef.current.push(autoOpenId);

    // 弱网/资源失败兜底：超时强制结束序章，露出三张牌主界面
    const failsafeId = window.setTimeout(() => {
      if (closedRef.current) return;
      finishPrologue();
    }, PROLOGUE_FAILSAFE_MS);
    timersRef.current.push(failsafeId);

    return () => {
      clearTimers();
      pauseBirds();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 第二幕：开屏动画 0.3s 淡入
  useEffect(() => {
    if (act !== "splash") {
      if (act === "splashFade") setSplashIn(false);
      return;
    }
    setSplashIn(false);
    const raf = window.requestAnimationFrame(() => setSplashIn(true));
    return () => window.cancelAnimationFrame(raf);
  }, [act]);

  useEffect(() => {
    if (act !== "guide" || guideFlowStartedRef.current || closedRef.current) {
      return;
    }
    guideFlowStartedRef.current = true;
    setGuidePart1(false);
    setGuidePart2(false);

    const part1Id = window.setTimeout(() => {
      if (closedRef.current || actRef.current !== "guide") return;
      setGuidePart1(true);
    }, 40);
    timersRef.current.push(part1Id);

    // 鸟鸣比下半渐显提前 1s 开始淡出（约 0.9s 收束）
    const birdsFadeAt = Math.max(
      40,
      40 + PART_FADE_MS + GUIDE_GAP_MS - AMBIENT_FADE_EARLY_MS,
    );
    const birdsFadeId = window.setTimeout(() => {
      if (closedRef.current || actRef.current !== "guide") return;
      fadeOutBirds(AMBIENT_FADE_OUT_MS);
    }, birdsFadeAt);
    timersRef.current.push(birdsFadeId);

    // act3-top 停顿 1.6s 后：渐显下半
    const part2Id = window.setTimeout(() => {
      if (closedRef.current || actRef.current !== "guide") return;
      setGuidePart2(true);
    }, 40 + PART_FADE_MS + GUIDE_GAP_MS);
    timersRef.current.push(part2Id);

    const holdId = window.setTimeout(
      () => {
        if (closedRef.current || actRef.current !== "guide") return;
        goGuideToGone();
      },
      40 + PART_FADE_MS + GUIDE_GAP_MS + PART_FADE_MS + GUIDE_HOLD_MS,
    );
    timersRef.current.push(holdId);

    return () => {
      window.clearTimeout(part1Id);
      window.clearTimeout(birdsFadeId);
      window.clearTimeout(part2Id);
      window.clearTimeout(holdId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [act]);

  if (act === "gone" || act === "boot") return null;

  const showOpening = act === "opening" || act === "openingFade";
  const showSplash = act === "splash" || act === "splashFade";
  const showGuide = act === "guide" || act === "guideFade";

  const layerStyle = (fading: boolean, zIndex: number): CSSProperties => ({
    position: "fixed",
    inset: 0,
    zIndex,
    width: "100%",
    height: viewH > 0 ? `${viewH}px` : "100dvh",
    backgroundColor: "var(--zs-paper)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    opacity: fading ? 0 : 1,
    pointerEvents: fading ? "none" : "auto",
    transition: "opacity 0.48s ease-out",
    margin: 0,
    padding: 0,
    boxSizing: "border-box",
  });

  return (
    <BodyPortal>
      <>
        {/* 第一幕：干净画面，全屏点击推进并硬启动鸟鸣 */}
        {showOpening ? (
          <div
            role="presentation"
            className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--zs-paper)]"
            style={layerStyle(act === "openingFade", 50)}
            onPointerDown={goOpeningToSplash}
            onClick={goOpeningToSplash}
          >
            {!act1ImgOk ? (
              <p
                aria-hidden={true}
                className={[
                  "pointer-events-none absolute inset-0 z-[1] m-0 flex items-center justify-center px-8 text-center text-[22px] leading-[1.9] tracking-[0.14em] text-white",
                  act1Breathe && act === "opening" ? "zs-act1-breathe" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                style={{ textShadow: "0 1px 0 rgba(30,58,95,0.22)" }}
              >
                {ACT1_FALLBACK}
              </p>
            ) : null}
            <img
              src={ACT1_SRC}
              alt=""
              className={[
                "story-prologue__caption-img relative z-[2] h-full w-full object-contain pointer-events-none",
                act1Breathe && act === "opening" ? "zs-act1-breathe" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              decoding="async"
              draggable={false}
              onLoad={() => setAct1ImgOk(true)}
              onError={(e) => {
                // 图挂了留下方白字兜底；停呼吸避免空闪
                setAct1ImgOk(false);
                setAct1Breathe(false);
                (e.currentTarget as HTMLImageElement).style.opacity = "0";
              }}
            />
            <p
              className="pointer-events-none absolute bottom-[max(1.5rem,env(safe-area-inset-bottom))] left-0 right-0 z-[2] m-0 text-center text-[12px] tracking-[0.22em] text-white/80"
            >
              轻点屏幕 · 继续
            </p>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                goOpeningToSplash();
              }}
              style={{
                position: "absolute",
                top: "max(0.75rem, env(safe-area-inset-top))",
                right: "max(0.75rem, env(safe-area-inset-right))",
                zIndex: 3,
                border: 0,
                borderRadius: 999,
                padding: "0.38rem 0.78rem",
                background: "rgba(255, 255, 255, 0.22)",
                color: "rgba(255, 255, 255, 0.92)",
                fontSize: 12,
                letterSpacing: "0.14em",
              }}
            >
              跳过
            </button>
          </div>
        ) : null}

        {/* 第二幕：暖米白留白 + 圆角卡片开屏图（不铺满） */}
        {showSplash ? (
          <div
            role="presentation"
            style={{
              ...layerStyle(act === "splashFade", 45),
              backgroundColor: "var(--zs-paper)",
              padding:
                "max(1.25rem, env(safe-area-inset-top)) 1.15rem max(1.25rem, env(safe-area-inset-bottom))",
            }}
            onClick={goSplashToGuide}
          >
            <div
              className="pointer-events-none flex h-full w-full items-center justify-center"
              style={{
                opacity: splashIn ? 1 : 0,
                transition: "opacity 0.3s ease-out",
              }}
            >
              <img
                src={splashUrl(splashSrc)}
                alt=""
                decoding="async"
                draggable={false}
                onLoad={startSplashHold}
                onError={startSplashHold}
                className="block h-auto max-h-[78dvh] w-full max-w-[92vw] object-contain"
                style={{
                  borderRadius: 18,
                  boxShadow:
                    "0 1px 0 rgba(30,58,95,0.06), 0 14px 36px rgba(30,58,95,0.16)",
                }}
              />
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                goSplashToGuide();
              }}
              style={{
                position: "absolute",
                top: "max(0.75rem, env(safe-area-inset-top))",
                right: "max(0.75rem, env(safe-area-inset-right))",
                zIndex: 2,
                border: 0,
                borderRadius: 999,
                padding: "0.38rem 0.78rem",
                background: "rgba(255, 255, 255, 0.22)",
                color: "rgba(255, 255, 255, 0.92)",
                fontSize: 12,
                letterSpacing: "0.14em",
              }}
            >
              跳过
            </button>
          </div>
        ) : null}

        {/* 第三幕：上下两张透明 PNG 叠层先后渐显 */}
        {showGuide ? (
          <div
            role="presentation"
            className="fixed inset-0 z-40 bg-[var(--zs-paper)]"
            style={layerStyle(act === "guideFade", 40)}
            onClick={goGuideToGone}
          >
            <div className="relative h-full w-full">
              {!act3TopOk ? (
                <p
                  aria-hidden={true}
                  className="pointer-events-none absolute inset-x-0 top-[26%] z-[1] m-0 whitespace-pre-line px-8 text-center text-[20px] leading-[1.9] tracking-[0.12em] text-white transition-opacity duration-700"
                  style={{
                    opacity: guidePart1 ? 1 : 0,
                    textShadow: "0 1px 0 rgba(30,58,95,0.22)",
                  }}
                >
                  {ACT3_TOP_FALLBACK}
                </p>
              ) : null}
              {!act3BottomOk ? (
                <p
                  aria-hidden={true}
                  className="pointer-events-none absolute inset-x-0 top-[48%] z-[1] m-0 whitespace-pre-line px-8 text-center text-[18px] leading-[1.9] tracking-[0.12em] text-white/92 transition-opacity duration-700"
                  style={{
                    opacity: guidePart2 ? 1 : 0,
                    textShadow: "0 1px 0 rgba(30,58,95,0.22)",
                  }}
                >
                  {ACT3_BOTTOM_FALLBACK}
                </p>
              ) : null}
              <img
                src={ACT3_TOP_SRC}
                alt=""
                className="story-prologue__caption-img absolute inset-0 z-[2] h-full w-full object-contain transition-opacity duration-700"
                style={{ opacity: guidePart1 ? 1 : 0 }}
                decoding="async"
                draggable={false}
                onLoad={() => setAct3TopOk(true)}
                onError={() => setAct3TopOk(false)}
              />
              <img
                src={ACT3_BOTTOM_SRC}
                alt=""
                className="story-prologue__caption-img absolute inset-0 z-[2] h-full w-full object-contain transition-opacity duration-700"
                style={{ opacity: guidePart2 ? 1 : 0 }}
                decoding="async"
                draggable={false}
                onLoad={() => setAct3BottomOk(true)}
                onError={() => setAct3BottomOk(false)}
              />
            </div>
          </div>
        ) : null}
      </>
    </BodyPortal>
  );
}

/** @deprecated 使用 StoryPrologue */
export { StoryPrologue as SplashScreen };
