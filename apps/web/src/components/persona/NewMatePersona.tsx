/**
 * The add-Mate dialog's persona: how the new Mate works with its person, as a press beside its Add
 * that names the one picked, over the templates its Persona page offers. HQ keeps it with the
 * stand-up ask and the Mate's server takes it at its stand-up, so its first turn already works that
 * way.
 */
import type { MatePersona } from "@t3tools/contracts";
import type { ComponentProps } from "react";

import { useOrgPersonaTemplates } from "~/zerops/usePersonaTemplates";

import { mateLeads } from "./PersonaPanel.logic";
import { PersonaPick } from "./PersonaPick";

export function NewMatePersona({
  mate,
  persona,
  onChange,
  anchor,
}: {
  /** The Mate's name as typed; blank while none is. */
  readonly mate: string;
  readonly persona: MatePersona | null;
  readonly onChange: (persona: MatePersona | null) => void;
  /** The line it stands on, which its card is as wide as. */
  readonly anchor: NonNullable<ComponentProps<typeof PersonaPick>["place"]>["anchor"];
}) {
  const name = mate === "" ? null : mate;
  return (
    <PersonaPick
      name={mate}
      onPick={onChange}
      org={useOrgPersonaTemplates()}
      person
      persona={persona}
      place={{ anchor }}
      words={{
        label: "Persona",
        none: "Add persona",
        noneRow: "None",
        noneLine: `${mateLeads(name)} works its own way.`,
      }}
    />
  );
}
