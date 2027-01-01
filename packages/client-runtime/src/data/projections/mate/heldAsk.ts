import type { MateLiveView } from "@t3tools/shared/hqMates";

/** What a question of a Mate asks of a repository where only an Owner or Admin may answer it. */
export function heldAskOf(
  asks: NonNullable<MateLiveView["asks"]>,
  questionId: string,
): { readonly on: "origin" | "mirror"; readonly name: string } | undefined {
  const origin = asks[`origin-held:${questionId}`];
  const held = origin ?? asks[`mirror-held:${questionId}`];
  return held && { on: origin === undefined ? "mirror" : "origin", name: held.title };
}
