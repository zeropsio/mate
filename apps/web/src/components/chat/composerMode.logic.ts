export type ComposerMode = "chat" | "task";

/** A task can be composed when HQ places this conversation's Mate in an application. */
export function composerMode(appId: string | null, selected: ComposerMode) {
  return appId === null
    ? ({ kind: "chat", taskOffered: false } as const)
    : ({ kind: selected, taskOffered: true } as const);
}
