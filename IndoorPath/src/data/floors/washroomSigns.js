// IDs repeat on each floor. Record a time only for the entrance whose
// pictogram or text can be read. A neighbouring sign cannot verify a pair.
const observations = {
  1: {
    file: "IMG_2174",
    west: { men: "02:17.48", women: "02:17.68" },
    east: { men: "00:54.29", women: "00:54.08" },
  },
  2: {
    file: "IMG_2174",
    west: { men: "02:38.48", women: "02:38.93" },
    east: { men: "05:30.80" },
  },
  3: {
    file: "IMG_2175",
    west: { men: "03:04.94", women: "03:04.94" },
    east: { men: "01:35.65", women: "01:37.25" },
  },
  4: {
    file: "IMG_2178",
    west: { men: "03:31.10", women: "03:31.10" },
    east: { men: "01:44.58", women: "01:45.34" },
  },
  5: {
    file: "IMG_2179",
    west: { men: "03:05.08", women: "03:05.08" },
    east: { men: "01:37.50", women: "01:38.35" },
  },
  6: { file: "IMG_2181", east: { men: "02:00.02", women: "02:00.19" } },
  7: { file: "IMG_2182", east: { men: "01:34.80", women: "01:34.90" } },
  8: { file: "IMG_2183", east: { men: "01:34.92" } },
};

export function verifyWashroomSigns(rooms) {
  for (const room of rooms) {
    const match = /^wc-(east-)?(men|women)$/.exec(room.id);
    if (!match) continue;
    const observation = observations[room.floor];
    const time = observation?.[room.zone]?.[match[2]];
    if (!time || room.zone !== (match[1] ? "east" : "west")) continue;
    room.verified = true;
    const sign = match[2] === "men" ? "男" : "女";
    room.source = `现场入口及${sign}厕标识 · ${observation.file} ${time}（位置按原图，尺寸未实测）`;
  }
}
