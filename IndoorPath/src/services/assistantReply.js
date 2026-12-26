// Layout only. Keep the model's original reply in history and follow-up context.
const heading =
  /^(?:[一二三四五六七八九十\d]+[楼层](?:\s*[·・]\s*|\s*)[东西]区|[一二三四五六七八九十\d]+[楼层]|[东西]区|公共设施|卫生间|交通设施)[：:]?$/;
const bullet = /^(?:[•●▪]|[-*]\s)/;
const step = /^\d{1,2}(?:[、．)]|\.(?!\d))/;

// Older conversations may contain a single long paragraph. Break only at
// completed sentences, preferring the start of a new floor or wing.
function splitParagraph(line) {
  if (line.length < 80) return [line];
  const parts = [];
  let paragraph = "";
  for (const sentence of line.match(/[^。！？]+[。！？]*|[。！？]+/g) || []) {
    const topic = /^(?:[一二三四五六七八九十\d]+[楼层]|[东西]区|公共设施|卫生间)/.test(
      sentence,
    );
    if (paragraph && (topic || paragraph.length + sentence.length > 80)) {
      parts.push(paragraph);
      paragraph = "";
    }
    paragraph += sentence;
  }
  if (paragraph) parts.push(paragraph);
  return parts;
}

export function replyLines(reply) {
  const lines = [];
  for (const raw of reply.split(/\r\n?|\n/)) {
    const text = raw.trim();
    if (!text) continue;
    if (bullet.test(text)) lines.push({ kind: "bullet", text });
    else if (step.test(text)) lines.push({ kind: "step", text });
    else if (heading.test(text)) lines.push({ kind: "heading", text });
    else {
      for (const part of splitParagraph(text)) {
        lines.push({ kind: "paragraph", text: part });
      }
    }
  }
  // Keep each room code together without inserting invisible characters into copied text.
  return lines.map(({ kind, text }) => ({ kind, parts: text.split(/([东西]\d{4})/) }));
}
