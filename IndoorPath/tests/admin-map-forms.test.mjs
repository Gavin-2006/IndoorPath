import test from "node:test";
import assert from "node:assert/strict";
import {
  canConnect,
  entrances,
  floorProblem,
  newId,
  readFloorFile,
} from "../admin/mapForms.js";
import { localTime, operatorName, releaseNote } from "../admin/records.js";
import { mapChanges } from "../admin/diff.js";

test("自动生成的楼栋和通道编号符合保存规则", () => {
  for (const kind of ["building", "lift", "stairs", "room"]) {
    const a = newId(kind);
    assert.match(a, /^[a-z][a-z0-9_-]{1,63}$/);
    assert.notEqual(a, newId(kind));
  }
});
test("添加楼梯或电梯时排除禁用、重复和不相邻的楼梯", () => {
  const map = {
    connections: [],
    floors: [1, 2, 3].map((floor) => ({
      building: { floor, floorLabel: floor + "F" },
      nodes: [
        { id: "open", name: "西楼梯", kind: "stairs" },
        { id: "off", name: "东楼梯", kind: "stairs", navigationDisabled: true },
      ],
      startIds: ["open", "off"],
    })),
  };
  const stops = entrances(map, "stairs");
  assert.deepEqual(
    stops.map((s) => s.label),
    ["1F · 西楼梯", "2F · 西楼梯", "3F · 西楼梯"],
  );
  const [a, b, c] = stops;
  assert.ok(canConnect(map, "stairs", a, b));
  assert.ok(!canConnect(map, "stairs", a, c));
  assert.ok(canConnect(map, "lift", a, c));
  assert.ok(!canConnect(map, "lift", c, a));
  map.connections.push({ stops: [b, a] });
  assert.ok(!canConnect(map, "stairs", a, b));
});
test("地图文件和发布前提示给出下一步", () => {
  assert.throws(() => readFloorFile("???"), /制图人员/);
  assert.throws(() => readFloorFile("{}"), /缺少区域或通道/);
  const level = { floor: 1, label: "一楼", navigable: true };
  const map = {
    manifest: { levels: [level, { floor: 2, navigable: false }] },
    floors: [],
  };
  assert.match(floorProblem(map), /一楼.*导入/);
  const f = {
    building: { floor: 1 },
    rooms: [],
    startIds: ["door"],
    defaultStartId: "door",
  };
  map.floors.push(f);
  assert.match(floorProblem(map), /楼层地图上画出房间/);
  f.rooms.push({ id: "101" });
  assert.match(floorProblem(map), /起点和目的地/);
  f.defaultRoomId = "101";
  assert.equal(floorProblem(map), "");
});
test("历史记录转换时间、操作人和首版说明，保留手工输入的说明", () => {
  assert.equal(localTime("2026-12-17T01:00:00Z"), localTime("2026-12-17T09:00:00+08:00"));
  assert.equal(localTime("2026-12-17T01:00:00"), localTime("2026-12-17T01:00:00Z"));
  assert.equal(operatorName("admin:review"), "review");
  const initial = {
    actor: "system:flyway-v3",
    evidenceRef: "IndoorPath/src/data (initial 1F-2F)",
  };
  assert.equal(operatorName(initial.actor), "系统导入");
  assert.equal(releaseNote(initial), "首次导入一楼和二楼地图");
  assert.equal(releaseNote({ ...initial, actor: "admin:review" }), initial.evidenceRef);
});
test("发布和恢复地图时用两端地名说明走廊变化", () => {
  const preview = (reason) => ({
    map: {
      manifest: { levels: [] },
      connections: [],
      floors: [
        {
          building: { floor: 1 },
          rooms: [],
          nodes: [
            { id: "a", name: "主入口" },
            { id: "b", name: "电梯厅" },
          ],
        },
      ],
    },
    passages: [{ floor: 1, edge: 0, from: "a", to: "b", reason }],
  });
  assert.deepEqual(mapChanges(preview(null), preview("维修")), [
    "1F 主入口 至 电梯厅（开放） → 1F 主入口 至 电梯厅（封闭，维修）",
  ]);
});
