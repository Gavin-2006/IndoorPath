import { newId } from "./mapForms.js";
import { nearestNode, withDoor, overlap } from "./roomPosition.js";

export function makeRoom(floor, shape) {
  const node = nearestNode(floor, shape.x, shape.z);
  return {
    id: newId("room"),
    code: "",
    name: "",
    numbered: true,
    floor: floor.building.floor,
    source: "地图绘制",
    verified: false,
    purposeUncertain: true,
    tags: [],
    ...withDoor(floor, shape, node || shape),
  };
}

function location(r) {
  const { x, z, width, depth, doorX, doorZ, doorSide, zone, anchor, outline } = r;
  return {
    x,
    z,
    width,
    depth,
    doorX,
    doorZ,
    doorSide,
    zone,
    anchor,
    ...(outline ? { outline } : {}),
  };
}

function values(room) {
  const code = room.code.trim(),
    purposeUncertain = !!room.purposeUncertain;
  const tags =
    room.tagText == null
      ? room.tags
      : room.tagText
          .split(/[，,、]/)
          .map((s) => s.trim())
          .filter(Boolean);
  return {
    code,
    name: room.name.trim() || (purposeUncertain ? "用途待核实" : code),
    source: room.source.trim(),
    numbered: room.numbered,
    verified: room.verified,
    tags,
    ...(room.area != null && room.area !== "" ? { area: room.area } : {}),
    purposeUncertain,
    ...(!purposeUncertain ? { purpose: (room.purpose || "").trim() } : {}),
    location: location(room),
  };
}

// Send changed fields only. In particular, a rename must not rewrite an existing shape.
export function roomChanges(original, rooms) {
  const previous = new Map(original.map((room) => [room.id, room]));
  const add = [],
    update = [],
    errors = [];
  const invalid = (room, field, message) => errors.push({ id: room.id, field, message });
  for (const room of rooms) {
    const old = previous.get(room.id);
    previous.delete(room.id);
    if (old === room) continue;
    const data = values(room);
    if (old) {
      const before = values(old);
      const patch = Object.fromEntries(
        Object.entries(data).filter(
          ([k, v]) => JSON.stringify(v) !== JSON.stringify(before[k]),
        ),
      );
      if (!Object.keys(patch).length && !(old.area && room.area === "")) continue;
      if (patch.purpose != null) patch.purposeUncertain = false;
      update.push({ id: room.id, patch });
    } else add.push({ id: room.id, ...data });
    const code = data.code.toLowerCase();
    if (!code)
      invalid(room, "code", room.numbered ? "请填写房间号。" : "请填写地图简称。");
    else if (
      rooms.some(
        (other) =>
          other.id !== room.id &&
          [other.code.trim().toLowerCase(), other.id.toLowerCase()].includes(code),
      )
    )
      invalid(room, "code", "本层已用过这个房间号或简称，请加上区域名来区分。");
    const changedPurpose =
      !old ||
      room.purposeUncertain !== old.purposeUncertain ||
      room.purpose !== old.purpose;
    if (changedPurpose && !data.purposeUncertain && !data.purpose)
      invalid(room, "purpose", "请填写房间用途，或勾选「用途待确认」。");
    if (!data.source) invalid(room, "source", "请填写资料来源。");
    if (old?.area && room.area === "")
      invalid(room, "area", "请保留实测面积，或填写新的面积。");
    if (
      data.area != null &&
      (!(data.area > 0) ||
        data.area >= 1e8 ||
        !/^\d+(\.\d{1,4})?$/.test(String(data.area)))
    )
      invalid(room, "area", "面积须大于 0，最多 8 位整数、4 位小数。");
    if (data.tags.length > 32 || data.tags.some((s) => s.length > 64))
      invalid(room, "tags", "最多 32 个关键词，每个不超过 64 个字。");
    if (!room.anchor || !room.zone)
      invalid(room, "anchor", "请选择门外的走廊连接点和区域。");
    if (!old || update.at(-1)?.patch.location) {
      const other = rooms.find((r) => r.id !== room.id && overlap(r, room));
      if (other)
        invalid(
          room,
          "geometry",
          "与" + (other.code || "未命名房间") + "重叠，请移动房间或缩小轮廓。",
        );
    }
  }
  const remove = [...previous.keys()];
  const count = add.length + update.length + remove.length;
  return { batch: { add, update, remove }, count, errors };
}
