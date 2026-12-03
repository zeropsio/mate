import type { HqMateWork } from "@t3tools/shared/hqStream";

type WorkLine = HqMateWork["lines"][number];

/**
 * Whether the chat that holds this change's copy works now: `true`, or `undefined` while it does
 * not or nothing proves it. A helper's copy is not its chat's own.
 */
export function draftChatWorking(
  lines: ReadonlyArray<WorkLine> | undefined,
  repo: string,
  number: number,
  working: (conversationId: string) => boolean,
): true | undefined {
  const holders = (lines ?? []).filter(
    (line) => line.repo === repo && line.change === number && line.kind !== "helper",
  );
  return holders.some(({ holder }) => {
    const chat = holder?.conversationId;
    return chat !== undefined && working(chat);
  })
    ? true
    : undefined;
}
