import { SectionHelp } from "~/components/ui/section-help";
import { PROJECT_DOCS } from "~/zerops/zeropsDocs";

const MORE = { label: "Connect and switch agents", href: PROJECT_DOCS.agents };

/** An agent's accounts on a Mate. */
export const AccountsHelp = ({ agent }: { readonly agent: string }) => (
  <SectionHelp
    about={agent}
    more={MORE}
    words={[
      { name: "Account", line: `Your own login with ${agent}. Add more than one and choose.` },
    ]}
  />
);

export const OpenCodeHelp = () => (
  <SectionHelp
    about="OpenCode"
    more={MORE}
    words={[
      { name: "OpenCode", line: "A coding agent for open models, on a key instead of a plan." },
    ]}
  />
);

export const NotSignedInHelp = () => (
  <SectionHelp
    about="Not signed in"
    more={MORE}
    words={[{ name: "Not signed in", line: "Agents this Mate can use once you sign in to them." }]}
  />
);

export const ToolsHelp = () => (
  <SectionHelp
    about="Tools"
    words={[
      { name: "Tool", line: "Something outside the code that an agent can use as it works." },
    ]}
  />
);
