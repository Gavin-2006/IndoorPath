const facility = (room) => room.id.startsWith("wc-");
function compareRooms(a, b) {
  return (
    a.floor - b.floor ||
    a.zone.localeCompare(b.zone) ||
    Number(facility(a)) - Number(facility(b)) ||
    a.code.localeCompare(b.code)
  );
}

export function inventorySections(rooms) {
  const groups = new Map();
  for (const room of rooms) {
    const key = room.floor + ":" + room.zone;
    if (!groups.has(key))
      groups.set(key, {
        key,
        floor: room.floor,
        zone: room.zone,
        zoneName: room.zoneName,
        rows: [],
      });
    groups.get(key).rows.push(room);
  }
  const sections = [...groups.values()].sort(
    (a, b) => a.floor - b.floor || a.zone.localeCompare(b.zone),
  );
  for (const section of sections) {
    const { rows } = section;
    rows.sort(compareRooms);
    section.hasArea = rows.some((room) => room.area);
    const facilities = rows.filter(facility).length;
    const count = rows.length - facilities;
    section.hasRoomNumbers = count > 0;
    section.summary = [count && count + " 间房", facilities && facilities + " 处卫生间"]
      .filter(Boolean)
      .join(" · ");
  }
  return sections;
}
