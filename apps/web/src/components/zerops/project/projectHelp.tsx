/**
 * What a project's words mean (`SectionHelp`): one owner of the sentences, one block a title, the
 * same wherever that title stands. Only titles that use a word of ours have one.
 */
import { BADGE_WORDS, LEVEL_MEANING } from "@t3tools/client-runtime/zerops/projectPeople";

import { SectionHelp } from "~/components/ui/section-help";
import { PROJECT_DOCS } from "~/zerops/zeropsDocs";

import { MateFace } from "../primitives";
import { PlaceTile } from "./ProjectPlaceRow";

export const PLACES_TITLE = "Production and stage";
export const MATES_TITLE = "Mates";
export const ACCESS_TITLE = "Who has access";

export const PlacesHelp = () => (
  <SectionHelp
    about={PLACES_TITLE}
    more={{ label: "How they fit together", href: PROJECT_DOCS.places }}
    words={[
      {
        name: "Production",
        line: "The app your users reach, updated by each release.",
        mark: <PlaceTile kind="production" />,
      },
      {
        name: "Stage",
        line: "An optional copy at its own address, for testing together or a demo.",
        mark: <PlaceTile kind="stage" />,
      },
    ]}
  />
);

export const MatesHelp = () => (
  <SectionHelp
    about={MATES_TITLE}
    more={{ label: "The words Mate uses", href: PROJECT_DOCS.mates }}
    words={[
      {
        name: "Mate",
        line: "A coding agent with its own workspace and one chat you come back to.",
        mark: <MateFace size={32} state="idle" tint="sky" />,
      },
      {
        name: "Automated Mate",
        line: "Takes tasks from the Board by itself, even while you’re away.",
        mark: <MateFace size={32} state="idle" tint="violet" />,
      },
    ]}
  />
);

/** The levels in the words the access page says them in. */
export const AccessHelp = () => (
  <SectionHelp
    about={ACCESS_TITLE}
    more={{ label: "What each person can see", href: PROJECT_DOCS.access }}
    words={(["full", "basic", "read"] as const).map((level) => ({
      name: `${BADGE_WORDS[level]} access`,
      line: LEVEL_MEANING[level],
    }))}
  />
);
