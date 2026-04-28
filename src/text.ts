const BLOCK_SEPARATOR = "\n";

export function chapterToPlainText(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<br\s*\/?>/gi, BLOCK_SEPARATOR)
    .replace(/<\/p>/gi, BLOCK_SEPARATOR)
    .replace(/<img[^>]*>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/[ \t\r\f\v]+/g, " ")
    .replace(/\n\s+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function clampOffset(text: string, offset: number): number {
  return Math.max(0, Math.min(offset, Math.max(0, text.length - 1)));
}

export function getSnippet(text: string, offset: number, length: number): string {
  if (!text) {
    return "本章暂无可显示文字";
  }
  const safeLength = Math.max(8, length);
  const safeOffset = clampOffset(text, offset);
  return text
    .slice(safeOffset, safeOffset + safeLength)
    .replace(/\s+/g, " ")
    .trim();
}
