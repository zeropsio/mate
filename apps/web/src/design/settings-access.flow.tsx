import type { ComponentProps } from "react";

import type { AccessPanel } from "~/components/settingsNext/access/access.logic";
import { AccessView } from "~/components/settingsNext/access/AccessView";
import { Page } from "~/components/ui/page";

import { defineFlow } from "./mount";
import { developer, harbor, owner, recovery, repositoryAccess } from "./settings-access.fixtures";
import states from "./settings-access.states";

type Props = ComponentProps<typeof AccessView>;

export default defineFlow<(typeof states.states)[number], Props, AccessPanel["people"]["kind"]>(
  states,
  {
    view: (props) => (
      <Page>
        <AccessView {...props} />
      </Page>
    ),
    frame: "page",
    states: {
      owner,
      developer,
      "harbor-requests": harbor,
      reading: { ...owner, facts: { ...owner.facts, availability: "reading" } },
      partial: {
        ...developer,
        facts: {
          ...developer.facts,
          people: {
            ...developer.facts.people,
            grants: {
              ...developer.facts.people.grants,
              production: { grants: undefined, status: "failed" },
            },
          },
        },
      },
      unreadable: {
        ...developer,
        facts: {
          ...developer.facts,
          people: {
            ...developer.facts.people,
            members: { known: false, status: "failed", refused: true, list: [] },
          },
        },
      },
      empty: {
        ...owner,
        facts: {
          ...owner.facts,
          people: {
            ...owner.facts.people,
            grants: {
              production: { grants: [], status: "ready" },
              amos: { grants: [], status: "ready" },
            },
          },
        },
      },
      recovery,
      "repository-access": repositoryAccess,
    },
  },
);
