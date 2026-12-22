/** The appearance modes ⌥⇧⌘A cycles (`CommandPalette.tsx`), and the notice when one is not saved. */
import { noticeDoor } from "~/lib/notices";

export const APPEARANCE_OPTIONS = [
  { mode: "system", label: "System" },
  { mode: "light", label: "Light" },
  { mode: "dark", label: "Dark" },
] as const;

export function notifyThemeSaveFailure(): void {
  noticeDoor.add(
    noticeDoor.stacked({
      type: "error",
      title: "Couldn't save the appearance",
      description: "Try again.",
    }),
  );
}
