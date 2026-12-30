/** How a release's row says what it went back to, and who asked: Production's list, a place's line. */
export const RELEASE_ROW_WORDS = {
  rolledBack: "Rolled back to",
  /** Who asked for a roll back, after the version it went back to. */
  by: (name: string) => `by ${name}`,
} as const;
