/**
 * One draft (`ServerSettings.drafts`, product.md): an ask of a conversation that holds a Draft's
 * branch goes on there, so the person's follow-ups land on the Draft they already have, and a
 * reply on a ready Draft leaves Try and Accept to its head. The engine asks with the branches
 * outside a task and its chapter; these lines join the run's where read under One draft only.
 *
 * @module zerops/oneDraft
 */
export const continueLine = (branches: ReadonlyArray<string>): string =>
  `This ask continues the open Draft on branch ${branches.join(", ")}: work and push there (acquire branch=${branches[0]} again if its lease is gone) and open no new Draft; open-change answers the same Draft.`;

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
