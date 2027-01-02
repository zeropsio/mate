import { SectionHelp } from "~/components/ui/section-help";

const GROUPS = {
  you: { name: "How it works with you", line: "How much it explains, asks and shows as it goes." },
  work: { name: "What it focuses on", line: "What it puts first in the work itself." },
  org: { name: "Your organization’s", line: "Personas somebody here wrote for everyone." },
  written: { name: "Written for this Mate", line: "A persona of its own. No other Mate has it." },
  current: { name: "In use", line: "The persona this Mate works by now." },
  voice: { name: "Voice", line: "How this Mate sounds when you talk with it out loud." },
} as const;

export type PersonaGroupKey = keyof typeof GROUPS;

/** What one group of personas is for. */
export const PersonaGroupHelp = ({ group }: { readonly group: PersonaGroupKey }) => (
  <SectionHelp about={GROUPS[group].name} words={[GROUPS[group]]} />
);
