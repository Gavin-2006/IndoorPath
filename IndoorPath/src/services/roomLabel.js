export const matchesPlate = (room, term) =>
  !!room.plateCode && (term === room.plateCode || term === room.code[0] + room.plateCode);

// The published name stays intact for searches and room management.
export function roomLabel({ displayName, name }) {
  return (displayName || name || "")
    .replace(/^教务办公室（教务处使用）$/, "教务办公室")
    .replace(/（物业使用）$/, "（物业）")
    .replace(/(?:具体)?用途(?:还不确定|待核实)/, "用途待确认");
}
