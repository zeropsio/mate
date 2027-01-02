import { SectionHelp } from "~/components/ui/section-help";
import { PROJECT_DOCS } from "~/zerops/zeropsDocs";

const MORE = { label: "Choose where a value goes", href: PROJECT_DOCS.vault };

const PARTS = {
  shared: { name: "Shared vault", line: "Keys and settings every app here can read by name." },
  app: { name: "An app’s vault", line: "Keys and settings only this app can read." },
  mate: {
    name: "The Mate’s own vault",
    line: "What only this Mate can read, for its work. Your app never sees it.",
  },
  made: {
    name: "Set by your services",
    line: "Values a service, such as a database, gives your app by itself.",
  },
  text: { name: "As text", line: "One value a line, KEY=value. Nothing changes until you save." },
  review: { name: "Review", line: "What saving would add, change and remove." },
} as const;

/** What one part of a vault holds, and who reads it. */
export const VaultPartHelp = ({ part }: { readonly part: keyof typeof PARTS }) => (
  <SectionHelp about={PARTS[part].name} more={MORE} words={[PARTS[part]]} />
);
