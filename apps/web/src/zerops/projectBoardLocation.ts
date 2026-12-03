export function projectBoardLocation(groupId: string) {
  return { to: "/group/$groupId/board", params: { groupId } } as const;
}
