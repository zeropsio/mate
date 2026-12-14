/**
 * One draft (`ServerSettings.drafts`, product.md): an ask that goes on with the one open Draft of
 * its conversation goes on there, several open ask which by title, an ask aimed elsewhere or
 * meant separately gets its own; and a
 * reply on a ready Draft leaves Try and Accept to its head. The engine asks with the branches
 * outside a task and its chapter; these lines join the run's where read under One draft only.
 *
 * @module zerops/oneDraft
 */
export const continueLine = (branches: ReadonlyArray<string>): string =>
  branches.length === 1
    ? `This conversation has one open Draft, on branch ${branches[0]}. An ask that goes on with that work continues it: work and push there (acquire branch=${branches[0]} again if its lease is gone), and open-change answers the same Draft. An ask that names another Draft, says "separately", or asks for something unrelated gets a Draft of its own.`
    : `This conversation holds several open Drafts, on branches ${branches.join(", ")}. If the ask does not say which one it changes, ask the person which, naming each Draft by its title, before you change code. An ask that says "separately" or asks for something unrelated gets a Draft of its own.`;

/** How a reply on a ready Draft reads under One draft: its head offers Try and Accept. */
export const replyLine =
  "In One draft, a reply on a ready Draft has two parts: what you made and what you chose. The reply's head offers Try and Accept, so never say what to try, and never point to a card, a Preview or a screen of Mate.";

/** The where read's lines under One draft: zcp's where, the continuation, the reply's shape. */
export const oneDraftWhere = (
  where: string | null,
  continues: ReadonlyArray<string> | undefined,
): string =>
  [
    where,
    continues === undefined || continues.length === 0 ? null : continueLine(continues),
    replyLine,
  ]
    .filter((line) => line !== null)
    .join("\n");
