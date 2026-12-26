import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse, compileScript } from "@vue/compiler-sfc";
import * as Vue from "vue";
import { getFloor } from "../src/data/building.js";
import { roomLabel } from "../src/services/roomLabel.js";

test("actual room-details template closes, navigates and chooses the correct room as origin", () => {
  const { descriptor } = parse(
    readFileSync(new URL("../src/components/RoomDetails.vue", import.meta.url), "utf8"),
  );
  const compiled = compileScript(descriptor, {
    id: "room-details-test",
    inlineTemplate: true,
  })
    .content.replace(/import \{ roomLabel \} from [^;]+;/, "")
    .replace(/import (?:AppIcon|FavoriteRoomButton) from ["']\.\/[^"']+["'];?/g, "")
    .replace(
      /import\s*\{([^}]+)\}\s*from\s*["']vue["']/g,
      (_, names) => `const {${names.replace(/\bas\b/g, ":")}} = Vue;`,
    )
    .replace("export default", "return");
  const icon = () => Vue.h("view");
  const favorite = ({ room }) =>
    Vue.h("button", { onClick: () => events.push(["favorite", room.floor, room.id]) });
  const component = new Function(
    "Vue",
    "AppIcon",
    "FavoriteRoomButton",
    "roomLabel",
    compiled,
  )(Vue, icon, favorite, roomLabel);
  const node = (type, text = "") => ({ type, text, props: {}, children: [] });
  const renderer = Vue.createRenderer({
    createElement: (tag) => node(tag),
    createText: (text) => node("#text", text),
    createComment: () => node("#comment"),
    patchProp: (el, key, _old, value) => {
      el.props[key] = value;
    },
    insert(el, parent) {
      el.parent = parent;
      parent.children.push(el);
    },
    remove(el) {
      if (el.parent) el.parent.children = el.parent.children.filter((n) => n !== el);
    },
    setElementText: (el, text) => {
      el.text = text;
    },
    setText: (el, text) => {
      el.text = text;
    },
    parentNode: (el) => el.parent,
    nextSibling: () => null,
    setScopeId() {},
  });
  const room = getFloor(2).rooms.find((r) => r.id === "6214");
  const events = [];
  const root = node("root");
  const app = renderer.createApp(component, {
    room,
    onClose: () => events.push(["close"]),
    onNavigate: (r) => events.push(["navigate", r.id]),
    onStart: (r) => events.push(["start", r.id]),
  });
  app.mount(root);
  const labels = (el) => [el.text, ...el.children.flatMap(labels)];
  assert.ok(labels(root).includes("面积"));
  assert.ok(labels(root).includes(Number(room.area.toFixed(2)) + " m²"));
  const buttons = [];
  function walk(el) {
    if (el.type === "button") buttons.push(el);
    el.children.forEach(walk);
  }
  walk(root);
  assert.equal(buttons.length, 4);
  buttons.forEach((button) => button.props.onClick({ stopPropagation() {} }));
  assert.deepEqual(events, [
    ["favorite", 2, "6214"],
    ["close"],
    ["start", "6214"],
    ["navigate", "6214"],
  ]);
  app.unmount();
  buttons.length = 0;
  const infoRoot = node("root");
  const infoApp = renderer.createApp(component, {
    room,
    informationOnly: true,
    dismissible: true,
    onClose: () => events.push(["close"]),
  });
  infoApp.mount(infoRoot);
  walk(infoRoot);
  assert.equal(buttons.length, 1, "Expanded timed preview offers only dismissal");
  buttons[0].props.onClick({ stopPropagation() {} });
  assert.deepEqual(events.at(-1), ["close"]);
  infoApp.unmount();
});
