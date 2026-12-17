/**
 * The appearance modes the palette offers and cycles, and the notice when one is not saved: shared by
 * the palette's host (`CommandPalette.tsx`) and the palette itself (`CommandPaletteDialog.tsx`).
 */
import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react";

import { noticeDoor } from "~/lib/notices";

export const APPEARANCE_OPTIONS = [
  { mode: "system", label: "System", icon: MonitorIcon },
  { mode: "light", label: "Light", icon: SunIcon },
  { mode: "dark", label: "Dark", icon: MoonIcon },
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
