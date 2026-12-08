"use client";

import { useEffect, useMemo, useState } from "react";
import type { StatsPublicView } from "@/lib/statsTypes";

function useQueryKey() {
  return useMemo(() => {
    if (typeof window === "undefined") return "";
    return new URLSearchParams(window.location.search).get("key") || "";
  }, []);
}

function StatCell({
  label,
  today,
  all,
}: {
  label: string;
  today: number;
  all: number;
}) {
  return (
    <div className="rounded-xl border border-[rgba(255,255,255,0.45)] bg-white/90 px-4 py-3">
      <p className="text-[12px] tracking-[0.14em] text-[rgba(30,58,95,0.55)]">
        {label}
      </p>
      <p className="mt-2 text-[28px] leading-none tracking-[0.04em] text-[var(--zs-accent-ink,#1e3a5f)]">
        {today}
        <span className="ml-1 text-[13px] tracking-[0.08em] text-[rgba(30,58,95,0.45)]">
          今日
        </span>
      </p>
      <p className="mt-2 text-[14px] tracking-[0.08em] text-[rgba(30,58,95,0.7)]">
        累计 {all}
      </p>
    </div>
  );
}

export default function StatsPage() {
  const key = useQueryKey();
  const [data, setData] = useState<StatsPublicView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!key) {
        setError("请带口令打开，例如 /stats?key=didi");
        setLoading(false);
        return;
      }
      try {
        const res = await fetch(`/api/stats?key=${encodeURIComponent(key)}`, {
          cache: "no-store",
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as {
            error?: string;
          } | null;
          throw new Error(body?.error || `读取失败（${res.status}）`);
        }
        const json = (await res.json()) as StatsPublicView;
        if (!cancelled) {
          setData(json);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "读取失败");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [key]);

  return (
    <main
      className="min-h-[100dvh] w-full px-4 py-10"
      style={{
        background:
          "linear-gradient(165deg, #4BA8F7 0%, #6bb8f8 42%, #F5A8AB 100%)",
      }}
    >
      <div className="mx-auto w-full max-w-md">
        <header className="mb-5 text-center">
          <p className="text-[12px] tracking-[0.2em] text-white/80">走神 · 隐藏看板</p>
          <h1 className="mt-2 text-[26px] tracking-[0.16em] text-white">
            无感使用统计
          </h1>
          <p className="mt-2 text-[12px] tracking-[0.08em] text-white/75">
            匿名 ID 去重 · 不弹窗 · 不影响主功能
          </p>
        </header>

        <section className="rounded-2xl border border-white/50 bg-[rgba(255,250,240,0.92)] p-4 shadow-[0_12px_40px_rgba(30,58,95,0.12)]">
          {loading ? (
            <p className="py-10 text-center text-[14px] tracking-[0.12em] text-[rgba(30,58,95,0.55)]">
              正在读取…
            </p>
          ) : error ? (
            <p className="py-10 text-center text-[14px] tracking-[0.08em] text-[#a63425]">
              {error}
            </p>
          ) : data ? (
            <>
              <p className="mb-4 text-center text-[12px] tracking-[0.1em] text-[rgba(30,58,95,0.5)]">
                日期 {data.today} · 存储 {data.storage === "kv" ? "KV" : data.storage === "file" ? "本地文件" : "内存"}
                {data.updatedAt
                  ? ` · 更新 ${new Date(data.updatedAt).toLocaleString("zh-CN")}`
                  : ""}
              </p>

              <div className="grid grid-cols-2 gap-3">
                <StatCell
                  label="独立访客"
                  today={data.visitors.today}
                  all={data.visitors.all}
                />
                <StatCell
                  label="总访问"
                  today={data.visits.today}
                  all={data.visits.all}
                />
                <StatCell
                  label="拍照占卜成功"
                  today={data.features.divine_success.today}
                  all={data.features.divine_success.all}
                />
                <StatCell
                  label="进入出窍识神"
                  today={data.features.chuchiao_enter.today}
                  all={data.features.chuchiao_enter.all}
                />
                <StatCell
                  label="生成小纸条"
                  today={data.features.heaven_note.today}
                  all={data.features.heaven_note.all}
                />
                <StatCell
                  label="存图 / 分享"
                  today={data.features.share_save.today}
                  all={data.features.share_save.all}
                />
              </div>

              <p className="mt-5 text-center text-[11px] leading-5 tracking-[0.06em] text-[rgba(30,58,95,0.45)]">
                未配置 Vercel KV 时，数据落在服务器 /tmp + 内存；
                冷启动可能重置。绑定 KV 后自动持久化。
              </p>
            </>
          ) : null}
        </section>
      </div>
    </main>
  );
}
