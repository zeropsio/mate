import {
  navigationStandingLiteral,
  standingLiterals as L,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { expect, it } from "vite-plus/test";
import {
  indexChangeNumbers,
  resolveChangeNumbers,
  turnChangeTarget,
} from "./BareChangeNumber.logic.ts";

const app = "app";
const target = (repository: string, number: number) => ({
  kind: "change",
  groupId: app,
  repository,
  number,
});

// witness: apps/web/src/components/zerops/BareChangeNumber.logic.ts | matches.size !== 1 → matches.size === 0
it("MN118: A Mate's bare change number links to the one change carrying it in its application, while unknown or repository-ambiguous numbers stay text; breaks: a person opens the wrong review or a number that names no held change.", () => {
  const recipe = { ...navigationStandingLiteral(7, "Recipe", L.mergeableReader), repo: "group" };
  const recent = navigationStandingLiteral(9, "Colours", L.ready);
  const ambiguous = navigationStandingLiteral(12, "Layout", L.mergeableReader);
  const changes = indexChangeNumbers([
    recipe,
    recipe,
    recent,
    ambiguous,
    { ...ambiguous, repo: "group" },
    navigationStandingLiteral(13, "Unknown", L.unknownChange),
  ]);
  expect(resolveChangeNumbers("Návrh #7, #999, #12 a #9, #13.", app, changes)).toEqual([
    { text: "Návrh " },
    { text: "#7", target: target("group", 7) },
    { text: ", #999, #12 a " },
    { text: "#9", target: target("web", 9) },
    { text: ", #13." },
  ]);
  expect(resolveChangeNumbers("repo#7 #70 #7suffix #07", app, changes)).toEqual([
    { text: "repo#7 #70 #7suffix #07" },
  ]);
});

// witness: apps/web/src/zerops/flowVerbs.ts | verb === "draft" && change.standing?.draft == null → verb === "draft" && change.standing === undefined
it("MN+6: A named chat verb opens the review of that exact change only when its HQ row offers the action; breaks: a colleague can open another person's Draft from a turn's old words.", () => {
  const draft = navigationStandingLiteral(7, "Colours", L.newerWorkAuthor);
  const accepted = navigationStandingLiteral(7, "Colours", L.newerWorkReader);
  const mergeable = navigationStandingLiteral(8, "Layout", L.mergeableOtherMerger);
  const turn = { repository: "web", number: 7 };
  const author = indexChangeNumbers([draft]);
  const colleague = indexChangeNumbers([accepted, mergeable]);
  expect(turnChangeTarget(app, author, turn, "draft")).toEqual(target("web", 7));
  expect(turnChangeTarget(app, author, turn, "accept")).toEqual(target("web", 7));
  expect(turnChangeTarget(app, author, turn, "merge")).toBeUndefined();
  expect(turnChangeTarget(app, colleague, turn, "draft")).toBeUndefined();
  expect(turnChangeTarget(app, colleague, turn, "accept")).toBeUndefined();
  expect(turnChangeTarget(app, colleague, { ...turn, number: 8 }, "merge")).toEqual(
    target("web", 8),
  );
  expect(turnChangeTarget(app, author, { ...turn, repository: "api" }, "draft")).toBeUndefined();
});
