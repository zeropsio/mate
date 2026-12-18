import type { ComponentProps, ComponentType } from "react";

import type { CommandPalette } from "~/components/CommandPalette";
import type { OpenCommandPaletteDialog } from "~/components/CommandPaletteDialog";
import type { EvidenceFixture } from "./mount";

export type CommandPaletteProps = ComponentProps<typeof CommandPalette>;

const ignore = () => undefined;

/** Each state's palette inside the app's own host (`CommandPalette`): the flow names the palette it draws. */
export function commandPaletteFixtures(
  Palette: ComponentType<ComponentProps<typeof OpenCommandPaletteDialog>>,
) {
  const fixture = (initialQuery: string): EvidenceFixture<CommandPaletteProps> => ({
    kind: "evidence",
    route: { path: "/", entry: "/" },
    props: {
      children: (
        <Palette
          openIntent={null}
          setOpen={ignore}
          openOverlayMode={ignore}
          clearOpenIntent={ignore}
          initialQuery={initialQuery}
        />
      ),
    },
    evidence: {
      viewer: { user: null, activeOrganization: null },
      account: { orgId: "command-palette-fixture", commits: [] },
    },
  });
  return { commands: fixture(">"), found: fixture(">file") };
}
