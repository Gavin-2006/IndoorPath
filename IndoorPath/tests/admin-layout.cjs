const { resolve } = require("node:path");
const { mkdirSync } = require("node:fs");

// Runs inside the isolated browser fixture, never against the development database.
module.exports = function layoutChecks(page, errors) {
  const desktop = page.viewportSize();
  const output = process.env.ADMIN_SCREENSHOTS;
  if (output) mkdirSync(output, { recursive: true });
  return async (name, stress = false) => {
    for (const [width, height] of [
      [320, 640],
      [360, 800],
      [390, 844],
      [681, 840],
      [768, 1024],
      [851, 660],
      [1024, 600],
      [1280, 720],
      [desktop.width, desktop.height],
    ]) {
      await page.setViewportSize({ width, height });
      const issues = await page.evaluate(async (stress) => {
        await document.fonts.ready;
        await new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        );
        const all = (selector) => [...document.querySelectorAll(selector)];
        const failures = new Set();
        const saved = [];
        if (stress) {
          for (const selector of [
            ".room-code",
            ".roomlist button span:nth-child(2)",
            ".picked b",
            ".picked strong",
            ".board-heading strong",
            "tbody td:nth-child(2)",
            ".detail",
          ]) {
            const el = document.querySelector(selector);
            if (!el || el.children.length) continue;
            saved.push([el, el.textContent]);
            el.textContent = "管理端长名称检查" + "ABC123".repeat(20);
          }
        }
        if (document.documentElement.scrollWidth > innerWidth)
          failures.add("页面横向滚动");
        for (const el of all(
          ".workspace, aside, .work, nav, header, .body, .board, .board-heading, .legend, .directory, button, .room-code, .picked, .tools, .switch, .table-wrap, td, .fields, .grid, .credentials, form, .modal-title, footer, dialog, .toast",
        )) {
          if (!el.clientWidth) continue;
          if (el.scrollWidth > el.clientWidth + 1)
            failures.add(
              el.localName +
                "." +
                el.className +
                " 超宽 " +
                (el.scrollWidth - el.clientWidth),
            );
        }
        const rect = (el) => el.getBoundingClientRect();
        for (const icon of all(".icon")) {
          const r = rect(icon);
          if (!r.width) continue;
          const box = rect(icon.parentElement);
          if (!icon.querySelector("path[d]") || Math.abs(r.width - r.height) > 1)
            failures.add("图标缺失或变形");
          if (
            getComputedStyle(icon.parentElement).flexDirection === "row" &&
            Math.abs(r.top + r.bottom - box.top - box.bottom) > 2
          )
            failures.add("图标偏移 " + icon.parentElement.className);
        }
        for (const selector of [
          ".roomlist button > .icon",
          ".roomlist .object-icon .icon",
          ...(innerWidth > 850 ? ["nav button .icon"] : []),
        ]) {
          if (new Set(all(selector).map((el) => Math.round(rect(el).left))).size > 1)
            failures.add(selector + " 未对齐");
        }
        for (const [a, b] of [
          [".legend", ".zoom"],
          [".floorbar", ".board-heading"],
          [".floorbar", ".legend"],
        ]) {
          const x = document.querySelector(a),
            y = document.querySelector(b);
          if (!x || !y) continue;
          const r = rect(x),
            s = rect(y);
          if (
            r.left < s.right &&
            s.left < r.right &&
            r.top < s.bottom &&
            s.top < r.bottom
          )
            failures.add(a + " 与 " + b + " 重叠");
        }
        if (document.querySelector(".badges")) {
          const boxes = all(".room-badge rect").map(rect);
          if (boxes.length !== all(".roomlist button").length)
            failures.add("房间号缺失 " + boxes.length);
          for (const [i, b] of boxes.entries()) {
            if (
              boxes
                .slice(i + 1)
                .some(
                  (o) =>
                    b.left < o.right &&
                    b.right > o.left &&
                    b.bottom > o.top &&
                    b.top < o.bottom,
                )
            )
              failures.add("房间号重叠");
          }
        }
        const account = document.querySelector(".account");
        if (
          innerWidth <= 850 &&
          account &&
          rect(account).bottom > rect(document.querySelector("nav")).top
        )
          failures.add("账号操作未在顶栏");
        for (const row of all("tbody tr")) {
          const labels = [...row.closest("table").querySelectorAll("th")].map((th) =>
            th.textContent.trim(),
          );
          if ([...row.cells].some((cell, i) => cell.dataset.label !== labels[i]))
            failures.add("表格字段错位");
        }
        const footer = document.querySelector("dialog[open] footer");
        if (footer && rect(footer).bottom > innerHeight + 1)
          failures.add("弹窗按钮超出屏幕");
        for (const [el, value] of saved) el.textContent = value;
        return [...failures];
      }, stress);
      for (const issue of issues) errors.push(name + " " + width + " " + issue);
      if (output && !stress && [390, desktop.width].includes(width)) {
        await page.screenshot({
          path: resolve(output, name + "-" + width + ".png"),
          animations: "disabled",
          style: ".toast{visibility:hidden}",
        });
      }
    }
  };
};
