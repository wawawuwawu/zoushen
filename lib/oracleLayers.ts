/**
 * 签文结构解析。
 * 现行三帧签：
 *   detail = "素描一……\\n\\n素描二……\\n\\n素描三……"
 *   （兼容旧版「第一眼/第二眼/第三眼」前缀，解析时会剥掉）
 *   oracle = "哲理金句\\n\\n轻盈问句"
 * 历史四层签：
 *   detail = "白描1\\n白描2\\n白描3\\n\\n串联句"
 *   oracle = "金句段\\n\\n收尾问句"
 * 无法识别时回退为普通段落。
 */

export type OracleLayers =
  | {
      kind: "layered";
      scenes: [string, string, string];
      thread: string;
      insight: string;
      closing: string;
    }
  | {
      kind: "legacy";
      paragraphs: string[];
    };

function splitBlocks(text: string): string[] {
  return text
    .replace(/\r\n/g, "\n")
    .trim()
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function splitLines(text: string): string[] {
  return text
    .replace(/\r\n/g, "\n")
    .split(/\n+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function splitParagraphs(text: string): string[] {
  return splitLines(text);
}

function isLabeledThreeEyes(lines: string[]): boolean {
  return (
    lines.length === 3 &&
    lines[0]!.startsWith("第一眼") &&
    lines[1]!.startsWith("第二眼") &&
    lines[2]!.startsWith("第三眼")
  );
}

function stripEyeLabel(line: string): string {
  const stripped = line.replace(/^第[一二三]眼[，,：:\s]*/u, "").trim();
  return stripped || line.trim();
}

function asThreeScenes(lines: string[]): [string, string, string] {
  return [
    stripEyeLabel(lines[0]!),
    stripEyeLabel(lines[1]!),
    stripEyeLabel(lines[2]!),
  ];
}

function peelClosingFromInsight(text: string): { insight: string; closing: string } {
  const normalized = text.trim();
  if (!normalized) return { insight: "", closing: "" };

  const match = normalized.match(/^(.*?)([^\n。！]*[？?])\s*$/u);
  if (match && match[1]!.trim() && match[2]!.trim()) {
    return {
      insight: match[1]!.trim().replace(/[，、；;\s]+$/u, ""),
      closing: match[2]!.trim(),
    };
  }
  return { insight: normalized, closing: "" };
}

/**
 * 从 detail / oracle 解析结构。
 * 「三眼」签与历史四层签都走 layered（三行分镜 + 金句 + 问句）；其余走 legacy。
 */
export function parseOracleLayers(detail: string, oracle: string): OracleLayers {
  const detailBlocks = splitBlocks(detail || "");
  const oracleBlocks = splitBlocks(oracle || "");

  function packEyesOracle(scenes: [string, string, string]): OracleLayers {
    let insight = "";
    let closing = "";
    if (oracleBlocks.length >= 2) {
      insight = oracleBlocks.slice(0, -1).join("\n");
      closing = oracleBlocks[oracleBlocks.length - 1]!;
    } else if (oracleBlocks.length === 1) {
      const peeled = peelClosingFromInsight(oracleBlocks[0]!);
      insight = peeled.insight;
      closing = peeled.closing;
    }
    return {
      kind: "layered",
      scenes,
      thread: "",
      insight,
      closing,
    };
  }

  // 现行三帧：detail 三段空行分隔（有无「第一眼」前缀均可）
  if (detailBlocks.length === 3) {
    return packEyesOracle(asThreeScenes(detailBlocks));
  }

  // 兼容旧：detail 单块内三行紧挨（旧标签或普通三行）
  if (detailBlocks.length === 1) {
    const eyeLines = splitLines(detailBlocks[0]!);
    if (isLabeledThreeEyes(eyeLines) || eyeLines.length === 3) {
      return packEyesOracle(asThreeScenes(eyeLines));
    }
  }

  // content 整段误存：三帧 + 金句 + 问句
  if (detailBlocks.length >= 5 && oracleBlocks.length === 0) {
    return {
      kind: "layered",
      scenes: asThreeScenes(detailBlocks),
      thread: "",
      insight: detailBlocks.slice(3, -1).join("\n") || detailBlocks[3] || "",
      closing: detailBlocks[detailBlocks.length - 1]!,
    };
  }

  if (detailBlocks.length >= 3 && oracleBlocks.length === 0) {
    const eyeLines = splitLines(detailBlocks[0]!);
    if (isLabeledThreeEyes(eyeLines) || isLabeledThreeEyes(detailBlocks.slice(0, 3))) {
      const scenes = isLabeledThreeEyes(eyeLines)
        ? asThreeScenes(eyeLines)
        : asThreeScenes(detailBlocks);
      const rest = isLabeledThreeEyes(eyeLines)
        ? detailBlocks.slice(1)
        : detailBlocks.slice(3);
      return {
        kind: "layered",
        scenes,
        thread: "",
        insight: rest.length >= 2 ? rest.slice(0, -1).join("\n") : rest[0] || "",
        closing: rest.length >= 2 ? rest[rest.length - 1]! : "",
      };
    }
  }

  // 现行非三眼三段：detail 1 块 + oracle 2 块
  if (
    detailBlocks.length === 1 &&
    oracleBlocks.length === 2 &&
    splitLines(detailBlocks[0]!).length !== 3
  ) {
    return {
      kind: "legacy",
      paragraphs: [detailBlocks[0]!, oracleBlocks[0]!, oracleBlocks[1]!],
    };
  }

  let scenes: string[] = [];
  let thread = "";

  if (detailBlocks.length >= 2) {
    const headLines = splitLines(detailBlocks[0]!);
    if (headLines.length === 3) {
      scenes = asThreeScenes(headLines);
      thread = detailBlocks[1]!;
    }
  } else if (detailBlocks.length === 1) {
    const lines = splitLines(detailBlocks[0]!);
    if (lines.length === 4) {
      scenes = asThreeScenes(lines);
      thread = lines[3]!;
    } else if (lines.length === 3) {
      scenes = asThreeScenes(lines);
    }
  }

  if (scenes.length === 3 && thread) {
    let insight = "";
    let closing = "";

    if (oracleBlocks.length >= 2) {
      insight = oracleBlocks.slice(0, -1).join("\n");
      closing = oracleBlocks[oracleBlocks.length - 1]!;
    } else if (oracleBlocks.length === 1) {
      const peeled = peelClosingFromInsight(oracleBlocks[0]!);
      insight = peeled.insight;
      closing = peeled.closing;
    }

    if (insight || closing) {
      return {
        kind: "layered",
        scenes: [scenes[0]!, scenes[1]!, scenes[2]!],
        thread,
        insight,
        closing,
      };
    }
  }

  if (scenes.length === 3 && !thread && oracleBlocks.length >= 3) {
    return {
      kind: "layered",
      scenes: [scenes[0]!, scenes[1]!, scenes[2]!],
      thread: oracleBlocks[0]!,
      insight: oracleBlocks.slice(1, -1).join("\n"),
      closing: oracleBlocks[oracleBlocks.length - 1]!,
    };
  }

  const triadBlocks = [...detailBlocks, ...oracleBlocks];
  if (triadBlocks.length === 3) {
    return { kind: "legacy", paragraphs: triadBlocks };
  }

  return {
    kind: "legacy",
    paragraphs: [
      ...splitParagraphs(detail || ""),
      ...splitParagraphs(oracle || ""),
    ],
  };
}

/** 将结构化四层拼回 detail / oracle，便于 IndexedDB 兼容存储。 */
export function composeOracleStorage(parts: {
  scenes: [string, string, string];
  thread: string;
  insight: string;
  closing: string;
}): { detail: string; oracle: string } {
  const head = parts.thread
    ? `${parts.scenes[0]}\n${parts.scenes[1]}\n${parts.scenes[2]}\n\n${parts.thread}`
    : `${parts.scenes[0]}\n\n${parts.scenes[1]}\n\n${parts.scenes[2]}`;
  return {
    detail: head,
    oracle: parts.closing
      ? `${parts.insight}\n\n${parts.closing}`
      : parts.insight,
  };
}

/** 三眼签（无串联句）用空行拼 detail */
export function composeThreeEyesStorage(parts: {
  scenes: [string, string, string];
  insight: string;
  closing: string;
}): { detail: string; oracle: string } {
  return {
    detail: `${parts.scenes[0]}\n\n${parts.scenes[1]}\n\n${parts.scenes[2]}`,
    oracle: parts.closing
      ? `${parts.insight}\n\n${parts.closing}`
      : parts.insight,
  };
}
