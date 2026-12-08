"use client";

import { useEffect, useRef, useState } from "react";
import { DailyOracleCardView } from "@/components/daily/DailyOracleCardView";
import { LeafReaderModal } from "@/components/daily/LeafReaderModal";
import { LeafSketchDrawer } from "@/components/daily/LeafSketchDrawer";
import { RelicIcon } from "@/components/daily/RelicIcon";
import { SacredTree } from "@/components/daily/SacredTree";
import {
  clearTodayOracle,
  countJournal,
  getTodayOracle,
  listJournal,
  saveTodayOracle,
  type DailyOracleRecord,
} from "@/lib/dailyOracleDb";
import {
  getRelicById,
  pickRandomDeity,
  todayKey,
  type DailyRelic,
} from "@/lib/dailyRelics";
import {
  canUseDeviceMotion,
  requestDeviceMotionPermission,
} from "@/lib/deviceMotion";
import { oracleWallService } from "@/lib/oracleWall/oracleWallService";
import type { OracleLeaf } from "@/lib/oracleWall/types";
import { renderDailyOracleCard } from "@/lib/renderDailyOracleCard";
import {
  pickSynchronicityRelic,
  type ShakeProfile,
} from "@/lib/synchronicityDrop";
import {
  DIVINE_WAIT_HINT,
  DIVINE_WAIT_TITLE,
} from "@/lib/divineWaitCopy";
import { gustWindSound, startWindSound, stopWindSound } from "@/lib/windAudio";

type Phase = "tree" | "falling" | "card" | "journal";

function isWeChatBrowser() {
  return /MicroMessenger/i.test(navigator.userAgent);
}

export function DailyOracleScreen() {
  const dateKey = todayKey();
  const [phase, setPhase] = useState<Phase>("tree");
  const [swaying, setSwaying] = useState(false);
  const [swayOffset, setSwayOffset] = useState(0);
  const [record, setRecord] = useState<DailyOracleRecord | null>(null);
  const [fallingRelic, setFallingRelic] = useState<DailyRelic | null>(null);
  const [loadingOracle, setLoadingOracle] = useState(false);
  const [journal, setJournal] = useState<DailyOracleRecord[]>([]);
  const [journalCount, setJournalCount] = useState(0);
  const [sharePreviewUrl, setSharePreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [wallLeaves, setWallLeaves] = useState<OracleLeaf[]>([]);
  const [readerOpen, setReaderOpen] = useState(false);
  const [readerIndex, setReaderIndex] = useState(0);
  const [sketchOpen, setSketchOpen] = useState(false);
  const [sealedIds, setSealedIds] = useState<Set<string>>(new Set());
  const [hangingLeafId, setHangingLeafId] = useState<string | null>(null);

  const [motionSupported, setMotionSupported] = useState(false);
  const generatingRef = useRef(false);
  const motionReadyRef = useRef(false);
  const motionRequestingRef = useRef(false);
  const lastShakeAtRef = useRef(0);
  const shakeCooldownUntilRef = useRef(0);
  const lastAccelRef = useRef<{ x: number; y: number; z: number } | null>(null);
  const shakeHitsRef = useRef(0);
  const shakePeakRef = useRef(0);
  const shakeStartAtRef = useRef(0);
  const pendingShakeRef = useRef<ShakeProfile | null>(null);
  const triggerDropRef = useRef<(profile?: ShakeProfile) => void>(() => undefined);

  useEffect(() => {
    setMotionSupported(canUseDeviceMotion());
  }, []);

  async function refreshWall() {
    const leaves = await oracleWallService.listLeaves();
    setWallLeaves(leaves);
    const sealed = new Set<string>();
    await Promise.all(
      leaves.map(async (leaf) => {
        if (await oracleWallService.hasSealed(leaf.id)) sealed.add(leaf.id);
      }),
    );
    setSealedIds(sealed);
  }

  useEffect(() => {
    void (async () => {
      try {
        await refreshWall();
        const existing = await getTodayOracle(dateKey);
        setJournalCount(await countJournal());
        if (existing) {
          setRecord(existing);
          setPhase("card");
        }
      } catch {
        // ignore
      }
    })();

    return () => {
      stopWindSound();
    };
  }, [dateKey]);

  function openReader(leafId?: string) {
    if (wallLeaves.length === 0) return;
    const index = leafId
      ? Math.max(
          0,
          wallLeaves.findIndex((leaf) => leaf.id === leafId),
        )
      : Math.floor(Math.random() * wallLeaves.length);
    setReaderIndex(index === -1 ? 0 : index);
    setReaderOpen(true);
  }

  async function handleSeal(id: string) {
    const updated = await oracleWallService.sealLeaf(id);
    if (!updated) return;
    setSealedIds((prev) => new Set(prev).add(id));
    setWallLeaves((prev) =>
      prev.map((leaf) => (leaf.id === id ? updated : leaf)),
    );
  }

  async function handleHangLeaf(payload: {
    text: string;
    strokes: Parameters<typeof oracleWallService.hangLeaf>[0]["strokes"];
  }) {
    const leaf = await oracleWallService.hangLeaf(payload);
    setHangingLeafId(leaf.id);
    await refreshWall();
    window.setTimeout(() => setHangingLeafId(null), 1600);
  }

  async function releaseAndDrop(
    forceRelic?: DailyRelic,
    shakeProfile?: ShakeProfile | null,
  ) {
    if (generatingRef.current || phase !== "tree") return;
    generatingRef.current = true;

    const shake =
      shakeProfile ??
      pendingShakeRef.current ??
      ({
        peakDelta: 9,
        durationMs: 480,
        source: "touch",
      } satisfies ShakeProfile);
    pendingShakeRef.current = null;

    setSwaying(true);
    void startWindSound();
    try {
      navigator.vibrate?.([10, 30, 10, 20, 8]);
    } catch {
      // ignore
    }

    // Let the tree sway & leaves rustle briefly before the drop
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, 720);
    });

    gustWindSound();
    stopWindSound();

    const relic =
      forceRelic ??
      pickSynchronicityRelic({
        excludeId: record?.relicId,
        shake,
      });
    const deity = pickRandomDeity();
    setFallingRelic(relic);
    setPhase("falling");
    setLoadingOracle(true);
    setSwayOffset(0);

    const fallPromise = new Promise<void>((resolve) => {
      window.setTimeout(resolve, 1600);
    });

    let keyword = "先歇半拍";
    let oracle = `${relic.name}顺着风落到你面前。今天不必绷那么紧，把自己安顿好就够了。`;

    try {
      const response = await fetch("/api/daily-oracle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deity,
          relicName: relic.name,
          dateKey,
        }),
      });
      const data = (await response.json()) as {
        keyword?: string;
        oracle?: string;
      };
      if (data.keyword) keyword = data.keyword;
      if (data.oracle) oracle = data.oracle;
    } catch {
      // fallback text already set
    }

    await fallPromise;
    setSwaying(false);

    const next: DailyOracleRecord = {
      id: `${dateKey}-${relic.id}-${Date.now()}`,
      dateKey,
      createdAt: Date.now(),
      relicId: relic.id,
      relicName: relic.name,
      deity,
      keyword,
      oracle,
    };

    setRecord(next);
    setFallingRelic(null);
    setLoadingOracle(false);
    setPhase("card");
    generatingRef.current = false;

    try {
      await saveTodayOracle(next);
      setJournalCount(await countJournal());
    } catch {
      setHint("神谕已生成，但本地保存失败");
    }
  }

  triggerDropRef.current = (profile) => {
    void releaseAndDrop(undefined, profile);
  };

  async function ensureMotionPermission() {
    if (motionReadyRef.current || motionRequestingRef.current) return;
    if (!canUseDeviceMotion()) return;

    motionRequestingRef.current = true;
    try {
      motionReadyRef.current = await requestDeviceMotionPermission();
    } finally {
      motionRequestingRef.current = false;
    }
  }

  useEffect(() => {
    if (phase !== "tree") return;
    if (!canUseDeviceMotion()) return;

    function onMotion(event: Event) {
      if (generatingRef.current) return;
      const motion = event as DeviceMotionEvent;
      const acc = motion.accelerationIncludingGravity;
      if (!acc || acc.x == null || acc.y == null || acc.z == null) return;

      const prev = lastAccelRef.current;
      lastAccelRef.current = { x: acc.x, y: acc.y, z: acc.z };
      if (!prev) return;

      const delta =
        Math.abs(acc.x - prev.x) +
        Math.abs(acc.y - prev.y) +
        Math.abs(acc.z - prev.z);

      // Soft visual follow (clamped) while listening to the breeze
      setSwayOffset(Math.max(-8, Math.min(8, (acc.x || 0) * -0.45)));

      const now = Date.now();
      if (now < shakeCooldownUntilRef.current) return;

      // Two moderate jolts within ~450ms ≈ intentional gentle shake
      if (delta > 11.5) {
        if (now - lastShakeAtRef.current < 450) {
          shakeHitsRef.current += 1;
          shakePeakRef.current = Math.max(shakePeakRef.current, delta);
        } else {
          shakeHitsRef.current = 1;
          shakePeakRef.current = delta;
          shakeStartAtRef.current = now;
        }
        lastShakeAtRef.current = now;

        if (shakeHitsRef.current >= 2) {
          const profile: ShakeProfile = {
            peakDelta: Math.max(shakePeakRef.current, delta),
            durationMs: Math.max(80, now - (shakeStartAtRef.current || now)),
            source: "motion",
          };
          shakeHitsRef.current = 0;
          shakePeakRef.current = 0;
          shakeStartAtRef.current = 0;
          shakeCooldownUntilRef.current = now + 1600;
          triggerDropRef.current(profile);
        }
      }
    }

    window.addEventListener("devicemotion", onMotion);
    return () => {
      window.removeEventListener("devicemotion", onMotion);
      lastAccelRef.current = null;
      shakeHitsRef.current = 0;
      shakePeakRef.current = 0;
      shakeStartAtRef.current = 0;
      setSwayOffset(0);
    };
  }, [phase]);

  async function listenAgain() {
    if (busy || generatingRef.current) return;
    setBusy(true);
    try {
      await clearTodayOracle(dateKey);
      setRecord(null);
      setPhase("tree");
      setSwaying(false);
      setSwayOffset(0);
      setHint(null);
    } finally {
      setBusy(false);
    }
  }

  async function openJournal() {
    try {
      const rows = await listJournal();
      setJournal(rows);
      setJournalCount(rows.length);
      setPhase("journal");
    } catch {
      setHint("打开拾物志失败");
    }
  }

  async function shareCard(target: DailyOracleRecord) {
    if (busy) return;
    setBusy(true);
    setHint(null);
    try {
      const { blob, dataUrl } = await renderDailyOracleCard(target);
      const file = new File([blob], `每日神谕-${target.relicName}.png`, {
        type: "image/png",
      });
      const canShare =
        !isWeChatBrowser() &&
        typeof navigator.share === "function" &&
        typeof navigator.canShare === "function" &&
        navigator.canShare({ files: [file] });

      if (canShare) {
        try {
          await navigator.share({
            files: [file],
            title: "走神 · 每日神谕",
            text: target.keyword,
          });
          return;
        } catch (error) {
          if (
            error instanceof Error &&
            /AbortError|canceled|cancelled/i.test(error.name + error.message)
          ) {
            return;
          }
        }
      }
      setSharePreviewUrl(dataUrl);
    } catch (err) {
      setHint(err instanceof Error ? err.message : "分享失败");
    } finally {
      setBusy(false);
    }
  }

  if (phase === "journal") {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pt-8 pb-28">
        <div className="mb-5 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setPhase(record ? "card" : "tree")}
            className="text-[14px] tracking-[0.18em] text-[var(--zs-ink-soft)]"
          >
            返回
          </button>
          <p className="text-[14px] tracking-[0.28em] text-[#9a8d7d]">拾物志</p>
          <span className="w-10" />
        </div>

        {journal.length === 0 ? (
          <p className="mt-24 text-center text-[14px] tracking-[0.12em] text-[var(--zs-ink-mute)]">
            还没有拾到东西。先去树下听一阵风吧。
          </p>
        ) : (
          <div className="flex flex-col gap-4">
            {journal.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setRecord(item);
                  setPhase("card");
                }}
                className="flex items-center gap-3 border border-[rgba(255,255,255,0.35)] bg-white/20 px-3 py-3 text-left"
              >
                <div className="text-[var(--zs-ink-soft)]">
                  <RelicIcon
                    relic={getRelicById(item.relicId)}
                    className="h-10 w-10"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] tracking-[0.08em] text-[var(--zs-ink-mute)]">
                    {item.dateKey} · {item.relicName}
                  </p>
                  <p className="mt-1 text-[18px] tracking-[0.16em] text-[#6d6256]">
                    {item.keyword}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </main>
    );
  }

  if (phase === "card" && record) {
    return (
      <>
        <main className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pt-10 pb-28">
          <button
            type="button"
            onClick={() => void listenAgain()}
            className="absolute top-3 right-4 z-10 text-[12px] tracking-[0.12em] text-[var(--zs-ink-mute)] transition active:text-[var(--zs-ink-soft)]"
          >
            再听一阵风
          </button>

          <div className="daily-card-reveal">
            <DailyOracleCardView record={record} />
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => void openJournal()}
              className="border border-[rgba(255,255,255,0.4)] bg-white/25 py-3.5 text-[14px] tracking-[0.18em] text-[var(--zs-ink-soft)]"
            >
              收进拾物志
              {journalCount > 0 ? ` · ${journalCount}` : ""}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void shareCard(record)}
              className="border border-[#c4a882] bg-[#c4a882]/15 py-3.5 text-[14px] tracking-[0.18em] text-[#7a6548] disabled:opacity-40"
            >
              {busy ? "生成中…" : "分享"}
            </button>
          </div>
          <button
            type="button"
            onClick={() => setSketchOpen(true)}
            className="mt-2.5 w-full border border-[rgba(255,255,255,0.35)] bg-transparent py-3 text-[12px] tracking-[0.18em] text-[#9a8d7d]"
          >
            挂一片我的签
          </button>

          {hint ? (
            <p className="mt-3 text-center text-[12px] text-[#b08978]">{hint}</p>
          ) : null}
        </main>

        <LeafSketchDrawer
          open={sketchOpen}
          onClose={() => setSketchOpen(false)}
          onHang={handleHangLeaf}
        />

        {sharePreviewUrl ? (
          <div className="fixed inset-0 z-50 flex flex-col bg-[var(--zs-paper)] px-4 pt-10 pb-8">
            <p className="select-none mb-5 px-2 text-center text-[14px] leading-6 tracking-[0.08em] text-[var(--zs-ink-soft)]">
              长按下方签卡：可直接发给好友，或存图发朋友圈 / 小红书
            </p>
            <div className="mx-auto flex min-h-0 w-full max-w-sm flex-1 items-center justify-center overflow-auto">
              <img
                src={sharePreviewUrl}
                alt="每日神谕"
                className="max-h-full w-full touch-manipulation select-none border border-[rgba(255,255,255,0.35)] object-contain"
                draggable={false}
              />
            </div>
            <button
              type="button"
              onClick={() => setSharePreviewUrl(null)}
              className="select-none mx-auto mt-6 border border-[rgba(255,255,255,0.4)] bg-white/40 px-10 py-3 text-[14px] tracking-[0.28em] text-[#6d6256]"
            >
              关闭
            </button>
          </div>
        ) : null}
      </>
    );
  }

  return (
    <main
      className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pt-8 pb-28"
      onPointerDown={() => {
        void ensureMotionPermission();
      }}
    >
      <button
        type="button"
        onClick={() => void openJournal()}
        className="absolute top-3 right-4 z-10 text-[12px] tracking-[0.18em] text-[#9a8d7d]"
      >
        拾物志{journalCount > 0 ? ` · ${journalCount}` : ""}
      </button>

      <p className="select-none mx-auto mt-2 max-w-[18rem] text-center text-[12px] leading-5 tracking-[0.06em] text-[var(--zs-ink-mute)]">
        真正重要的东西，眼睛看不见。轻轻晃一晃，看看今天树上为你落下什么。
      </p>

      <div className="relative mt-2 flex flex-1 flex-col justify-center">
        <SacredTree
          swaying={swaying || phase === "falling"}
          swayOffset={swayOffset}
          leaves={wallLeaves}
          highlightLeafId={hangingLeafId}
          onGestureAuthorize={() => {
            void ensureMotionPermission();
          }}
          onCanopyOpen={(leafId) => openReader(leafId)}
          onNudge={() => {
            void ensureMotionPermission();
            void releaseAndDrop(undefined, {
              peakDelta: 10,
              durationMs: 520,
              source: "touch",
            });
          }}
        />

        {hangingLeafId ? (
          <div className="pointer-events-none absolute inset-x-0 top-[8%] flex justify-center">
            <div className="leaf-hang-flight border border-[rgba(255,255,255,0.4)] bg-[var(--zs-paper)]/95 px-2 py-1 text-[10px] tracking-[0.14em] text-[var(--zs-ink-soft)]">
              叶签正往树梢去
            </div>
          </div>
        ) : null}

        {phase === "tree" ? (
          <div className="mx-auto mt-3 flex flex-col items-center gap-2">
            <button
              type="button"
              aria-label="轻触听风"
              onClick={() => {
                void ensureMotionPermission();
                void releaseAndDrop(undefined, {
                  peakDelta: 9,
                  durationMs: 480,
                  source: "touch",
                });
              }}
              className="tree-nudge-hint flex flex-col items-center gap-2 text-[var(--zs-ink-mute)] transition active:text-[var(--zs-ink-soft)]"
            >
              <span className="tree-nudge-dot relative flex h-9 w-9 items-center justify-center">
                <span className="absolute inset-0 rounded-full border border-[rgba(255,255,255,0.4)]/90" />
                <span className="tree-nudge-dot__pulse absolute inset-0 rounded-full border border-[#c4a882]/50" />
                <span className="h-1.5 w-1.5 rounded-full bg-[#c4a882]/80" />
              </span>
              <span className="select-none text-[10px] tracking-[0.18em]">
                {motionSupported ? "晃一晃，或轻触此处" : "轻触此处，听风落物"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => openReader()}
              className="select-none text-[12px] tracking-[0.16em] text-[var(--zs-ink-mute)] transition active:text-[var(--zs-ink-soft)]"
            >
              看看树上的字
            </button>
            <button
              type="button"
              onClick={() => setSketchOpen(true)}
              className="select-none text-[12px] tracking-[0.16em] text-[#9a8d7d] transition active:text-[#6d6256]"
            >
              挂一片我的签
            </button>
          </div>
        ) : null}

        {phase === "falling" && fallingRelic ? (
          <div className="pointer-events-none absolute inset-0 flex items-start justify-center pt-[18%]">
            <div className="falling-relic text-[var(--zs-ink-soft)]">
              <RelicIcon relic={fallingRelic} className="h-16 w-16" />
            </div>
          </div>
        ) : null}

        {loadingOracle && phase === "falling" ? (
          <div className="mt-4 text-center" role="status" aria-live="polite">
            <p className="text-[13px] tracking-[0.08em] text-[var(--zs-ink)]">
              {DIVINE_WAIT_TITLE}
            </p>
            <p className="mt-2 text-[12px] tracking-[0.1em] text-[var(--zs-accent)]">
              {DIVINE_WAIT_HINT}
            </p>
          </div>
        ) : null}
      </div>

      {readerOpen ? (
        <LeafReaderModal
          leaves={wallLeaves}
          index={readerIndex}
          onIndexChange={setReaderIndex}
          onClose={() => setReaderOpen(false)}
          onSeal={(id) => void handleSeal(id)}
          sealedIds={sealedIds}
        />
      ) : null}

      <LeafSketchDrawer
        open={sketchOpen}
        onClose={() => setSketchOpen(false)}
        onHang={handleHangLeaf}
      />
    </main>
  );
}
