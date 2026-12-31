import type { ComponentProps } from "react";
import { OpenBrowsersPress } from "~/components/zerops/browsers/OpenBrowsers";
import { SidebarNewProjectRow } from "~/components/zerops/SidebarProjectsRow";
import { minutesAgo } from "./time.fixtures";

type Open = ComponentProps<typeof OpenBrowsersPress>;

/** The open menu's foot and, beside it, the same press as the closed menu wears it. */
export function OpenBrowsersFoot(props: Open) {
  return (
    <div className="flex items-end gap-6 pt-110">
      <div className="w-96 max-w-full bg-sidebar pb-2">
        <SidebarNewProjectRow end={<OpenBrowsersPress {...props} />} onNewProject={() => {}} />
      </div>
      <div className="flex w-19 flex-none justify-center bg-sidebar py-3 [--menu-ground:var(--color-sidebar)]">
        <OpenBrowsersPress {...props} rail />
      </div>
    </div>
  );
}

const LAPTOP = { id: "laptop", name: "Chrome on Mac", openedAt: minutesAgo(190) };
const PHONE = { id: "phone", name: "Safari on iPhone", openedAt: minutesAgo(1) };

export const two: Open = { open: [LAPTOP, PHONE], own: LAPTOP.id };
export const opened: Open = { ...two, beats: 1 };
export const ownUnproved: Open = { ...two, own: undefined };
export const many: Open = {
  own: LAPTOP.id,
  open: [
    { id: "tv", openedAt: minutesAgo(9000) },
    LAPTOP,
    {
      id: "studio",
      name: "Firefox on a computer with a very long name at the design studio",
      openedAt: minutesAgo(70),
    },
    ...Array.from({ length: 8 }, (_, at) => ({
      id: `tablet-${String(at)}`,
      name: "Safari on iPad",
      openedAt: minutesAgo(60 - at),
    })),
    PHONE,
  ],
};
