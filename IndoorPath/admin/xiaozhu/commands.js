import { inventory, floorOf, atFloor, resolveRoom, link, result } from "./inspect.js";
import {
  walkConnectors,
  landingClear,
  roamFloor,
  stops,
} from "../../src/services/roamFloors.js";
import { createWalkSpace } from "../../src/services/walkSpace.js";

export function plain(q) {
  return q
    .trim()
    .replace(/[。！!]+$/, "")
    .replace(/^(?:请|帮我|麻烦|小筑[，, ]*|直接|一下)+/, "")
    .trim();
}
const label = { code: "门牌", name: "名称", verified: "现场核对", purpose: "用途" };
const value = (v) => (v === true ? "已核对" : v === false ? "待核对" : v || "待确认");
const display = (r) => r.floor + "F " + r.code;
const liveId = (c) => c.live?.map.manifest.building.snapshotId;
function draftRequired(c) {
  if (!c.draft)
    return result(
      c.role === "ADMIN"
        ? "还没有草稿。先发送「新建草稿」，再修改房间。"
        : "请先在后台新建草稿，再修改房间。",
      [link("打开楼层地图", "plan")],
    );
  if (c.view === "past")
    return result("当前是历史版本。请先切换到草稿再修改。", [
      link("打开草稿", "plan", { view: "draft" }),
    ]);
}
function changes(c, edits, ignored = []) {
  const rooms = [],
    items = [],
    seen = new Set();
  for (const [room, fields] of edits) {
    const next = { id: room.id, floor: room.floor };
    const key = room.floor + ":" + room.id;
    if (seen.has(key)) return result("同一个房间出现了多次，请先合并重复记录。");
    seen.add(key);
    const diffs = [];
    for (const [k, v] of Object.entries(fields)) {
      if (v === (room[k] ?? "")) continue;
      next[k] = v;
      diffs.push(label[k] + " · " + value(room[k]) + " → " + value(v));
    }
    if (!diffs.length) continue;
    rooms.push(next);
    items.push({ label: display(room) + "\n" + diffs.join("\n") });
  }
  for (const code of ignored) items.push({ label: "未匹配或门牌不唯一 · " + code });
  if (!rooms.length)
    return result(
      "没有可写入的差异。" + (ignored.length ? "请核对门牌或先在地图上画出新房间。" : ""),
      items,
    );
  if (rooms.length > 150) return result("一次最多处理 150 间，请按楼层分批提交。", items);
  const { snapshotId, edit } = c.draft?.draft || {};
  return {
    ...result(
      "修改草稿中的 " +
        rooms.length +
        " 个地点" +
        (ignored.length ? "，跳过 " + ignored.length + " 条未匹配记录" : "") +
        "。",
      items,
    ),
    command: {
      kind: "ROOMS",
      building: c.building,
      snapshot: snapshotId,
      revision: edit,
      rooms,
    },
  };
}

export function compareRecords(c, rows) {
  const base = c.draft || c.live;
  const list = inventory(base);
  const changeset = [],
    ignored = [];
  for (const entry of rows) {
    const room = resolveRoom(list, entry.code);
    if (!room) {
      ignored.push(entry.code);
      continue;
    }
    const fields = {};
    if (entry.name) fields.name = entry.name;
    if (entry.purpose) fields.purpose = entry.purpose;
    changeset.push([room, fields]);
  }
  const diff = changes(c, changeset, ignored);
  if (diff.command) {
    if (!c.draft || c.view === "past") {
      delete diff.command;
      diff.text =
        "对照" + (c.draft ? "草稿" : "已发布地图") + "发现差异。" + draftRequired(c).text;
    } else {
      diff.text = "请核对附件中的门牌和名称。" + diff.text;
      diff.review = true;
    }
  }
  return diff;
}

function roomEdits(q, c) {
  const bulk = q.match(
    /^(?:把|将)?(\d{1,3}|[一二三四五六七八九十])(?:楼|层|F)(?:的)?(?:所有|全部)?(?:用途(?:还)?(?:未确认|待确认|不明|待核实|不确定))(?:的)?(?:房间|地点)(?:都|全部|统一|批量)?(?:标记|设|改)(?:为|成)(?:待|未)(?:现场)?核对$/i,
  );
  const match = q.match(
    /^(?:把|将)?(?:草稿(?:中|里)?的?)?((?:(?:\d+|[一二三四五六七八九十])(?:楼|层|F))?(?:[东西]?\d{3,}(?:-\d+)?(?:[、,，和][东西]?\d{3,}(?:-\d+)?)*|这个房间|这间房|选中的房间))(?:的)?(房间名称|名称|名字|房间号|门牌号?|用途|核对状态)?(?:修改为|改成|改为|改名为|重命名为|设为|设置为|标记为|改叫)([^，,。；;!?！？\n]{1,160})$/i,
  );
  if (!bulk && !match) return;
  const warning = draftRequired(c);
  if (warning) return warning;
  const list = inventory(c.draft);
  if (bulk) {
    const pending = list.filter((r) => r.floor === floorOf(q) && r.purposeUncertain);
    return changes(
      c,
      pending.map((r) => [r, { verified: false }]),
    );
  }
  const term = match[1],
    floor = floorOf(term);
  const names = term
    .replace(/^(?:\d+|[一二三四五六七八九十])(?:楼|层|F)/i, "")
    .split(/[、,，和]/);
  const found = names.map((t) =>
    /房/.test(t)
      ? list.find((r) => r.floor === c.floor && r.id === c.selected)
      : resolveRoom(
          list.filter((r) => !floor || r.floor === floor),
          t,
        ),
  );
  if (found.some((r) => !r))
    return result("草稿中找不到唯一对应的房间。请提供带东、西区的完整门牌。");
  let newValue = match[3].replace(/^[「“"]|[」”"]$/g, "").trim();
  let field = match[2];
  if (!field && /^(?:用途)?待(?:确认|核实)$/.test(newValue)) field = "用途";
  const mark = /^(已|未|待)(?:现场)?核对(?:过)?$/.test(newValue);
  if (field === "核对状态" && !mark)
    return result("核对状态可选「已核对」或「待核对」。");
  if (!newValue || /然后|并且|同时|再把|并将|并改/.test(newValue))
    return result("请一次指定一个字段和新值。");
  let key =
    mark && (!field || field === "核对状态")
      ? "verified"
      : field === "用途"
        ? "purpose"
        : /门牌|房间号/.test(field)
          ? "code"
          : "name";
  if (key === "verified") newValue = newValue.startsWith("已");
  if (key === "purpose" && /^(?:用途)?待(?:确认|核实)$/.test(newValue)) newValue = "";
  if (key === "code" && (newValue.length > 64 || found.length !== 1))
    return result("请逐间修改门牌号。");
  return changes(
    c,
    found.map((r) => [r, { [key]: newValue }]),
  );
}

const linkNames = new Map([
  ["西区楼梯", "west"],
  ["西端楼梯", "west"],
  ["门厅弧形楼梯", "hall"],
  ["门厅弧梯", "hall"],
  ["门厅楼梯", "hall"],
  ["弧形楼梯", "hall"],
  ["中部楼梯", "central"],
  ["中央楼梯", "central"],
  ["中央电梯A", "lift-a"],
  ["中央电梯B", "lift-b"],
  ["A梯", "lift-a"],
  ["B梯", "lift-b"],
  ["中央电梯", "lift"],
  ["电梯", "lift"],
]);

function landingEdit(q, c, config) {
  const match = q.match(
    /^(?:把|将)?(?:漫游(?:中|里)?的?)?((?:第)?(?:\d{1,2}|[一二三四五六七八九十])(?:楼|层|F)的?)?((?:截图|图片|照片|图)[中里上]面?的?)?(?:(?:这[个部座处]?|当前|选中|圈出|圈选)的?)?(门厅弧形楼梯|门厅弧梯|门厅楼梯|弧形楼梯|西区楼梯|西端楼梯|中部楼梯|中央楼梯|楼梯)的?(?:漫游|换层)?(?:落点|落脚点|到达点)(.*)$/i,
  );
  if (!match) return;
  const [, level, picture, stair, instruction] = match;
  const floor = level ? floorOf(level) : c.floor;
  if (c.tab !== "go" && !q.includes("漫游"))
    return result(
      "要改换层后的站立位置，请在「漫游管理」选择楼梯落点。地图上的导航点需在草稿中调整。",
      [link("查看漫游落点", "go", { floor })],
    );
  const reset = /^(?:复位|重置|恢复默认(?:位置)?|恢复原位)$/.test(instruction);
  const move = instruction.match(
    /^(?:往|向|朝)?(前|后)(?:挪动?|移动?|平移|调整?|退)?(\d{1,3}(?:\.\d{1,2})?|一|两|二|半)(米|厘米|公分|cm|m)$/i,
  );
  if (!move && !reset)
    return result(
      "请写明方向和距离，例如「这个楼梯的落点往后挪一米」。面向楼梯，往后是退向走廊。",
    );
  const amount = move && ({ 一: 1, 两: 2, 二: 2, 半: 0.5 }[move[2]] ?? Number(move[2]));
  const cm = reset ? 0 : amount * (/^(米|m)$/i.test(move[3]) ? 100 : 1);
  const delta = reset ? 0 : Math.round(cm) * (move[1] === "后" ? 1 : -1);
  if (!reset && (!delta || Math.abs(cm - Math.round(cm)) > 1e-6))
    return result("请填写整厘米的移动距离，例如「后移 30 厘米」。");
  if (c.building !== "shuangli" || !c.online || !liveId(c))
    return result("当前楼栋没有可编辑的漫游设置。");
  const data = c.live.map.floors.find((f) => f.building.floor === floor);
  if (!data || !roamFloor(floor, {}, data)?.roamModel)
    return result("该楼层没有可调整的漫游模型。");
  // A screenshot may show a different staircase from the one currently in
  // the preview. Resolve "这个楼梯" against all candidates on the target floor.
  const named = linkNames.get(stair);
  if (picture && !named && !c.stairPhoto)
    return result("这条消息没有附图。请粘贴楼梯画面，或写明楼梯名称。");
  const locateInImage = c.stairPhoto && !named && (picture || !q.includes("选中"));
  const focus = named || (!locateInImage && c.floor === floor && c.activeStair);
  const candidates = stops(floor).filter(
    (s) => s.id !== "lift" && (!focus || s.id === focus),
  );
  if (!candidates.length) return result(floor + "F 没有这处楼梯，请核对到达楼层。");
  if (!config) return { needsRoam: true };
  const space = createWalkSpace(roamFloor(floor, config, data));
  const movement = reset
    ? "恢复到默认位置"
    : (delta > 0 ? "后移 " : "前移 ") + Math.abs(delta) / 100 + " 米";
  const choices = candidates.map(({ id, name }) => {
    const target = floor + "/" + id;
    const current = config.landingOffsetsCm?.[target] || 0;
    const offsetCm = reset ? 0 : current + delta;
    const label = floor + "F " + name;
    if (offsetCm === current) return { id, label, text: label + "落点已在默认位置。" };
    if (offsetCm < -50 || offsetCm > 200)
      return {
        id,
        label,
        text: label + "落点超出可调范围。相对默认位置最多前移 0.5 米、后移 2 米。",
      };
    if (!reset && !landingClear(floor, id, offsetCm, space))
      return { id, label, text: label + "的新落点或途中有障碍，请缩短距离。" };
    return {
      id,
      label,
      text:
        "从" +
        name +
        "到达 " +
        floor +
        "F 时，漫游落点" +
        movement +
        (reset ? "。" : delta > 0 ? "，离台阶更远。" : "，更靠近台阶。") +
        "地图和导航保持原样。",
      command: {
        kind: "ROAM_LANDING",
        building: c.building,
        snapshot: liveId(c),
        revision: config.revision,
        target,
        offsetCm,
      },
    };
  });
  if (locateInImage) return { stairFloor: floor, choices, movement };
  if (choices.length === 1) return choices[0];
  return {
    text:
      "请选择要调整的 " +
      floor +
      "F 楼梯。落点将" +
      movement +
      (reset ? "。" : "。方向以面向楼梯为准，往后是退向走廊。"),
    choices,
  };
}

function roamEdits(q, c, config) {
  const landing = landingEdit(q, c, config);
  if (landing) return landing;
  const toggle = q.match(
    /^(?:把|将)?(关闭|暂停|停用|恢复|开启|开放|启用)(.+?)(?:的)?(?:手动)?漫游$/,
  );
  const door = q.match(
    /^(?:把|将)?(?:漫游(?:中|里)?的?)?([东西]?\d{3,}(?:-\d+)?)(?:的)?漫游门牌(?:改为|设为|改成|关联到|恢复为)([^，,。；;!！?？]{1,32})$/,
  );
  if (!toggle && !door) return;
  if (!c.online || !liveId(c) || c.building !== "shuangli")
    return result("当前楼栋未提供可编辑的漫游设置。");
  if (!config) return { needsRoam: true };
  const base = { building: c.building, snapshot: liveId(c), revision: config.revision };
  if (toggle) {
    const closed = /关闭|停用|暂停/.test(toggle[1]);
    const n = atFloor(toggle[2], c),
      id = linkNames.get(toggle[2].toUpperCase());
    if (id === "lift")
      return result("请指定上方的 A 梯或下方的 B 梯，例如「关闭 B 梯漫游」。");
    const floor =
      /^(?:(?:第)?[1-8一二三四五六七八](?:楼|层|F)|本层|这层|当前楼层)$/i.test(
        toggle[2],
      ) &&
      n >= 1 &&
      n <= 8;
    if (!floor && !id) return result("请写明一层楼或一处换层设施，例如「关闭3楼漫游」。");
    const wasClosed = floor
      ? config.closedFloors.includes(n)
      : config.closedLinks.includes(id) ||
        (id.startsWith("lift-") && config.closedLinks.includes("lift"));
    if (wasClosed === closed)
      return result("漫游设置已是该状态。临时封闭仍以通道管理为准。");
    return {
      text:
        (closed ? "关闭" : "开放") +
        (floor ? n + "F" : walkConnectors.find((t) => t.id === id).name) +
        "的漫游，立即生效。",
      command: {
        ...base,
        kind: floor ? "ROAM_FLOOR" : "ROAM_LINK",
        target: floor ? String(n) : id,
        closed,
      },
    };
  }
  const rooms = inventory(c.live);
  const all = rooms.flatMap((r) => [
    r,
    ...(r.otherDoors || []).map((d) => ({ ...d, floor: r.floor, code: d.id })),
  ]);
  const r = resolveRoom(all, door[1]);
  if (!r) return result("请提供完整的漫游门牌或门编号。");
  const v = door[2];
  const target = r.floor + "/" + r.id;
  let edit;
  if (q.includes("关联到")) {
    const parent = resolveRoom(
      rooms.filter((x) => x.floor === r.floor),
      v,
    );
    if (!parent || parent.id === r.id)
      return result("请选择本层另一间有独立门牌的房间。");
    edit = { mode: "link", target: parent.id };
  } else
    edit =
      v === "默认"
        ? null
        : v === "无用途"
          ? { mode: "unused" }
          : { mode: "named", name: v };
  return {
    text:
      display(r) +
      " 漫游门牌" +
      (edit?.mode === "link" ? "关联到" : "设为") +
      v +
      "，立即生效。",
    command: { ...base, kind: "ROAM_DOOR", target, door: edit },
  };
}

export function plan(q, c, config) {
  q = plain(q);
  if (
    !c.building ||
    /[?？\n]|不要|请勿|别把|如果|能否|可否|假设|是否|怎么|如何|预览|模拟|演示|只看|暂不|不执行|能不能|可不可以|禁止|[吗呢]$|好不好|行不行|可行不|不用改/.test(
      q,
    )
  )
    return;
  // Normalize spacing in the instruction only. Names and closure reasons are literal values.
  const separator = q.match(
    /(?:修改为|改成|改为|改名为|重命名为|设为|设置为|标记为|改叫|关联到|恢复为|[，,])/,
  );
  const end = separator ? separator.index + separator[0].length : q.length;
  q = q.slice(0, end).replace(/\s+/g, "") + q.slice(end).trim();
  q = q.replace(
    /^(?:把|将)?(.+?)(?:的)?漫游(关掉|关闭|停用|开启|恢复)$/,
    (_, target, action) => (action === "关掉" ? "关闭" : action) + target + "漫游",
  );
  if (/^(?:新建|创建|建立)(?:一份|一个)?(?:地图)?草稿$/.test(q)) {
    if (c.draft)
      return result("已经有一份草稿了。", [link("查看草稿", "plan", { view: "draft" })]);
    if (c.role !== "ADMIN")
      return result("当前账号无法撤销新建草稿，请直接使用后台的「新建草稿」。");
    if (!liveId(c)) return result("没有可用的发布版。");
    return {
      text: "根据当前发布版创建草稿。",
      command: { building: c.building, kind: "DRAFT", snapshot: liveId(c), revision: 0 },
    };
  }
  const edits = roamEdits(q, c, config) || roomEdits(q, c);
  if (edits) return edits;
  const passage = q.match(
    /^(临时封闭|紧急封闭|解除封闭|恢复通行)(.{1,45}?)(?:[，,](?:原因[是为：:]?)?([^，,。]{1,160}))?$/,
  );
  if (!passage) return;
  const closed = passage[1].includes("封闭") && passage[1] !== "解除封闭";
  if (!c.restrictions || c.restrictions.snapshotId !== liveId(c) || !c.online)
    return result("无法确认最新通行情况，请先刷新。");
  if (c.building === "shuangli" && c.restrictions.targets["connector:central-lift-a"]) {
    if (/^(中央)?电梯$/.test(passage[2]))
      return result(
        "请指定上方的 A 梯或下方的 B 梯，例如「临时封闭 B 梯，原因是检修」。",
      );
    const car = passage[2].match(/^(?:(?:中央)?电梯([AB])|([AB])梯)$/i);
    if (car) passage[2] = "中央电梯" + (car[1] || car[2]).toUpperCase();
  }
  const floor = floorOf(passage[2]);
  const k = Object.entries(c.restrictions.targets).filter(
    ([key, title]) =>
      title.replace(/\s/g, "") === passage[2] ||
      (/^[一二三四五六七八1-8](楼|层|F)$/.test(passage[2]) && key === "floor:" + floor),
  );
  if (k.length !== 1)
    return result("没有唯一匹配的通道，请按通道管理中的名称填写。", [
      link("查看通道管理", "route"),
    ]);
  const [target, title] = k[0];
  if (Boolean(c.restrictions.closed[target]) === closed)
    return result("该通道已经是所需状态。");
  if (!passage[3])
    return result("请附上原因，例如「临时封闭中央电梯 B，原因是例行检修」。");
  return {
    text: passage[1] + title + "，立即影响访客导航。原因是" + passage[3] + "。",
    command: {
      building: c.building,
      kind: "PASSAGE",
      snapshot: liveId(c),
      revision: c.restrictions.passageRevision,
      closed,
      reason: passage[3],
      target,
    },
  };
}
