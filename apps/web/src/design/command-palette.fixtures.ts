import type { ComponentProps } from "react";

import type { OpenCommandPaletteDialog } from "~/components/CommandPaletteDialog";
import type { EvidenceFixture } from "./mount";

export type CommandPaletteProps = ComponentProps<typeof OpenCommandPaletteDialog>;

const ignore = () => undefined;

const fixture = (initialQuery: string): EvidenceFixture<CommandPaletteProps> => ({
  kind: "evidence",
  route: { path: "/", entry: "/" },
  props: {
    openIntent: null,
    setOpen: ignore,
    openOverlayMode: ignore,
    clearOpenIntent: ignore,
    initialQuery,
  },
  evidence: {
    viewer: { user: null, activeOrganization: null },
    account: { orgId: "command-palette-fixture", commits: [] },
  },
});

export const commandPaletteFixtures = { commands: fixture(">"), found: fixture(">file") };
