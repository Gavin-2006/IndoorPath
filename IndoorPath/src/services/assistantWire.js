export const maxAssistantImageBytes = 2 * 1024 * 1024;
export const maxAssistantImageChars = Math.ceil(maxAssistantImageBytes / 3) * 4 + 40;

export function encodeAssistantEvent(event) {
  // WeChat's chunk callback gives raw bytes and may not have TextDecoder.
  return (
    JSON.stringify(event).replace(
      /[^\x00-\x7f]/g,
      (character) => "\\u" + character.charCodeAt(0).toString(16).padStart(4, "0"),
    ) + "\n"
  );
}

export function assistantChunkText(chunk) {
  if (typeof chunk === "string") return chunk;
  const bytes = new Uint8Array(chunk);
  let text = "";
  for (let offset = 0; offset < bytes.length; offset += 4096) {
    text += String.fromCharCode(...bytes.subarray(offset, offset + 4096));
  }
  return text;
}

export function readAssistantEvents(onEvent, { sse = false } = {}) {
  let buffer = "";
  return (chunk) => {
    const lines = (buffer + assistantChunkText(chunk)).split("\n");
    buffer = lines.pop();
    for (const line of lines) {
      if (sse ? !line.startsWith("data:") : !line.trim()) continue;
      let event;
      try {
        event = JSON.parse(sse ? line.slice(5) : line);
      } catch {
        throw new Error("这次回答没能显示出来，请重试。");
      }
      onEvent(event);
    }
  };
}
