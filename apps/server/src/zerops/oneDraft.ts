/**
 * One draft (`ServerSettings.drafts`, product.md): an ask of a conversation that holds a Draft's
 * branch goes on there, so the person's follow-ups land on the Draft they already have. The engine
 * asks with the branches outside a task and its chapter; this line joins the run's where read.
 *
 * @module zerops/oneDraft
 */
export const continueLine = (branches: ReadonlyArray<string>): string =>
  `This ask continues the open Draft on branch ${branches.join(", ")}: work and push there (acquire branch=${branches[0]} again if its lease is gone) and open no new Draft; open-change answers the same Draft.`;
