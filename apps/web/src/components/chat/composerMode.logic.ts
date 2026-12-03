export type ComposerMode = "chat" | "task";

/** Use the application's Board offer to decide whether it can receive a Task from the composer. */
export function composerTaskApplicationId(appId: string | null, put: boolean | undefined) {
  return put === true ? appId : null;
}

/** An offered application adds Task to the conversation's modes. */
export function composerMode(appId: string | null, selected: ComposerMode) {
  return appId === null
    ? ({ kind: "chat", taskOffered: false } as const)
    : ({ kind: selected, taskOffered: true } as const);
}
