import { expect, it } from "vite-plus/test";

import {
  type AgentCardKind,
  agentCard,
  askKeyOf,
  cardsDrawn,
  cardTitles,
  picturesOfCrewCard,
} from "./agentCards.ts";
import { firstLineWords, messagePreviewText } from "./messagePreview.ts";

const fence = (kind: string, json: string) => `\`\`\`${kind}\n${json}\n\`\`\``;
const whyOf = (kind: AgentCardKind, fields: object) =>
  cardsDrawn(fence(kind, JSON.stringify(fields)))[0]?.why;
const crewmate = { name: "Theo", role: "builder", part: "Builds the map." };
const planner = { name: "Ada", role: "lead", part: "Plans the map." };
const crew = { title: "Set up a crew", goal: "Add a map.", crew: [crewmate, planner] };

// witness: packages/shared/src/agentCards.ts | `its JSON does not parse: ${failureWords(error, "invalid")}` → "its JSON does not parse"
it("SH-CARDWHY: A card that does not read says what is wrong in words its agent can mend it by: where the JSON breaks, the fields it lacks, the value one takes; breaks: the agent draws the same broken card again", () => {
  expect(cardsDrawn(fence("crew-run", '{"title":"a","goal":"say "hi""}'))[0]?.why).toMatch(
    /does not parse: .*position \d+/u,
  );
  expect(cardsDrawn(fence("crew-run", "[]"))[0]?.why).toBe("it is not one JSON object");
  expect(whyOf("crew-run", { why: "x" })).toBe('it has no "title" and "goal"');
  expect(whyOf("crew-run", { title: "a", goal: "b", draft: "mine" })).toContain('"draft" must be');
  expect(whyOf("crew-ask", crew)).toBeNull();
  expect(whyOf("crew-ask", { ...crew, crew: [] })).toBe('"crew" must list its crewmates');
  expect(whyOf("crew-ask", { ...crew, crew: [crewmate, { ...crewmate, role: "tester" }] })).toBe(
    'crew[1]: "role" must be lead, builder or reviewer',
  );
  expect(whyOf("crew-ask", { ...crew, crew: [{ role: "lead" }] })).toBe(
    'crew[0]: it has no "name" and "part"',
  );
  const nightly = {
    title: "Nightly",
    name: "Nightly",
    brief: "Update.",
    every: "day",
    at: "03:00",
  };
  expect(whyOf("schedule-ask", nightly)).toBeNull();
  expect(whyOf("schedule-ask", { ...nightly, at: "3pm" })).toContain('"at" must be');
  expect(whyOf("schedule-ask", { ...nightly, name: "n".repeat(81) })).toContain("name 80");
  expect(whyOf("picture-ask", { title: "Hero" })).toBe('"do" must be generate, edit or design');
  expect(whyOf("picture-ask", { title: "Hero", do: "generate" })).toBe('it has no "prompt"');
});

// witness: packages/shared/src/agentCards.ts | kinds.includes("writer") ? [] → kinds.length > 0 ? []
it("SH-CREWSEATS: A crew card without a lead or without a builder does not read, and says which seat stands empty; breaks: the person is offered a crew that can never start", () => {
  const reviewer = { name: "Vera", role: "reviewer", part: "Reviews it." };
  const why = (...crewmates: ReadonlyArray<object>) =>
    whyOf("crew-ask", { ...crew, crew: crewmates });
  const rule = "a crew needs one lead and at least one builder";
  expect([
    why(crewmate, reviewer),
    why(planner, reviewer),
    why(reviewer),
    why(planner, crewmate),
  ]).toEqual([
    `"crew" has no lead: ${rule}`,
    `"crew" has no builder: ${rule}`,
    `"crew" has no lead and no builder: ${rule}`,
    null,
  ]);
});

// witness: packages/shared/src/agentCards.ts | lines.splice(from, to - from, agentCard(kind, source)?.title ?? ""); → lines.splice(from, to - from, source);
it("SH-CARDTITLE: An answer quoted in a row says each card by its title and one that did not draw by nothing, other code left as it is; breaks: a conversation's row, a notification or a search shows the person raw JSON", () => {
  const drawn = fence("crew-ask", JSON.stringify(crew, null, 2));
  const broken = fence("crew-ask", '{"title":"Set "up""}');
  expect(messagePreviewText(`Here it is.\n\n${drawn}\n\nSay when.`)).toBe(
    "Here it is. Set up a crew Say when.",
  );
  expect(messagePreviewText(`Here it is.\n\n${broken}`)).toBe("Here it is.");
  expect(firstLineWords(drawn)).toBe("Set up a crew");
  expect(messagePreviewText(broken)).toBeNull();
  const shown = `\`\`\`\`md\n${drawn}\n\`\`\`\``;
  expect(cardTitles(shown)).toBe(shown);
  expect(cardTitles(fence("json", "{}"))).toBe(fence("json", "{}"));
  // One never closed runs to the answer's end, as markdown draws it.
  expect(cardsDrawn(`~~~crew-run\n{"title":"a","goal":"b"}`)).toEqual([
    { kind: "crew-run", why: null },
  ]);
  expect(agentCard("crew-ask", JSON.stringify(crew))?.crew[0]?.kind).toBe("writer");
});

// witness: packages/shared/src/agentCards.ts | ask === key || ask.startsWith(`${key}.`), → ask !== key,
it("SH-CARDPICTURES: The pictures a pressed crew card names are read off that card by its key, with or without its place, never off another card of the answer; one that lists something else than pictures says so; breaks: a crew starts with another card's pictures, or with none though its card names them", () => {
  const first = JSON.stringify({ title: "a", goal: "b", pictures: ["shot-3", "/tmp/a.png"] });
  const second = JSON.stringify({ title: "c", goal: "d", pictures: ["shot-4"] });
  const answer = `${fence("crew-run", first)}\n\n${fence("crew-run", second)}`;
  const key = askKeyOf(second);
  expect([
    picturesOfCrewCard(answer, key),
    picturesOfCrewCard(answer, `${key}.mate-1/r/2/i/7`),
    picturesOfCrewCard(answer, askKeyOf(first)),
    picturesOfCrewCard(answer, "other"),
  ]).toEqual([["shot-4"], ["shot-4"], ["shot-3", "/tmp/a.png"], []]);
  expect(whyOf("crew-ask", { ...crew, pictures: "shot-3" })).toContain('"pictures" must list');
  expect(whyOf("crew-ask", { ...crew, pictures: Array(9).fill("shot-3") })).toContain("at most 8");
});
