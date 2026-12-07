/**
 * 剥离模型偶发自带的小节前缀，避免与红底小标题重复。
 */
export function stripSectionPrefix(text: string): string {
  let s = text.trim();
  const re =
    /^[【\[〈《]?(见神启示|宇宙提醒|前世故事|神职|看相)[】\]〉》]?\s*[:：]?\s*/u;
  for (let i = 0; i < 3; i += 1) {
    const next = s.replace(re, "").trim();
    if (next === s) break;
    s = next;
  }
  return s;
}
