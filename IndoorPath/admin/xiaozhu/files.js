// Read just the document text and sheet cells. Ignore macros, embedded objects and external links.
const limit = 4 * 1024 * 1024;
function ensure(ok, message = "无法读取文件，请使用未加密的 DOCX 或 XLSX。") {
  if (!ok) throw Error(message);
}
async function parts(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(bytes.buffer);
  const short = (p) => view.getUint16(p, true);
  const long = (p) => view.getUint32(p, true);
  const decode = (b) => new TextDecoder().decode(b);
  let e = bytes.length - 22;
  while (e >= 0 && e >= bytes.length - 65557 && long(e) !== 0x06054b50) e--;
  ensure(e >= 0 && long(e) === 0x06054b50 && short(e + 10) < 3000);
  let p = long(e + 16),
    remaining = limit;
  const result = new Map();
  for (let i = 0; i < short(e + 10); i++) {
    ensure(long(p) === 0x02014b50);
    const name = decode(bytes.subarray(p + 46, p + 46 + short(p + 28)));
    if (/^(word\/document|xl\/sharedStrings|xl\/worksheets\/sheet\d+)\.xml$/.test(name)) {
      const h = long(p + 42);
      ensure(
        long(h) === 0x04034b50 &&
          (short(p + 8) & 1) === 0 &&
          [0, 8].includes(short(p + 10)),
      );
      const start = h + 30 + short(h + 26) + short(h + 28);
      const chunk = bytes.subarray(start, start + long(p + 20));
      ensure(long(p + 24) <= remaining, "表格内容较多，请拆分后再导入。");
      let stream = new Blob([chunk]).stream();
      if (short(p + 10) === 8)
        stream = stream.pipeThrough(new DecompressionStream("deflate-raw"));
      const reader = stream.getReader(),
        blocks = [];
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        remaining -= value.length;
        if (remaining < 0) {
          await reader.cancel();
          throw Error("解压后的文件过大。");
        }
        blocks.push(value);
      }
      const xml = await new Blob(blocks).text();
      ensure(!/<!DOCTYPE|<!ENTITY/i.test(xml));
      const doc = new DOMParser().parseFromString(xml, "application/xml");
      ensure(!doc.querySelector("parsererror"));
      result.set(name, doc);
    }
    p += 46 + short(p + 28) + short(p + 30) + short(p + 32);
  }
  return result;
}

const children = (el, tag) => Array.from(el?.getElementsByTagNameNS("*", tag) || []);
const textOf = (el) =>
  children(el, "t")
    .map((t) => t.textContent)
    .join("");

async function office(file) {
  const docs = await parts(file);
  const word = docs.get("word/document.xml");
  if (word) {
    const lines = children(word, "tr").map((r) =>
      children(r, "tc").map(textOf).join("\t"),
    );
    const paras = children(word, "p")
      .filter((p) => !p.closest("*|tc"))
      .map(textOf);
    return [...lines, ...paras].join("\n");
  }
  const shared = children(docs.get("xl/sharedStrings.xml"), "si").map(textOf);
  const lines = [];
  for (const [path, sheet] of docs) {
    if (!path.startsWith("xl/worksheets")) continue;
    for (const row of children(sheet, "row")) {
      const values = [];
      for (const cell of children(row, "c")) {
        const column = cell.getAttribute("r")?.match(/^[A-Z]+/)?.[0] || "";
        const index = Array.from(column).reduce(
          (s, c) => s * 26 + c.charCodeAt(0) - 64,
          0,
        );
        if (index > 100) continue;
        const value = children(cell, "v")[0]?.textContent;
        values[index ? index - 1 : values.length] =
          cell.getAttribute("t") === "s" ? shared[value] : (value ?? textOf(cell));
      }
      lines.push(values.join("\t"));
    }
  }
  return lines.join("\n");
}

export function rowsFromText(text) {
  const lines = text
    .trim()
    .split(/\r?\n/)
    .map((line) => line.split(/\t|,|，/).map((v) => v.trim().replace(/^"|"$/g, "")));
  const rows = [];
  let code = -1,
    name = -1,
    purpose = -1;
  for (const row of lines) {
    const header = row.findIndex((c) => /^(门牌号?|房间号|编号|code)$/i.test(c));
    if (header >= 0) {
      code = header;
      name = row.findIndex((c) => /^(房间名称|名称|房间名|name)$/i.test(c));
      purpose = row.findIndex((c) => /^(房间用途|用途|purpose)$/i.test(c));
    } else if (row[code] && (row[name] || row[purpose])) {
      rows.push({ code: row[code], name: row[name], purpose: row[purpose] });
    }
  }
  return rows;
}
export async function readAttachment(file, onImage) {
  ensure(file.size <= 8 * 1024 * 1024, "请选择 8 MB 以内的文件。");
  if (/^image\/(jpeg|png|webp)$/.test(file.type)) {
    const bitmap = await createImageBitmap(file).catch(() => {
      throw Error("图片无法打开，请重新粘贴截图，或选择 PNG、JPEG、WebP 图片。");
    });
    const canvas = document.createElement("canvas");
    const ratio = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    onImage?.(canvas);
    const image = canvas.toDataURL("image/jpeg", 0.84);
    ensure(image.length <= 2796200, "图片过大，请裁剪出门牌或楼层图。");
    return { image };
  }
  ensure(
    /\.(docx|xlsx|csv|txt|json)$/i.test(file.name),
    "支持 DOCX、XLSX、CSV、TXT、JSON 或图片。",
  );
  const text = /\.(docx|xlsx)$/i.test(file.name) ? await office(file) : await file.text();
  ensure(text.trim(), "没有提取到文字，可直接上传门牌照片。");
  if (/\.json$/i.test(file.name) || /^\s*[\[{]/.test(text)) {
    const data = JSON.parse(text);
    const rows = Array.isArray(data) ? data : data.samples;
    ensure(
      Array.isArray(rows) && rows.length <= 5000,
      "请选择小程序导出的 Wi-Fi 采样 JSON。",
    );
    return { samples: rows };
  }
  ensure(text.length <= 32000, "内容超过 32000 字，请拆成几份后导入。");
  const rows = rowsFromText(text);
  if (rows.length) return { rows };
  return { document: text };
}

export function exportReport(message) {
  const text = [
    message.context,
    message.text,
    ...(message.items || []).map((i) => i.label),
    ...(message.appendix || []),
  ].join("\r\n");
  const url = URL.createObjectURL(
    new Blob(["\uFEFF", text], { type: "text/plain;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "知楼-" + message.file + ".txt";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
