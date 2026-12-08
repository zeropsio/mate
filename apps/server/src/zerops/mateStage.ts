/**
 * Where this Mate stands with its owner, as its own server knows it: the stages after zcp
 * installed it (`zcp mate status` says the ones before). Its container answers it at `/mate/`.
 *
 * @module mateStage
 */
import type { HqStanding } from "./ZeropsHqLink.ts";

/**
 * - `unclaimed`: installed, its container holds no key — it waits for its owner and dials nothing.
 * - `linking`: it holds a key and HQ has not welcomed a link yet.
 * - `refused`: HQ refused the key it holds.
 * - `mate`: a link HQ welcomed is up.
 */
export type MateStage = "unclaimed" | "linking" | "refused" | "mate";

export const mateStage = (input: {
  /** The container holds the Mate's key (`ZeropsMateKey`). */
  readonly keyHeld: boolean;
  readonly standing: HqStanding;
}): MateStage => {
  if (input.standing.kind === "linked") return "mate";
  if (!input.keyHeld) return "unclaimed";
  return input.standing.refusal === undefined ? "linking" : "refused";
};

export const MATE_STAGE_WORDS: Readonly<Record<MateStage, string>> = {
  unclaimed: "Installed — waiting for its owner",
  linking: "Installed — linking to its HQ",
  refused: "Installed — its HQ refused its key",
  mate: "Linked to its HQ",
};
