"use client";

import {
  Component,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ErrorInfo,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  createTodayHeavenNote,
  ensureTodaySchedule,
  isWithinDeliveryWindow,
  markScheduleDelivered,
  readHeavenNoteEntryPos,
  readTodayHeavenNote,
  saveHeavenNoteEntryPos,
  saveTodayHeavenNote,
  writeHeavenNoteSheetOpen,
  type HeavenNoteEntryPos,
  type HeavenNoteRecord,
} from "@/lib/heavenNoteStorage";
import { trackSilent } from "@/lib/statsClient";

const ENTRY_W = 44;
const ENTRY_H = 112;
const EDGE_PAD = 10;
const DEFAULT_TOP = 120;
const CHECK_MS = 20_000;

type View = "closed" | "sealed" | "card";

type HeavenNoteProps = {
  visible?: boolean;
};

function BodyPortal({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || typeof document === "undefined") return null;
  return createPortal(children, document.body);
}

type HeavenNoteBoundaryState = { hasError: boolean };

class HeavenNoteErrorBoundary extends Component<
  { children: ReactNode },
  HeavenNoteBoundaryState
> {
  state: HeavenNoteBoundaryState = { hasError: false };

  static getDerivedStateFromError(): HeavenNoteBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[heaven-note] render crash", error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <BodyPortal>
          <div
            className="heaven-note-preview"
            role="alert"
            onClick={() => this.setState({ hasError: false })}
          >
            <div
              className="heaven-note-preview__panel"
              onClick={(e) => e.stopPropagation()}
            >
              <p className="heaven-note-preview__title">小纸条暂时走神了</p>
              <p className="heaven-note-preview__hint">点一下重试即可</p>
              <button
                type="button"
                className="heaven-note-preview__back"
                onClick={() => this.setState({ hasError: false })}
              >
                重试
              </button>
            </div>
          </div>
        </BodyPortal>
      );
    }
    return this.props.children;
  }
}

function measureEntry(el: HTMLElement | null) {
  if (!el) return { w: ENTRY_W, h: ENTRY_H };
  const rect = el.getBoundingClientRect();
  return {
    w: Math.max(ENTRY_W, Math.round(rect.width) || ENTRY_W),
    h: Math.max(ENTRY_H, Math.round(rect.height) || ENTRY_H),
  };
}

function defaultEntryPos(size = { w: ENTRY_W, h: ENTRY_H }): HeavenNoteEntryPos {
  const vw = typeof window !== "undefined" ? window.innerWidth : 390;
  const vh = typeof window !== "undefined" ? window.innerHeight : 720;
  return clampPos(
    Math.max(EDGE_PAD, vw - size.w - EDGE_PAD),
    Math.min(DEFAULT_TOP, Math.max(EDGE_PAD, vh - size.h - EDGE_PAD)),
    size,
  );
}

function clampPos(
  left: number,
  top: number,
  size = { w: ENTRY_W, h: ENTRY_H },
): HeavenNoteEntryPos {
  const vw = typeof window !== "undefined" ? window.innerWidth : 390;
  const vh = typeof window !== "undefined" ? window.innerHeight : 720;
  return {
    left: Math.min(Math.max(EDGE_PAD, left), Math.max(EDGE_PAD, vw - size.w - EDGE_PAD)),
    top: Math.min(Math.max(EDGE_PAD, top), Math.max(EDGE_PAD, vh - size.h - EDGE_PAD)),
  };
}

function snapToEdge(
  pos: HeavenNoteEntryPos,
  size = { w: ENTRY_W, h: ENTRY_H },
): HeavenNoteEntryPos {
  const vw = typeof window !== "undefined" ? window.innerWidth : 390;
  const mid = pos.left + size.w / 2;
  const snappedLeft =
    mid < vw / 2 ? EDGE_PAD : Math.max(EDGE_PAD, vw - size.w - EDGE_PAD);
  return clampPos(snappedLeft, pos.top, size);
}

function HeavenNoteInner({ visible = true }: HeavenNoteProps) {
  const [view, setView] = useState<View>("closed");
  const [record, setRecord] = useState<HeavenNoteRecord | null>(null);
  const [pos, setPos] = useState<HeavenNoteEntryPos>(() => defaultEntryPos());
  const [dragging, setDragging] = useState(false);
  const entryRef = useRef<HTMLButtonElement>(null);
  const viewRef = useRef<View>("closed");
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originLeft: number;
    originTop: number;
    moved: boolean;
  } | null>(null);

  function setViewSafe(next: View) {
    viewRef.current = next;
    setView(next);
    writeHeavenNoteSheetOpen(next !== "closed");
  }

  /** 窗口内安静投递：每天最多一张未拆封纸条 */
  function tryDeliverQuietly() {
    const existing = readTodayHeavenNote();
    if (existing) {
      setRecord(existing);
      return;
    }

    const schedule = ensureTodaySchedule();
    if (schedule.delivered) return;
    if (!isWithinDeliveryWindow(schedule)) return;
    if (viewRef.current !== "closed") return;

    const next = createTodayHeavenNote();
    saveTodayHeavenNote(next);
    markScheduleDelivered();
    setRecord(next);
    setViewSafe("sealed");
    trackSilent("heaven_note");
  }

  useEffect(() => {
    const today = readTodayHeavenNote();
    setRecord(today);
    const size = measureEntry(entryRef.current);
    const saved = readHeavenNoteEntryPos();
    setPos(saved ? clampPos(saved.left, saved.top, size) : defaultEntryPos(size));
    ensureTodaySchedule();

    // 稍晚再检查，避免与序章抢戏
    const boot = window.setTimeout(() => tryDeliverQuietly(), 1800);
    const timer = window.setInterval(() => tryDeliverQuietly(), CHECK_MS);

    const onVisibility = () => {
      if (document.visibilityState === "visible") tryDeliverQuietly();
    };
    const onResize = () => {
      const s = measureEntry(entryRef.current);
      setPos((p) => clampPos(p.left, p.top, s));
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onVisibility);
    window.addEventListener("resize", onResize);
    window.visualViewport?.addEventListener("resize", onResize);

    return () => {
      window.clearTimeout(boot);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onVisibility);
      window.removeEventListener("resize", onResize);
      window.visualViewport?.removeEventListener("resize", onResize);
    };
  }, []);

  function openEntry() {
    const existing = readTodayHeavenNote();
    if (!existing) return;
    setRecord(existing);
    setViewSafe(existing.opened ? "card" : "sealed");
  }

  function closeAll() {
    setViewSafe("closed");
  }

  function openSealed() {
    const current = record || readTodayHeavenNote();
    if (!current) return;
    const opened: HeavenNoteRecord = { ...current, opened: true };
    saveTodayHeavenNote(opened);
    setRecord(opened);
    setViewSafe("card");
  }

  function onPointerDown(e: ReactPointerEvent<HTMLButtonElement>) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originLeft: pos.left,
      originTop: pos.top,
      moved: false,
    };
    setDragging(true);
  }

  function onPointerMove(e: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.abs(dx) + Math.abs(dy) > 6) drag.moved = true;
    const size = measureEntry(entryRef.current);
    setPos(clampPos(drag.originLeft + dx, drag.originTop + dy, size));
  }

  function onPointerUp(e: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    const size = measureEntry(entryRef.current);
    const snapped = snapToEdge(pos, size);
    setPos(snapped);
    saveHeavenNoteEntryPos(snapped);
    if (!drag.moved) openEntry();
  }

  const showEntry = Boolean(visible && record);

  return (
    <>
      {showEntry ? (
        <button
          ref={entryRef}
          type="button"
          className={[
            "heaven-note-entry",
            dragging ? "is-dragging" : "",
          ]
            .filter(Boolean)
            .join(" ")}
          aria-label="老天奶的小纸条"
          data-html2canvas-ignore="true"
          data-ignore-screenshot="true"
          style={
            {
              ["--hn-x"]: `${pos.left}px`,
              ["--hn-y"]: `${pos.top}px`,
            } as CSSProperties
          }
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <span className="heaven-note-entry__fold" aria-hidden />
          <span className="heaven-note-entry__label">老天奶的小纸条</span>
        </button>
      ) : null}

      {view === "sealed" && record ? (
        <BodyPortal>
          <div
            className="heaven-note-modal heaven-note-modal--drop"
            role="dialog"
            aria-modal="true"
            aria-label="老天奶的小纸条"
            onClick={closeAll}
          >
            <div
              className="heaven-note-modal__panel"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className="heaven-note-sealed"
                onClick={openSealed}
                aria-label="拆开小纸条"
              >
                <span className="heaven-note-sealed__fold" aria-hidden />
                <span className="heaven-note-sealed__title">老天奶的小纸条</span>
                <span className="heaven-note-sealed__hint">轻点拆开</span>
              </button>
              <p className="mt-3 text-center text-[11px] tracking-[0.1em] text-[var(--zs-ink-mute)]">
                轻点空白处先收起，角落可回看
              </p>
            </div>
          </div>
        </BodyPortal>
      ) : null}

      {view === "card" && record ? (
        <BodyPortal>
          <div
            className="heaven-note-modal"
            role="dialog"
            aria-modal="true"
            aria-label="老天奶的小纸条"
            onClick={closeAll}
          >
            <div
              className="heaven-note-modal__panel"
              onClick={(e) => e.stopPropagation()}
            >
              <article className="heaven-note-mini">
                <p className="heaven-note-mini__brand">老天奶的小纸条</p>
                <div className="heaven-note-mini__art" aria-hidden={!record.objectName}>
                  <img
                    src={record.imageSrc}
                    alt=""
                    width={120}
                    height={120}
                    decoding="async"
                    className="heaven-note-mini__img"
                  />
                </div>
                <p className="heaven-note-mini__line heaven-note-mini__line--yi">
                  <span className="heaven-note-mini__tag">宜</span>
                  <span>{record.yi}</span>
                </p>
                <p className="heaven-note-mini__line heaven-note-mini__line--ji">
                  <span className="heaven-note-mini__tag">忌</span>
                  <span>{record.ji}</span>
                </p>
              </article>
              <button
                type="button"
                className="mt-3 w-full border border-[rgba(255,255,255,0.45)] bg-white py-2.5 text-[13px] tracking-[0.14em] text-[var(--zs-accent-ink)]"
                onClick={closeAll}
              >
                返回
              </button>
            </div>
          </div>
        </BodyPortal>
      ) : null}
    </>
  );
}

export function HeavenNote(props: HeavenNoteProps) {
  return (
    <HeavenNoteErrorBoundary>
      <HeavenNoteInner {...props} />
    </HeavenNoteErrorBoundary>
  );
}
