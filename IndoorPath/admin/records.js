export function operatorName(actor) {
  if (!actor) return "未记录";
  if (actor.startsWith("system:flyway")) return "系统导入";
  return actor.replace(/^admin:/, "");
}

export function releaseNote(record) {
  if (
    record.actor === "system:flyway-v3" &&
    record.evidenceRef === "IndoorPath/src/data (initial 1F-2F)"
  )
    return "首次导入一楼和二楼地图";
  return record.evidenceRef || "未填写";
}

export function localTime(value) {
  if (!value) return "未记录";
  // Older releases sent UTC without a time zone. New releases carry their own offset.
  const date = new Date(/(Z|[+-]\d\d:\d\d)$/.test(value) ? value : value + "Z");
  if (!Number.isFinite(date.getTime())) return "时间不详";
  return date.toLocaleString("zh-CN", { hour12: false });
}
