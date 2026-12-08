"use client";

import { useEffect, useRef, useState } from "react";
import { AskOracleScreen } from "@/components/AskOracleScreen";
import { HeavenNote } from "@/components/HeavenNote";
import { ModeSwitch, type HomeMode } from "@/components/ModeSwitch";
import { RecognizeGodScreen } from "@/components/RecognizeGodScreen";
import { SpiritStage } from "@/components/SpiritStage";
import { StoryPrologue } from "@/components/StoryPrologue";
import {
  applyChuchiaoUrlUnlock,
  writeChuchiaoDevMode,
} from "@/lib/chuchiaoDevMode";
import { trackSilent, trackVisitOncePerSession } from "@/lib/statsClient";

export default function HomePage() {
  const [mode, setMode] = useState<HomeMode>("guanwu");
  const [prologueDone, setPrologueDone] = useState(false);
  const birdsAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    // 完整开放「出窍·识神」：设计师与外发预览可直接进入全流程
    // URL ?chuchiao=0 仍可临时关闭（写入 localStorage）；默认与 ?chuchiao=1 为开启
    const fromUrl = applyChuchiaoUrlUnlock();
    if (fromUrl === false) return;
    writeChuchiaoDevMode(true);
  }, []);

  useEffect(() => {
    trackVisitOncePerSession();
  }, []);

  function enterChuchiao() {
    trackSilent("chuchiao_enter");
    setMode("chuchiao");
  }

  function handleModeChange(next: HomeMode) {
    if (next === "chuchiao") {
      enterChuchiao();
      return;
    }
    setMode("guanwu");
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

      {/* 序章结束后常显双模式切换：观物 / 出窍·识神 */}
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
            onOpenChuchiao={enterChuchiao}
          />
          {/* 单例挂载：避免旧签/结果/拍照分支切换或系统相机返回时卸载，弄丢生成中的小纸条 */}
          {prologueDone ? <HeavenNote /> : null}
        </>
      ) : (
        <RecognizeGodScreen />
      )}
    </SpiritStage>
  );
}
