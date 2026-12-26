// Run from IndoorPath-bac. Print a surveyed eight-floor snapshot for review.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const frontend = resolve(process.argv[2] || "../IndoorPath");
const load = (name) => import(pathToFileURL(resolve(frontend, "src/data", name + ".js")));
const { floors, totalFloors } = await load("building");
const { floorConnections } = await load("floorConnections");
const { isNavigationDisabled } = await load("navigationRestrictions");
const { placeChanges } = await load("placeChanges");
assert.equal(placeChanges.length, 0, "New changes require a new migration");
const snapshot = "shuangli-8f-v7";
const version = [snapshot];
const batches = new Map();
function literal(value) {
  if (value == null) return "NULL";
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (typeof value === "number") {
    assert.ok(Number.isFinite(value));
    return String(value);
  }
  const text = typeof value === "string" ? value : JSON.stringify(value);
  assert.doesNotMatch(text, /[\\\0]|\$\{/u);
  return "'" + text.replaceAll("'", "''") + "'";
}
function add(table, columns, values) {
  const header = "INSERT INTO " + table + " (" + columns + ") VALUES";
  assert.equal(columns.split(",").length, values.length);
  if (!batches.has(header)) batches.set(header, []);
  batches.get(header).push("(" + values.map(literal).join(", ") + ")");
}
const source = "双理楼门牌和卫生间入口复核 · IMG_1755、1756 抽帧及 IMG_2174 至 IMG_2183";
add("catalog_revision","snapshot_id, building_id, revision, source_ref, display_name",[snapshot,"shuangli",7,source,"双理楼"]);
for (let i=1; i<=totalFloors; i++) {
  const f = floors.find(f => f.building.floor === i);
  const {id, name, floor, floorLabel, zones, ...layout} = f?.building || {};
  const key = [snapshot,i];
  assert.ok(!f || (name==="双理楼" && !layout.isDemo && f.accessPoints.length===0));
  add("floor_plan","snapshot_id, floor_no, model_id, floor_label, navigable, default_start_id, default_room_id, layout_json",
      [...key,id,floorLabel || i+"F",Boolean(f),f?.defaultStartId,f?.defaultRoomId,f ? layout : null]);
  if (!f) continue;
  for (const {id,name,...label} of zones) add("floor_zone","snapshot_id, floor_no, zone_id, zone_name, label_json",[...key,id,name,label]);
  add("floor_zone","snapshot_id, floor_no, zone_id, zone_name, label_json",[...key,"link","中央区",null]);
  const starts = f.startPoints.map(n=>n.id);
  assert.ok(starts.includes(f.defaultStartId) && f.rooms.some(r=>r.id===f.defaultRoomId));
  f.nodes.forEach((n,index)=>{
    const start = starts.indexOf(n.id);
    add("route_node","snapshot_id, floor_no, node_id, zone_id, node_name, kind, pos_x, pos_z, sort_no, start_order, navigation_disabled",
        [...key,n.id,n.zone,n.name,n.kind,n.x,n.z,index,start<0 ? null : start,isNavigationDisabled(n)]);
  });
  f.edges.forEach(([a,b,w],index)=>add("route_edge","snapshot_id, floor_no, edge_no, from_id, to_id, weight_override",[...key,index,a,b,w]));
  f.rooms.forEach((r,index)=>{
    const {id,code,originalCode,name,zone,zoneName,floor,doorX,doorZ,anchor,area,tags,verified,purposeUncertain,source,...shape}=r;
    assert.equal(floor,i);
    assert.equal(zones.find(z=>z.id===zone)?.name,zoneName);
    add("room","snapshot_id, floor_no, room_id, zone_id, room_code, original_code, room_name, numbered, anchor_id, door_x, door_z, area_sqm, verified, purpose_uncertain, room_purpose, source_ref, tags_json, shape_json, sort_no",
        [...key,id,zone,code,originalCode,name,f.numberedRooms.some(n=>n.id===id),anchor,doorX,doorZ,area,verified,!!purposeUncertain,purposeUncertain ? null : name,source,tags,shape,index]);
  });
  f.facilities.forEach(({id,zone,name,kind,navigationDisabled,...shape},index)=>add("facility",
    "snapshot_id, floor_no, facility_id, zone_id, facility_name, kind, navigation_disabled, shape_json, sort_no",
    [...key,id,zone,name,kind,!!navigationDisabled,shape,index]));
}
floorConnections.forEach((c,index)=>{
  add("floor_connector","snapshot_id, connector_id, connector_name, kind, route_weight, is_locked, disabled_reason, sort_no",
      [...version,c.id,c.name,c.kind,c.weight,!!c.locked,c.disabledReason,index]);
  c.stops.forEach(({floor,nodeId},order)=>{
    const node = floors.find(f=>f.building.floor===floor)?.nodes.find(n=>n.id===nodeId);
    assert.ok(node && (c.locked || !isNavigationDisabled(node)));
    add("connector_stop","snapshot_id, connector_id, floor_no, node_id, stop_order",[snapshot,c.id,floor,nodeId,order]);
  });
});
add("map_release","snapshot_id, previous_id",[snapshot,"shuangli-8f-v6"]);
add("change_audit","request_id, actor_id, action_code, resource_key, revision, evidence_ref",
    ["ef1852f5-ea90-4821-a73c-af9b302a8766","system:flyway-v23","PUBLISH","shuangli",7,source]);
for(const [header,rows] of batches) console.log(header+"\n"+rows.join(",\n")+";\n");
console.log("UPDATE active_catalog SET snapshot_id='"+snapshot+"' WHERE building_id='shuangli' AND snapshot_id='shuangli-8f-v6';");
