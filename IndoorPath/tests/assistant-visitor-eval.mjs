import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { extraVisitorCases, visitorCases } from "./fixtures/assistant-visitor-cases.mjs";

const flags = process.argv.slice(2);
const snapshot = flags.find((arg) => arg !== "--extra");
const entry = snapshot
  ? pathToFileURL(resolve(snapshot))
  : new URL("./fixtures/legacy/assistantKnowledge.js", import.meta.url);
const { answerFromGuide, fallbackGuideAnswer, lookupDestinationCatalog } = await import(
  entry
);
const scenarios = flags.includes("--extra") ? extraVisitorCases : visitorCases;

function runConversation(question, previous) {
  let candidates = [];
  let rooms = [];
  let answer;
  const earlier = Array.isArray(previous) ? previous : previous ? [previous] : [];
  for (const message of [...earlier, question]) {
    const lookup = lookupDestinationCatalog(message, candidates, rooms);
    answer = answerFromGuide(lookup) || fallbackGuideAnswer(lookup);
    rooms = answer.rooms;
    if (lookup.kind !== "refine") candidates = rooms;
  }
  return answer;
}

const results = scenarios.map(({ question, previous, group, goal, needs, roomKeys }) => {
  const { reply, rooms, source } = runConversation(question, previous);
  const cards = rooms.map(({ floor, id, code, name, zoneName }) => ({
    key: `${floor}:${id}`,
    label: `${floor}F ${code} · ${zoneName} · ${name}`,
  }));
  const shown = [reply, ...cards.map((card) => card.label)].join(" ");
  const termsMatch = needs.every((term) => term.test(shown));
  const roomsMatch =
    !roomKeys ||
    JSON.stringify(cards.map((card) => card.key).sort()) ===
      JSON.stringify([...roomKeys].sort());
  return {
    group,
    question,
    previous,
    goal,
    reply,
    cards,
    source,
    pass: termsMatch && roomsMatch,
  };
});

console.log(JSON.stringify(results, null, 2));
