import test from "node:test";
import assert from "node:assert/strict";
import { resolveTrip, tripDetails } from "../docs/prototype-v2/recovery.js";

const prior = {
  confirmed: true,
  started: true,
  from: "1:main-entry",
  to: "2:6207",
  method: "lift",
  step: 2,
};
const { d, r } = resolveTrip(prior, []);
const current = { ...prior, ...tripDetails(d, r), revision: 0 };

test("原路线和未记录名称的旧行程均可恢复", () => {
  for (const t of [prior, current]) {
    const state = resolveTrip(t, []);
    assert.equal(state.kind, "ok");
    assert.equal(state.list[state.step].title, "找到东6207门口");
  }
});
test("更名保留目的地和步骤，资料更新不改变导航", () => {
  const renamed = resolveTrip({ ...current, name: "学术报告厅" }, []);
  assert.equal(renamed.kind, "updated");
  assert.equal(renamed.step, 2);
  assert.equal(renamed.d.name, "报告厅");
  assert.equal(resolveTrip({ ...current, area: 100 }, []).kind, "ok");
});
test("同址改号使用版本记录，不按名称猜测目的地", () => {
  const t = { ...current, to: "2:old" };
  const result = resolveTrip(t, [
    { revision: 1, from: t.to, kind: "updated", to: "2:temp", note: "编号调整" },
    { revision: 2, from: "2:temp", kind: "updated", to: current.to },
  ]);
  assert.equal(result.kind, "updated");
  assert.equal(result.step, 2);
  assert.equal(result.d.code, "东6207");
  assert.deepEqual(result.notes, ["编号调整"]);
  assert.equal(resolveTrip(t, []).kind, "check");
});
test("迁址先核对新址，不沿用原来的第 3 步", () => {
  const state = resolveTrip(current, [
    { revision: 1, from: current.to, kind: "moved", to: "2:西6211" },
  ]);
  assert.equal(state.kind, "moved");
  assert.equal(state.d.code, "西6211");
  assert.equal(state.step, undefined);
});
test("只有行程保存后发布的明确撤销记录才触发删除", () => {
  const records = [{ revision: 1, kind: "deleted", from: current.to }];
  assert.equal(resolveTrip(current, records).kind, "deleted");
  assert.equal(resolveTrip({ ...current, revision: 1 }, records).kind, "ok");
  assert.equal(resolveTrip({ ...current, to: "2:missing" }, records).kind, "check");
  assert.equal(resolveTrip({ ...current, confirmed: false }, records).kind, "check");
});
test("起点、门口坐标或路线有变化时保留有效的目的地", () => {
  for (const [diff, kind] of [
    [{ from: "1:missing" }, "origin"],
    [{ path: "old-path" }, "route"],
    [{ door: "old-door" }, "route"],
    [{ step: 100 }, "route"],
  ]) {
    const state = resolveTrip({ ...current, ...diff }, []);
    assert.equal(state.kind, kind);
    assert.equal(state.d.code, "东6207");
  }
});
