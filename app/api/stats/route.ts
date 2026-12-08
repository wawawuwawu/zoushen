import { NextResponse } from "next/server";
import {
  readStatsView,
  recordStatsEvent,
  resolveStatsViewKey,
} from "@/lib/statsStore";
import { isStatsEvent } from "@/lib/statsTypes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST：静默记一笔；失败也返回 204，避免前端重试打扰 */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      event?: unknown;
      anonId?: unknown;
    };
    const event = body.event;
    const anonId = typeof body.anonId === "string" ? body.anonId : "";
    if (!isStatsEvent(event) || !anonId.trim()) {
      return new NextResponse(null, { status: 204 });
    }
    await recordStatsEvent(event, anonId);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.warn("[stats] POST 失败（已吞掉）", error);
    return new NextResponse(null, { status: 204 });
  }
}

/** GET：?key= 口令查看汇总 */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const key = url.searchParams.get("key") || "";
    if (key !== resolveStatsViewKey()) {
      return NextResponse.json({ error: "口令不对" }, { status: 401 });
    }
    const view = await readStatsView();
    return NextResponse.json(view);
  } catch (error) {
    console.error("[stats] GET 失败", error);
    return NextResponse.json({ error: "读取失败" }, { status: 500 });
  }
}
