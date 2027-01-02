import { SectionHelp } from "~/components/ui/section-help";
import { MATE_SAYS } from "~/zerops/helpWords";
import { PROJECT_DOCS } from "~/zerops/zeropsDocs";

/** What the list of everything is made of. */
export const ProjectsHelp = () => (
  <SectionHelp
    about="projects and Mates"
    more={{ label: "The words Mate uses", href: PROJECT_DOCS.words }}
    words={[
      { name: "Project", line: "One app: its code, its Mates and the places it runs." },
      { name: "Mate", line: MATE_SAYS },
      { name: "Needs you", line: "What waits for your press or your answer." },
    ]}
  />
);
