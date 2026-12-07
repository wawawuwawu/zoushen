import { NextResponse } from "next/server";
import { resolveDeepseekConfig } from "@/lib/aiConfig";
import { callChatCompletions } from "@/lib/openaiCompatibleClient";
import type { DailyDeity } from "@/lib/dailyRelics";

export const runtime = "nodejs";
export const maxDuration = 60;

const REQUEST_TIMEOUT_MS = 45_000;

const DEITY_SPEECH: Record<
  DailyDeity,
  { lock: string; example: string }
> = {
  猫神: {
    lock: "机灵通透冷幽默；结尾必须俏皮反问并以？收尾。",
    example:
      "这片银杏黄得刚好，风一吹就松手了——你还攥着昨天的事不放，不累吗？",
  },
  狗神: {
    lock: "暖心实在老友；全篇肯定句，严禁任何问号。",
    example:
      "你捡到的这颗露珠凉凉的，其实你今天最需要的不是赶路，是让心先湿润一下。",
  },
  双头牛马神: {
    lock: "爽朗引路人；前半陈述，结尾开放式提问并以？收尾。",
    example:
      "旧钥匙还在，门未必是原来那扇。你打算先打开哪一件小事看看？",
  },
};

type DailyResult = {
  keyword: string;
  oracle: string;
};

function buildPrompt(deity: DailyDeity, relicName: string, dateKey: string) {
  const speech = DEITY_SPEECH[deity];
  return `你是「走神」里的${deity}，正在写一张「每日神谕」卡。
今日日期：${dateKey}
今日掉落物：${relicName}

【最高优先级】
去丧气、重滋养、见生机。彻底去文言：禁止便见分晓、此乃、难再同渡、之乎者也等文邹邹腔。
用当代年轻人微信聊天的大白话，有呼吸感、有生活气。

【本尊句式】
${speech.lock}
语感参考（勿照抄）：${speech.example}

【内容】
围绕掉落物写一句可带走的神谕。keyword 恰好四字；oracle 80 字以内。
只输出 JSON：{"keyword":"四字","oracle":"正文"}`;
}

function fallbackOracle(deity: DailyDeity, relicName: string): DailyResult {
  if (deity === "猫神") {
    return {
      keyword: "先松一手",
      oracle: `${relicName}落在眼前。你再盯它一眼——今天什么可以先不握那么紧？`,
    };
  }
  if (deity === "狗神") {
    return {
      keyword: "图个踏实",
      oracle: `${relicName}凉凉地待着。你今天只要把眼前这件事做完，就够好了。`,
    };
  }
  return {
    keyword: "换口气走",
    oracle: `${relicName}像一个小小的岔路。你下一步想往哪边轻一点迈？`,
  };
}

function extractJson(text: string): DailyResult {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced?.[1]?.trim() ?? trimmed;
  const parsed = JSON.parse(raw) as Partial<DailyResult> & { title?: string };
  if (typeof parsed.keyword !== "string" && typeof parsed.title !== "string") {
    throw new Error("模型返回字段缺失");
  }
  if (typeof parsed.oracle !== "string") {
    throw new Error("模型返回字段缺失");
  }
  const keyword = Array.from(
    (parsed.keyword || parsed.title || "").trim(),
  )
    .slice(0, 4)
    .join("");
  const oracle = parsed.oracle.trim();
  if (!keyword || !oracle) throw new Error("模型返回字段为空");
  return { keyword, oracle };
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      deity?: string;
      relicName?: string;
      dateKey?: string;
    };
    const deity = body.deity as DailyDeity;
    const relicName = String(body.relicName ?? "").trim();
    const dateKey = String(body.dateKey ?? "").trim();

    if (!relicName || !dateKey) {
      return NextResponse.json({ error: "缺少掉落物或日期" }, { status: 400 });
    }
    if (deity !== "猫神" && deity !== "狗神" && deity !== "双头牛马神") {
      return NextResponse.json({ error: "神明无效" }, { status: 400 });
    }

    const config = resolveDeepseekConfig();
    if ("error" in config) {
      return NextResponse.json(fallbackOracle(deity, relicName));
    }

    try {
      const content = await callChatCompletions({
        config,
        systemPrompt: buildPrompt(deity, relicName, dateKey),
        userContent: `请为掉落物「${relicName}」写今日神谕 JSON。`,
        timeoutMs: REQUEST_TIMEOUT_MS,
        temperature: 0.85,
        maxTokens: 500,
      });

      return NextResponse.json(extractJson(content));
    } catch (error) {
      console.error("[daily-oracle]", error);
      return NextResponse.json(fallbackOracle(deity, relicName));
    }
  } catch (error) {
    console.error("[daily-oracle]", error);
    return NextResponse.json(
      { error: "生成每日神谕失败" },
      { status: 500 },
    );
  }
}
