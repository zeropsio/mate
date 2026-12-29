import type { ComponentProps, ComponentType } from "react";

import type { CommandPalette } from "~/components/CommandPalette";
import type { CommandPaletteDialog } from "~/components/CommandPaletteDialog";
import type { EvidenceFixture } from "./mount";

export type CommandPaletteProps = ComponentProps<typeof CommandPalette>;

const ignore = () => undefined;

/** The box inside the app's own host (`CommandPalette`): the flow names the box it draws. */
export function commandPaletteFixtures(
  Palette: ComponentType<ComponentProps<typeof CommandPaletteDialog>>,
) {
  const fixture: EvidenceFixture<CommandPaletteProps> = {
    kind: "evidence",
    route: { path: "/", entry: "/" },
    props: {
      children: (
        <Palette mode="command" open setOpen={ignore} openOverlayMode={ignore} onWords={ignore} />
      ),
    },
    evidence: {
      viewer: { user: null, activeOrganization: null },
      account: { orgId: "command-palette-fixture", commits: [] },
    },
  };
  return { box: fixture };
}
