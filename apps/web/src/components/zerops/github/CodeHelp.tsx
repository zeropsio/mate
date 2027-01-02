import { SETUP_FILES } from "@t3tools/shared/recipeRepo";

import { SectionHelp, type SectionHelpProps } from "~/components/ui/section-help";
import { PROJECT_DOCS } from "~/zerops/zeropsDocs";

/** What a project's code is: on its section, a repository's page and the organization's Code. */
export const CODE_HELP: Omit<SectionHelpProps, "about"> = {
  more: { label: "Git and GitHub", href: PROJECT_DOCS.code },
  words: [
    {
      name: "Repository",
      line: "Your app’s code and its history. A Mate saves each change on a branch.",
    },
    { name: "GitHub", line: "Optional. Connect it to keep main the same there." },
    { name: SETUP_FILES, line: "The services each place runs on, and your project’s designs." },
  ],
};

export const CodeHelp = () => <SectionHelp about="Code" {...CODE_HELP} />;
