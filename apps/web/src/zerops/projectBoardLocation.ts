export function projectBoardLocation(groupId: string) {
  return { to: "/group/$groupId/board", params: { groupId } } as const;
}

/** The same Board row can be reached from the menu or the next-ask shortcut. */
export function boardAskAnchor(key: string) {
  return `board-ask-${key}`;
}
