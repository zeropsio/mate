import {
  navigationStandingLiteral,
  readyDraftReader,
  standingLiterals as L,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { expect, it } from "vite-plus/test";
import {
  indexChangeNumbers,
  resolveChangeNumbers,
  turnChangeTarget,
} from "./BareChangeNumber.logic.ts";

const app = "app";
const target = (number: number) => ({ kind: "change", groupId: app, number });

// witness: apps/web/src/components/zerops/BareChangeNumber.logic.ts | if (target === undefined) continue; → if (target === undefined && !changes.has(number)) continue;
it("MN118: A Mate's bare change number links to the one change carrying it in its application, while unknown numbers stay text; breaks: a person opens the wrong review or a number that names no held change.", () => {
  const recipe = { ...navigationStandingLiteral(7, "Recipe", L.mergeableReader), repo: "group" };
  const recent = navigationStandingLiteral(9, "Colours", L.ready);
  const layout = navigationStandingLiteral(12, "Layout", L.mergeableReader);
  const changes = indexChangeNumbers([
    recipe,
    recipe,
    recent,
    layout,
    navigationStandingLiteral(13, "Unknown", L.unknownChange),
  ]);
  expect(resolveChangeNumbers("Návrh #7, #999, #12 a #9, #13.", app, changes)).toEqual([
    { text: "Návrh " },
    { text: "#7", target: target(7) },
    { text: ", #999, " },
    { text: "#12", target: target(12) },
    { text: " a " },
    { text: "#9", target: target(9) },
    { text: ", #13." },
  ]);
  expect(resolveChangeNumbers("repo#7 #70 #7suffix #07", app, changes)).toEqual([
    { text: "repo#7 #70 #7suffix #07" },
  ]);
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | return verb === "draft" ? row.draft : verb === undefined || row.presses.includes(verb); → return verb === "draft" ? change.standing !== undefined : verb === undefined || row.presses.includes(verb);
it("MN184: Chat can open a Draft HQ answers to this reader, while a named write requires its offer; breaks: Open Draft links to a change HQ only answered as accepted.", () => {
  const draft = navigationStandingLiteral(7, "Colours", L.newerWorkAuthor);
  const quietDraft = navigationStandingLiteral(7, "Colours", readyDraftReader);
  const accepted = navigationStandingLiteral(7, "Colours", L.newerWorkReader);
  const mergeable = navigationStandingLiteral(8, "Layout", L.mergeableOtherMerger);
  const turn = { number: 7 };
  const author = indexChangeNumbers([draft]);
  const colleague = indexChangeNumbers([quietDraft, mergeable]);
  expect(turnChangeTarget(app, author, turn, "draft")).toEqual(target(7));
  expect(turnChangeTarget(app, author, turn, "accept")).toEqual(target(7));
  expect(turnChangeTarget(app, author, turn, "merge")).toBeUndefined();
  expect(turnChangeTarget(app, colleague, turn, "draft")).toEqual(target(7));
  expect(resolveChangeNumbers("See #7.", app, colleague)).toEqual([
    { text: "See " },
    { text: "#7", target: target(7) },
    { text: "." },
  ]);
  expect(turnChangeTarget(app, indexChangeNumbers([accepted]), turn, "draft")).toBeUndefined();
  expect(turnChangeTarget(app, colleague, turn, "accept")).toBeUndefined();
  expect(turnChangeTarget(app, colleague, { ...turn, number: 8 }, "merge")).toEqual(target(8));
});

// witness: apps/web/src/components/zerops/BareChangeNumber.logic.ts | change.appId !== groupId → change.appId === groupId
it("MN-OTHER-PROJECT: A bold action stays text when the turn names another application; breaks: after a Mate moves, Accept opens the new project's change with the same number.", () => {
  const changes = indexChangeNumbers([navigationStandingLiteral(7, "Colours", L.newerWorkAuthor)]);
  const turn = { number: 7, appId: "other" };
  expect(turnChangeTarget(app, changes, turn, "accept")).toBeUndefined();
  expect(turnChangeTarget(app, changes, { ...turn, appId: app }, "accept")).toEqual(target(7));
  expect(turnChangeTarget(app, changes, { number: 7 }, "accept")).toEqual(target(7));
});
