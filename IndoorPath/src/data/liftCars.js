// In the Shuangli survey +z goes down the plan. A and B can share a lobby node.
export const liftCars = ["lift-a", "lift-b"];
export const carAt = (side) => (side < 0 ? "lift-a" : "lift-b");
export const carLetter = (id) => (id === "lift-a" ? "A" : id === "lift-b" ? "B" : "");
export const carName = (id) => "中央电梯 " + carLetter(id);
export const carFromLink = (key) => liftCars.find((id) => "central-" + id === key);

export function separateLifts(links) {
  if (!links.some((c) => c.id === "central-lifts" && c.kind === "lift")) return links;
  return links.flatMap((c) =>
    c.id === "central-lifts" && c.kind === "lift"
      ? liftCars.map((id) => ({ ...c, id: "central-" + id, name: carName(id) }))
      : [c],
  );
}

export function closedCars(links, closed = {}, floor) {
  return liftCars.filter((id) => {
    const key = "central-" + id;
    const link = links?.find((c) => c.id === key || c.id === "central-lifts");
    return !!(
      closed["connector:" + key] ||
      closed["connector:central-lifts"] ||
      link?.locked ||
      (links && (!link || (floor && !link.stops.some((s) => s.floor === floor))))
    );
  });
}

export function markLifts(data, closed) {
  return {
    ...data,
    facilities: data.facilities.map((f) =>
      f.kind === "lift" && carLetter(f.id)
        ? {
            ...f,
            liftClosed: closed.includes(f.id),
            label: carLetter(f.id) + " 梯" + (closed.includes(f.id) ? " · 封闭" : ""),
          }
        : f,
    ),
  };
}
