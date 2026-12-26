import test from "node:test";
import assert from "node:assert/strict";
import { passageMap, passageRows } from "../admin/passageMap.js";
import { edgeKey } from "../src/services/passageKey.js";
import { floors } from "../src/data/building.js";
import { floorConnections } from "../src/data/floorConnections.js";

const lift = "connector:lift";
const edge = edgeKey(1, "door", "hall");
const targets = {
  [lift]: "电梯",
  [edge]: "走廊",
  "floor:1": "一楼",
  "floor:2": "二楼",
};
function map(reason = null) {
  return passageMap({
    map: {
      floors: [1, 2].map((floor) => ({
        building: { floor },
        nodes: [
          { id: "door", name: "门口" },
          { id: "hall", name: "门厅" },
        ],
      })),
      connections: [
        {
          id: "lift",
          kind: "lift",
          name: "电梯",
          stops: [1, 2].map((floor) => ({ floor, nodeId: "hall" })),
        },
      ],
    },
    passages: [{ floor: 1, edge: 0, from: "hall", to: "door", reason }],
  });
}

test("同一走廊两端顺序不同仍只显示一行，操作保留原编号", () => {
  const rows = passageRows(map(), { targets, closed: { [edge]: "积水" } });
  assert.equal(rows.length, 4);
  assert.equal(rows[0].key, edge);
  assert.equal(rows[0].name, "门厅 → 门口");
  assert.equal(rows[0].item.edge, 0);
  assert.equal(rows[0].label, "紧急封闭");
  assert.equal(rows[0].otherBlock, false);
  assert.deepEqual(
    passageRows(map()).map((r) => r.kind),
    ["lift", "edge"],
  );
});

test("解除紧急封闭后仍保留地图上的关闭规则", () => {
  const preview = map("施工");
  const [both] = passageRows(preview, { targets, closed: { [edge]: "积水" } });
  assert.equal(both.otherBlock, true);
  assert.match(both.detail, /积水.*施工/);
  const corridor = passageRows(preview, { targets, closed: {} }).find(
    (r) => r.key === edge,
  );
  assert.equal(corridor.label, "已设为封闭");
  assert.equal(corridor.canToggle, false);
});

test("整层关闭影响跨层设施，其他楼层的走廊仍可用", () => {
  const rows = passageRows(map(), { targets, closed: { "floor:2": "检修" } });
  assert.equal(rows.find((r) => r.key === lift).label, "楼层封闭");
  assert.equal(rows.find((r) => r.key === lift).canToggle, false);
  assert.equal(rows.find((r) => r.key === edge).label, "开放");
});

test("双理楼出口只定位一楼，二楼暂停通行不影响出口的长期封闭说明", () => {
  const passages = passageMap({
    map: { floors, connections: floorConnections },
    passages: [],
  });
  assert.equal(passages.has("connector:central-stairs"), true);
  for (const status of [null, { targets, closed: { "floor:2": "检修" } }]) {
    const rows = passageRows(passages, status);
    const exits = rows.filter((row) => row.kind === "exit");
    assert.equal(exits.length, 1);
    const [exit] = exits;
    assert.equal(exit.name, "双理楼出口");
    assert.equal(exit.type, "出口");
    assert.equal(exit.level, "1F");
    assert.deepEqual(exit.nodes, [{ floor: 1, nodeId: "central-stair-start" }]);
    assert.equal(exit.label, "长期封闭");
    assert.equal(exit.canToggle, false);
    assert.doesNotMatch(exit.detail, /楼梯|2F|检修/);
  }
});

test("旧通道从地图移除后仍能查到记录并解除紧急封闭", () => {
  const [old] = passageRows(map(), { targets, closed: { "connector:old": "维修" } }, [
    { target: "connector:old", name: "旧电梯" },
  ]);
  assert.equal(old.name, "旧电梯");
  assert.equal(old.removed, true);
  assert.equal(old.canToggle, true);
  assert.equal(old.otherBlock, true);
});

test("五楼关闭后，管理端仍可控制其余楼层的电梯和楼梯", () => {
  const map = passageMap({
    map: { floors, connections: floorConnections },
    passages: [],
  });
  const targets = Object.fromEntries([...map].map(([id, p]) => [id, p.name]));
  const rows = passageRows(map, { targets, closed: { "floor:5": "检修" } });
  for (const id of [
    "central-stairs",
    "central-lift-a",
    "central-lift-b",
    "west-stairs",
  ]) {
    const row = rows.find((r) => r.key === "connector:" + id);
    assert.equal(row.label, "部分开放");
    assert.equal(row.blocked, false);
    assert.equal(row.canToggle, true);
    assert.match(row.detail, /5F.*检修/);
  }
  const partial = passageRows(map, {
    targets,
    closed: Object.fromEntries([2, 3, 4].map((n) => ["floor:" + n, "施工"])),
  });
  assert.equal(partial.find((r) => r.key === "connector:west-stairs").label, "楼层封闭");
  assert.equal(partial.find((r) => r.key === "connector:central-lift-b").canToggle, true);
});
