import { createServer } from "node:http";
export async function modelFixture() {
  const calls = [];
  const beforeReply = new Map();
  const server = createServer(async (req, res) => {
    let data = "";
    for await (const chunk of req) data += chunk;
    const request = JSON.parse(data),
      message = request.messages[1].content;
    const facts = JSON.parse(Array.isArray(message) ? message[0].text : message);
    const q = facts.questions.at(-1);
    calls.push({ facts, request });
    await beforeReply.get(q)?.();
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    const samples = new Map([
      [
        "我腿脚不方便，想找个不用爬楼梯的厕所",
        {
          reply: "错误建议",
          intent: "nearby",
          kind: "toilet",
          inventory: true,
          mode: "stairs",
          to: "2:wc-men",
        },
      ],
      [
        "全楼所有卫生间都列出来给我选",
        { reply: "清单", intent: "inventory", inventory: true, purpose: "厕所" },
      ],
      [
        "有没有亲子卫生间",
        { reply: "错误建议", intent: "nearby", kind: "toilet", to: "2:wc-men" },
      ],
      ["带我去二楼报告厅", { reply: "未确定", intent: "route", to: "2:6207" }],
      [
        "二楼有哪些房间用于天文观测",
        { reply: "错误的模拟建议", inventory: true, floor: 2, purpose: "天文观测" },
      ],
      [
        "从主入口去东6207，不想坐电梯",
        { reply: "去报告厅。", from: "1:@main-entry", to: "2:6207", mode: "lift" },
      ],
      [
        "从主入口到东6207，不乘电梯",
        { reply: "去报告厅。", from: "1:@main-entry", to: "2:6207", mode: "stairs" },
      ],
      [
        "从东6207回主入口，只坐电梯",
        { reply: "乘中央电梯下楼", from: "2:6207", to: "1:@main-entry", mode: "stairs" },
      ],
      [
        "中央电梯在维修吗？",
        { reply: "从中央直梯下至一层。", reasoning: "坐直梯下至一层。" },
      ],
      ["现在该怎么办？", { reply: "从中央直 梯下至一层。" }],
      ["还有别的办法吗？", { reply: "去中间那部按 1F，再等门开。" }],
    ]);
    const reply =
      samples.get(q) ??
      (q === "返回"
        ? {
            reply: "乘中央电梯下楼",
            reasoning: "乘中央电梯下楼",
            from: "2:6207",
            to: "1:@main-entry",
            mode: "lift",
          }
        : q === "九楼有哪些房间"
          ? { reply: "第九层", inventory: true, floor: 9 }
          : q === "介绍二楼东区所有房间"
            ? {
                reply: "二楼 · 东区\n\n房间和设施",
                inventory: true,
                floor: 2,
                zone: "east",
              }
            : { reply: "请核对房间号。", roomKeys: ["3:fake", "2:6209"] });
    const body = JSON.stringify(reply);
    for (const content of [body.slice(0, 13), body.slice(13)])
      res.write(
        "data: " + JSON.stringify({ choices: [{ delta: { content } }] }) + "\n\n",
      );
    res.end("data: [DONE]\n\n");
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return {
    calls,
    beforeReply,
    endpoint: "http://127.0.0.1:" + server.address().port + "/model",
    close: () => server.close(),
  };
}
