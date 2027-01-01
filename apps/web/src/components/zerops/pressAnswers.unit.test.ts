import {
  pressNote,
  projectPressRefused,
  pressWhy,
  projectPress,
  PROJECT_REFUSED,
  type ProjectPress,
} from "@t3tools/client-runtime/data";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { creationOf, newProjectComing, type CreationAsk } from "~/zerops/newProjectBirth";
import { CodeStandingActions } from "./CodeStandingActions";
import { KeptCodeQuestion } from "./KeptCodeQuestion";
import { StageMissing } from "./place/StageMissing";
import { RemovalRow } from "./place/RemovalRow";
import { ProductionRowView } from "./ProductionRow";
import { ProductionPageRowView } from "./project/ProductionPageRow";

const WHY = "The project is being renamed.";
const offered: ProjectPress = { kind: "offered" };
const held: ProjectPress = { kind: "held", why: WHY };
const absent: ProjectPress = { kind: "absent", why: "Only an Owner or Admin can." };
/** What stands in a drawing: its button, grey or not, and its reason. */
const drawn = (markup: string) => ({
  press: /<button[^>]*\sdisabled(=|\s|>)/.test(markup)
    ? "grey"
    : markup.includes("<button")
      ? "offered"
      : "none",
  why: markup.includes(WHY),
});

// witness: apps/web/src/components/zerops/place/StageMissing.tsx | press.kind === "absent" ? null → press.kind !== "offered" ? null
it("MN-PRESS-STAGE-MISSING: The missing Stage draws Add a Stage as the one press answer says; breaks: the press vanishes while the project is renamed, or stands for a reader who can never use it", () => {
  const seat = (press: ProjectPress) =>
    drawn(renderToStaticMarkup(createElement(StageMissing, { press, onAdd: () => {} })));
  expect(seat(offered)).toEqual({ press: "offered", why: false });
  expect(seat(held)).toEqual({ press: "grey", why: true });
  expect(seat(absent)).toEqual({ press: "none", why: false });
  expect(seat({ kind: "offered", refused: WHY })).toEqual({ press: "offered", why: true });
});

// witness: apps/web/src/components/zerops/place/RemovalRow.tsx | if (press.kind === "absent" && stands === undefined && below === undefined) → if (press.kind !== "offered" && stands === undefined && below === undefined)
it("MN-PRESS-REMOVAL: A Stage's and Production's Remove stands grey with its reason while something passing holds it, is gone where it is never the reader's, and gives its place to the removal once that runs; breaks: Remove vanishes with a dropped stream, or stands pressable on a place being removed", () => {
  const row = (press: ProjectPress, stands?: string) =>
    renderToStaticMarkup(
      createElement(RemovalRow, {
        title: "Remove Stage",
        line: "Its project goes too.",
        onAsk: () => {},
        press,
        stands,
      }),
    );
  expect(drawn(row(offered))).toEqual({ press: "offered", why: false });
  expect(drawn(row(held))).toEqual({ press: "grey", why: true });
  expect(row(absent)).toBe("");
  const going = row(held, "Removing the Stage");
  expect(drawn(going)).toEqual({ press: "none", why: false });
  expect(going).toContain("Removing the Stage");
});

// witness: apps/web/src/components/zerops/ProductionRow.tsx | press(WORDS.putLiveOpen, onOpen, held !== undefined) → press(WORDS.putLiveOpen, onOpen)
it("MN-PRESS-PUT-LIVE: Put live and Put live again stay in Production's row, grey with their reason, while something passing holds them; breaks: a person sees an empty row and cannot tell Put live is coming back", () => {
  for (const slot of [{ kind: "offer" } as const, { kind: "again", may: true } as const])
    for (const view of [ProductionRowView, ProductionPageRowView]) {
      const row = (why?: object) =>
        drawn(
          renderToStaticMarkup(
            createElement(view, {
              slot: { ...slot, ...why },
              onContinue: undefined,
              onOpen: () => {},
              onReview: () => {},
            }),
          ),
        );
      expect(row({ held: WHY }), `${slot.kind} ${view.name}`).toEqual({ press: "grey", why: true });
      expect(row(), `${slot.kind} ${view.name}`).toEqual({ press: "offered", why: false });
      expect(row({ refused: WHY }), `${slot.kind} ${view.name}`).toEqual({
        press: "offered",
        why: true,
      });
    }
});

// witness: apps/web/src/components/zerops/KeptCodeQuestion.tsx | const busy = view.pending || held !== undefined; → const busy = view.pending;
it("MN-PRESS-KEPT-CODE: While the project's deletion is not confirmed, Keep code and Delete code stand grey with that reason in the question's own card, and a refused deletion gives them back with why; breaks: a person answers what happens to code whose deletion may be under way", () => {
  const card = (deletion: ProjectPress) =>
    renderToStaticMarkup(
      createElement(KeptCodeQuestion, {
        view: {
          question: {
            appId: "docs",
            appName: "Docs",
            projectId: "docs-dev",
            projectName: null,
            environments: [],
            askedAt: "2026-11-28T12:00:00Z",
          },
          pending: false,
          requestId: "one",
        } as never,
        answer: () => Promise.resolve(),
        deletion,
        children: ({ presses, lines }) => createElement("div", null, lines, presses),
      }),
    );
  expect(drawn(card(offered))).toEqual({ press: "offered", why: false });
  expect(card(held).match(/<button[^>]*\sdisabled=/g)).toHaveLength(2);
  expect(card(held)).toContain(WHY);
  expect(drawn(card({ kind: "offered", note: WHY }))).toEqual({ press: "offered", why: true });
  expect(drawn(card({ kind: "offered", refused: WHY }))).toEqual({ press: "offered", why: true });
  expect(card(offered)).toContain("Docs has no Mate, Stage or Production left. Keep its code?");
});

// witness: apps/web/src/components/zerops/CodeStandingActions.tsx | <Text variant="meta">{deleteSaid}</Text> → null
it("MN-PRESS-CODE-ROW: A kept project's Delete stands grey with its reason in its row, once where the same reason holds Add a Mate too; breaks: Delete is grey and nobody says why", () => {
  const row = (deletion: ProjectPress, addMateWhy?: string) =>
    renderToStaticMarkup(
      createElement(CodeStandingActions, {
        name: "Docs",
        view: {
          standing: { kind: "kept", holds: "code" },
          offers: {
            addMate: addMateWhy === undefined ? "none" : "off",
            delete: deletion.kind === "offered" ? "offered" : "waits",
            answer: false,
            review: false,
          },
          addMateWhy,
          deletion,
        },
      }),
    );
  expect(drawn(row(held))).toEqual({ press: "grey", why: true });
  expect(row(held, WHY).split(WHY)).toHaveLength(2);
  expect(drawn(row({ kind: "offered", note: WHY }))).toEqual({ press: "offered", why: true });
  expect(drawn(row({ kind: "offered", refused: WHY }))).toEqual({ press: "offered", why: true });
});

// witness: packages/client-runtime/src/zerops/hq/projectPress.ts | answer.kind === "offered" ? answer.refused : undefined; → answer.kind === "offered" ? (answer.refused ?? answer.note) : undefined;
it("MN-PRESS-ADVICE: What Delete also does is told beside it and is no failure, a late refusal is one; breaks: a deletion that may go ahead is drawn as failed", () => {
  const advice = { may: [{ act: "app_deletion", line: WHY }] };
  const late = { may: [{ act: "app_deletion", not: PROJECT_REFUSED, line: WHY }] };
  const read = (subject: object) => {
    const answer = projectPress(subject as never, "app_deletion");
    return {
      why: pressWhy(answer),
      failed: projectPressRefused(answer),
      advice: pressNote(answer),
    };
  };
  expect(read(advice)).toEqual({ why: undefined, failed: undefined, advice: WHY });
  expect(read(late)).toEqual({ why: undefined, failed: WHY, advice: undefined });
});

// witness: apps/web/src/zerops/newProjectBirth.ts | step.state === "stopped" && !step.uncertain → step.state === "stopped"
it("MN-PRESS-CREATE: A Create whose answer was lost says in the new project's own place that it is not confirmed, and only HQ's refusal ends it, with Try again; breaks: a project that may be made is told as failed, or a refused one waits for ever", () => {
  const ask = { ask: { birthId: "one", name: "Shop" }, presses: 1, refusedHere: null };
  const coming = (app: object) =>
    newProjectComing(
      creationOf(
        ask as unknown as CreationAsk,
        { steps: { app, birth: { state: "waiting" } }, appId: null, birthId: null } as never,
      ),
    );
  expect(coming({ state: "stopped", reason: "No answer.", uncertain: true })).toEqual({
    kind: "coming",
    line: "Not confirmed yet. Checking again.",
  });
  expect(coming({ state: "running" })).not.toMatchObject({
    line: "Not confirmed yet. Checking again.",
  });
  expect(
    coming({ state: "stopped", reason: "It is busy", uncertain: false, code: "operation_running" }),
  ).toMatchObject({ kind: "failed", verb: "try-again" });
});
