import type { MenuAction } from "@react-native-menu/menu";

export function buildThreadTitleRegenerationMenuItems(input: {
  readonly isRegenerating: boolean;
}): MenuAction[] {
  return [
    {
      id: "regenerate-title",
      title: input.isRegenerating ? "Regenerating…" : "Regenerate title",
      image: "arrow.clockwise",
      ...(input.isRegenerating ? { attributes: { disabled: true } } : {}),
    },
  ];
}
