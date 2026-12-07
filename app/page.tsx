"use client";

import { useEffect, useRef, useState } from "react";
import { AskOracleScreen } from "@/components/AskOracleScreen";
import { ChuchiaoTeaser } from "@/components/ChuchiaoTeaser";
import { HeavenNote } from "@/components/HeavenNote";
import { ModeSwitch, type HomeMode } from "@/components/ModeSwitch";
import { RecognizeGodScreen } from "@/components/RecognizeGodScreen";
import { SpiritStage } from "@/components/SpiritStage";
import { StoryPrologue } from "@/components/StoryPrologue";
import {
  applyChuchiaoUrlUnlock,
  isLocalChuchiaoHost,
  readChuchiaoDevMode,
  writeChuchiaoDevMode,
} from "@/lib/chuchiaoDevMode";

export default function HomePage() {
  const [mode, setMode] = useState<HomeMode>("guanwu");
  const [prologueDone, setPrologueDone] = useState(false);
  const [chuchiaoDev, setChuchiaoDev] = useState(false);
  const [teaserOpen, setTeaserOpen] = useState(false);
  const birdsAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const fromUrl = applyChuchiaoUrlUnlock();
    if (fromUrl !== null) {
      setChuchiaoDev(fromUrl);
      return;
    }
    // 本机 / 局域网预览默开，方便设计师直测；正式域名仍走暗号或连点
    if (isLocalChuchiaoHost()) {
      writeChuchiaoDevMode(true);
      setChuchiaoDev(true);
      return;
    }
    setChuchiaoDev(readChuchiaoDevMode());
  }, []);

  function enterChuchiao() {
    setTeaserOpen(false);
    setMode("chuchiao");
  }

  function handleOpenChuchiao() {
    if (chuchiaoDev) {
      enterChuchiao();
      return;
    }
    setTeaserOpen(true);
  }

  function handleModeChange(next: HomeMode) {
    if (next === "chuchiao") {
      handleOpenChuchiao();
      return;
    }
    setMode("guanwu");
  }

  function toggleChuchiaoDevMode() {
    const next = !chuchiaoDev;
    writeChuchiaoDevMode(next);
    setChuchiaoDev(next);
    if (!next && mode === "chuchiao") {
      setMode("guanwu");
    }
    return next;
  }

  return (
    <SpiritStage>
      {/* 持久 DOM 音频节点：供序章手势内同步 play，勿用 new Audio() */}
      <audio
        ref={birdsAudioRef}
        src="/audio/birds.mp3"
        preload="none"
        loop
        playsInline
        {...{ "webkit-playsinline": "true" }}
      />

      <StoryPrologue
        audioRef={birdsAudioRef}
        onDone={() => setPrologueDone(true)}
      />

      {/* 序章结束后常显：设计师可直接点「出窍」；未解锁仍弹悬念 */}
      {prologueDone ? (
        <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex justify-center px-4 pt-[max(0.65rem,env(safe-area-inset-top))]">
          <div className="pointer-events-auto">
            <ModeSwitch mode={mode} onChange={handleModeChange} />
          </div>
        </div>
      ) : null}

      {mode === "guanwu" ? (
        <>
          <AskOracleScreen
            prologueDone={prologueDone}
            onOpenChuchiao={handleOpenChuchiao}
          />
          {/* 单例挂载：避免旧签/结果/拍照分支切换或系统相机返回时卸载，弄丢生成中的小纸条 */}
          {prologueDone ? <HeavenNote /> : null}
        </>
      ) : (
        <RecognizeGodScreen />
      )}

      <ChuchiaoTeaser
        open={teaserOpen}
        unlocked={chuchiaoDev}
        onClose={() => setTeaserOpen(false)}
        onEnter={enterChuchiao}
        onToggleDevMode={toggleChuchiaoDevMode}
      />
    </SpiritStage>
  );
}
