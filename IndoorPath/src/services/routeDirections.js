import { carFromLink } from "../data/liftCars.js";
// Directions follow the visitor's path in the floor plan. A rotated or tilted
// camera must never swap their left and right. In plan coordinates +z is down.
function sideAt(points, index) {
  const a = points[index - 1],
    b = points[index],
    c = points[index + 1];
  if (!a || !c) return "";
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const ex = c.x - b.x,
    ez = c.z - b.z;
  const angle = Math.atan2(dx * ez - dz * ex, dx * ex + dz * ez);
  if (Math.abs(angle) < Math.PI / 4 || Math.abs(angle) > (5 * Math.PI) / 6) return "";
  return angle > 0 ? "右" : "左";
}

const labels = {
  "main-entry": "主入口",
  "hall-east": "东区走廊口",
  "hall-west": "西区走廊口",
  "hall-south": "入口门厅",
  "lift-start": "电梯口",
  "hall-stair-start": "弧形楼梯口",
  "west-stair-start": "西端楼梯口",
  "central-stair-start": "中部楼梯口",
  "west-wc-turn": "西区楼梯平台",
  "platform-approach": "楼梯平台",
  "hall-stair-approach": "弧形楼梯前",
  "west-wc": "卫生间过道",
};
const nameOf = (point) => labels[point.id] || point.name;
const isToilet = (room) => room.id.startsWith("wc-");
const roomLabel = (room) =>
  isToilet(room)
    ? room.name
    : room.code +
      (["接待室", "学习指导室", "茶水间", "报告厅"].includes(room.name) ? room.name : "");

// Stop for confirmation at identifiable junctions only. Short approaches
// (e.g. the turn just outside the lift) belong in the same instruction.
function stopsFor(points, endOfWalk, starts) {
  const stops = [0];
  for (let i = 1; i < endOfWalk; i++) {
    const p = points[i];
    if (!sideAt(points, i) || !starts.some((s) => s.id === p.id)) continue;
    const near = (q) => Math.hypot(p.x - q.x, p.z - q.z) <= 5;
    if (!near(points[stops.at(-1)]) && !near(points[endOfWalk])) stops.push(i);
  }
  return stops;
}

function landmarksAlong(points, from, to, rooms) {
  const markers = [];
  for (let i = from + 1; i < to; i++) {
    const p = points[i];
    const room = rooms.find((r) => r.anchor === p.id);
    // A shared lobby can lead to several doors. Only use individual door
    // approaches as evidence that the visitor passes a particular room.
    if (
      !room ||
      isToilet(room) ||
      points[0].anchor === p.id ||
      !p.id.endsWith("-approach")
    )
      continue;
    markers.push({
      index: i,
      text: room.code,
      label: roomLabel(room),
      x: room.doorX,
      z: room.doorZ,
    });
  }
  if (markers.length <= 2) return markers;
  // Prefer a named landmark and the last door. On 1F the east toilets
  // follow 东6113 on the same side of the corridor.
  const before = markers.slice(0, -1);
  const first =
    before.find((m) => m.label !== m.text) ||
    before.find((m) => m.text === "东6113" && points[to].id.startsWith("wc-east-")) ||
    before[0];
  return [first, markers.at(-1)];
}

function destinationCue(points, room) {
  if (room.isEntrance) return "走到主入口";
  const label =
    roomLabel(room) +
    (room.plateCode ? "（门牌 " + room.plateCode + "）" : "") +
    (room.entranceId && !room.marked ? "的无牌侧门" : "");
  if (room.anchor === "west-wc") return `在过道尽头找${room.name}的标志`;
  const side = sideAt(points, points.length - 2);
  if (side) return `${label}在${side}手边`;
  if (points.length === 2) return `在这里找${label}的入口`;
  return `往前走到${label}门口`;
}

// A turn is relative to the previous leg. The first turn out of a room
// is relative to the person facing away from its door, never the phone.
function departure(points, from, end, endName) {
  const start = points[from];
  const next = points[from + 1];
  const turn = sideAt(points, from);
  const corridor =
    next.zone === "east" ? "东区走廊" : next.zone === "west" ? "西区走廊" : "";
  if (turn) {
    const toward =
      next.id === "west-wc"
        ? "走进卫生间过道"
        : corridor
          ? `沿${corridor}直走`
          : `往${endName}走`;
    return { title: `${turn}转，${toward}`, turn };
  }
  if (start.anchor === "west-wc" && end > 1) return { title: "沿过道走回西端楼梯前厅" };
  const atDoor = start.roomId && end > 1 && sideAt(points, 1);
  if (atDoor)
    return { title: `背对${start.name.replace(/门口$/, "")}，${atDoor}转`, turn: atDoor };
  if (start.id === "main-entry")
    return {
      title:
        next.id === "hall-stair-approach" ? "进门后往左前方走" : "进门后从学院墙右侧绕行",
    };
  if (start.id === "hall-stair-start" && next.id === "hall-stair-approach")
    return { title: "从弧形楼梯口走到入口门厅" };
  if (start.kind === "lift") return { title: "从电梯口走到门厅" };
  if (next.id === "west-wc") return { title: "走进卫生间过道" };
  if (next.id === "hall-center") return { title: `往${nameOf(next)}走` };
  if (start.id === "west-stair-start" && next.id === "west-landing")
    return { title: "从楼梯口往西区走廊走" };
  if (
    corridor &&
    end >= from + 1 &&
    !start.roomId &&
    points[from + 1].id.endsWith("-approach")
  )
    return { title: `沿${corridor}直走` };
  return { title: `走到${endName}`, direct: true };
}

function alongTheWay(points, from, end, markers, floor) {
  const cues = [];
  for (let i = from + 1; i < end; i++) {
    const p = points[i];
    const marker = markers.find((m) => m.index === i);
    if (marker) {
      cues.push(`经过${marker.label}`);
      continue;
    }
    if (i === 1 && points[0].roomId) continue;
    const turn = sideAt(points, i);
    if (p.id === "hall-south" && floor === 1) {
      cues.push(
        turn
          ? `在入口门厅${turn}转，留意台阶`
          : points.at(-1)?.id === "@main-entry-door"
            ? "下台阶后从学院墙左侧绕行"
            : "绕过蓝色学院墙，留意台阶",
      );
    } else if (p.id === "hall-stair-approach") {
      // The stair approach and first tread form one landmark.
      continue;
    } else if (turn) cues.push(`在${nameOf(p)}${turn}转`);
    else if (p.id === "hall-center") cues.push(`穿过${nameOf(p)}`);
    else if (p.id === "hall-east" || p.id === "hall-west") cues.push(`经过${nameOf(p)}`);
  }
  return cues;
}

function describe(parts) {
  // Combine consecutive landmarks, but keep instructions for junctions separate.
  return parts.join("，").replace(/(经过[^，]+)，经过/g, "$1、");
}

function walkingStep(segment, data, room, transfer, from, to) {
  const { points, floor } = segment;
  const last = to === points.length - 1;
  const end = last && !transfer ? to - 1 : to;
  const start = points[from],
    target = points[to];
  const endName = last
    ? transfer?.name || room.code + (room.entranceId && !room.marked ? " · 侧门" : "")
    : nameOf(target);
  const kind = !last ? "turn" : transfer ? "walk" : "destination";
  const markers = landmarksAlong(points, from, end, data.rooms);
  const { title, turn, direct } = departure(points, from, end, endName);
  const nextTurn = !last ? sideAt(points, to) + "转" : "";
  const cues = alongTheWay(points, from, end, markers, floor);
  const finish =
    kind === "destination"
      ? destinationCue(points, room)
      : kind === "turn"
        ? `走到${endName}`
        : `走到${endName}口`;
  const startName = nameOf(start);
  const lastMarker = markers.at(-1);
  const past = lastMarker?.index === end - 1;
  const shortFinish = past ? `过了${lastMarker.label}，${finish}` : finish;
  // Mention a door on the approach and the final landmark separately.
  // The tap confirms the junction itself, before making the turn.
  let copy = describe([...cues, finish]) + "。";
  if (past && markers.length === 2) {
    copy = describe(cues.slice(0, -1)) + "后继续直走。" + shortFinish + "。";
  }
  if (kind === "turn" && direct) {
    const leave =
      start.id === "hall-report" && points[from + 1].id === "reception-approach"
        ? "背对报告厅往前走"
        : `从${startName}出发`;
    copy = cues.length
      ? `${leave}，${describe(cues)}。`
      : `从${startName}沿箭头走到${endName}。`;
  } else if (kind === "walk" && !cues.length) {
    copy = `走到${endName}口，准备去${transfer.toFloor}楼。`;
  }
  const lead = start.roomId && turn ? title + "。" : "";
  const approach = cues.length ? describe(cues) + "。" : "";
  let summary = lead + copy;
  if (kind === "turn")
    summary = lead + describe([...cues, `在${endName}${nextTurn}`]) + "。";
  if (kind === "walk" && start.id === "main-entry" && !cues.length)
    summary = title + "。" + copy;
  if (kind === "destination" && !turn && !cues.length && points.length > 2 && !direct) {
    summary = title + "。" + copy;
  }
  return {
    floor,
    kind,
    from,
    to,
    title,
    copy,
    summary,
    markers,
    nextTurn,
    turn,
    // A compact overview can skip a straight stretch, never a change in direction.
    overview:
      kind === "walk"
        ? lead + (approach || (start.id === "main-entry" ? title + "。" : ""))
        : kind === "destination" && markers.length === 2 && cues.length === 2
          ? lead + shortFinish + "。"
          : summary,
    icon:
      start.id === "main-entry" && points[1].id === "hall-stair-approach"
        ? "turnLeft"
        : turn === "左"
          ? "turnLeft"
          : turn === "右"
            ? "turnRight"
            : "straight",
    startName,
    endName,
    action:
      kind === "turn"
        ? endName.endsWith("走廊口")
          ? "我到走廊口了"
          : `我到${endName}了`
        : kind === "walk"
          ? transfer.kind === "lift"
            ? "我到电梯口了"
            : "我到楼梯口了"
          : "我到门口了",
    position: kind === "destination" ? null : { floor, id: target.id },
  };
}

function transferStep(transfer) {
  const { kind, fromFloor, toFloor, stops } = transfer;
  const lift = kind === "lift";
  const car = carFromLink(transfer.id);
  const title = car
    ? `坐${transfer.name} 到${toFloor}楼`
    : `${lift ? "坐电梯到" : toFloor > fromFloor ? "上到" : "下到"}${toFloor}楼`;
  return {
    floor: fromFloor,
    kind: "transfer",
    connector: transfer.id,
    connectorName: transfer.name,
    icon: kind,
    nextFloor: toFloor,
    title,
    copy: `${lift ? "出电梯后" : "到楼梯平台后"}，确认楼层标志是 ${toFloor}F 再继续走。`,
    action: `我到${toFloor}楼了`,
    position: { floor: toFloor, id: stops.find((p) => p.floor === toFloor).nodeId },
    summary: car
      ? title + "。"
      : lift
        ? `坐${transfer.name}到${toFloor}楼。`
        : `从${transfer.name}${title}。`,
  };
}

export function directionsForSegment(segment, data, room, transfer) {
  const { points, floor } = segment;
  const last = points.length - 1;
  if (!transfer && points[0].roomId === room.id) {
    return [
      {
        floor,
        kind: "destination",
        icon: "pin",
        from: 0,
        to: 0,
        title: `你已在${room.code}门口`,
        copy: isToilet(room)
          ? `确认一下${room.name}的标志。`
          : `确认房间号是${room.code}。`,
        action: "我到门口了",
        startName: room.code,
        endName: room.code,
        summary: `起点和目的地都是${room.code}。`,
        markers: [],
      },
    ];
  }
  const stops = stopsFor(points, transfer ? last : last - 1, data.startPoints || []);
  const steps = last
    ? stops.map((from, i) =>
        walkingStep(segment, data, room, transfer, from, stops[i + 1] ?? last),
      )
    : [];
  if (transfer) steps.push(transferStep(transfer));
  return steps;
}

// Preview the first decision, the floor change and how to spot the door.
// The full ordered instructions stay available in RouteTimeline.
export function overviewDirections(steps, index = 0) {
  const first = steps[index];
  if (!first) return "";
  if (index) return first.title + "。" + first.copy;
  const parts = [];
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    if (step.kind === "transfer" && step.icon === "stairs" && step.connector) {
      // Show the final landing once. Detailed guidance still lists every floor.
      while (
        steps[i + 1]?.connector === step.connector &&
        steps[i + 1].floor === steps[i].nextFloor
      )
        i++;
      parts.push("从" + step.connectorName + steps[i].title + "。");
    } else parts.push(step.overview ?? step.summary);
  }
  return parts.join("");
}
