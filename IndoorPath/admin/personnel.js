const labels = { 学号: "STUDENT", 工号: "STAFF" };
export function parseRoster(text, fallback) {
  const people = new Map();
  const repeated = new Set();
  let duplicates = 0,
    header = "",
    columns,
    error = "";
  const lines = text.split(/\r\n?|\n/);
  for (const [index, line] of lines.entries()) {
    if (!line.trim()) continue;
    const cells = line.split(/[,，\t]/).map((s) =>
      s
        .trim()
        .replace(/^"([^"]*)"$/, "$1")
        .trim(),
    );
    if (!columns) {
      if (
        cells.length <= 2 &&
        cells.every((c) => Object.hasOwn(labels, c)) &&
        new Set(cells).size === cells.length
      ) {
        header = cells.join("、");
        columns = cells.map((c) => labels[c]);
        continue;
      }
      columns = [fallback];
    }
    if (cells.length > columns.length) {
      error = "第 " + (index + 1) + " 行有多列。混合导入请在首行写「学号,工号」。";
      break;
    }
    for (const [i, raw] of cells.entries()) {
      if (!raw) continue;
      if (!/^[a-zA-Z0-9_-]{6,32}$/.test(raw)) {
        error =
          "第 " +
          (index + 1) +
          " 行编号无效，请使用 6–32 位数字、英文字母、下划线或连字符。";
        break;
      }
      const number = raw.toUpperCase();
      const kind = columns[i];
      if (people.has(number)) {
        if (people.get(number) !== kind)
          error = "第 " + (index + 1) + " 行的编号同时用作学号和工号，请核对。";
        else {
          duplicates++;
          repeated.add(number);
        }
      }
      people.set(number, kind);
    }
    if (error) break;
    if (people.size > 5000) {
      error = "一次最多导入 5000 人，请分批导入。";
      break;
    }
  }
  const entries = Array.from(people, ([number, kind]) => ({ number, kind }));
  if (!error && text.trim() && !entries.length)
    error = "未找到编号，请在表头下方填写学号或工号。";
  return {
    header,
    repeated: [...repeated],
    entries,
    duplicates,
    error,
    students: entries.filter((e) => e.kind === "STUDENT").length,
  };
}

export const resetLimit = 5000;
export function parseNumbers(text) {
  const numbers = new Set(),
    repeated = new Set(),
    invalid = new Set();
  for (const cell of text.split(/[\s,，、;；]+/)) {
    const raw = cell.replace(/^"([^"]*)"$/, "$1");
    if (!raw || ["学号", "工号", "编号", "学号/工号"].includes(raw)) continue;
    if (!/^[a-zA-Z0-9_-]{6,32}$/.test(raw)) {
      invalid.add(raw);
      continue;
    }
    const number = raw.toUpperCase();
    if (numbers.has(number)) repeated.add(number);
    numbers.add(number);
    if (numbers.size > resetLimit) break;
  }
  return { numbers: [...numbers], repeated: [...repeated], invalid: [...invalid] };
}

export function readRoster(file) {
  if (!/\.(csv|txt)$/i.test(file.name) || file.size > 1024 * 1024)
    throw Error("请选择不超过 1 MB 的 CSV 或 TXT 文件。");
  return file.text();
}

// Insert large spreadsheet columns in one edit, avoiding per-line browser layout.
export function pasteRoster(event) {
  const text = event.clipboardData?.getData("text/plain");
  if (!text || text.length < 4096 || !/[\r\n]/.test(text)) return;
  const field = event.currentTarget;
  event.preventDefault();
  field.setRangeText(
    text.replace(/\r\n?/g, "\n"),
    field.selectionStart,
    field.selectionEnd,
    "end",
  );
  field.dispatchEvent(new Event("input", { bubbles: true }));
}
