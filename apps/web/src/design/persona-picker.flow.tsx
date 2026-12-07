import type { ComponentProps } from "react";

import { ComposerFoldedPromptRow } from "~/components/chat/ComposerFoldedPromptRow";
import { PersonaPicker } from "~/components/persona/PersonaPicker";
import { Text } from "~/components/ui/text";

import { defineFlow } from "./mount";
import states from "./persona-picker.states";
import { personaFixtures, teacherPersona } from "./persona.fixtures";

type Picker = ComponentProps<typeof PersonaPicker>;
type Fixture = Pick<
  Picker,
  "automated" | "available" | "org" | "pending" | "persona" | "written"
> & {
  readonly open?: boolean;
  readonly folded?: boolean;
};

function View({ open = false, folded = false, ...props }: Fixture) {
  const control = (
    <PersonaPicker
      {...props}
      mate="Amos"
      onOpenChange={() => undefined}
      onOpenSheet={() => undefined}
      onPick={() => undefined}
      open={open}
    />
  );
  return (
    <div
      className="fixed inset-x-4 bottom-4 mx-auto max-w-3xl rounded-sheet border border-border bg-card"
      data-chat-composer-mobile-collapsed={folded ? "true" : "false"}
    >
      {folded ? (
        <ComposerFoldedPromptRow
          availability={null}
          onExpand={() => undefined}
          onSend={() => undefined}
          personaControl={control}
          placeholder="Ask Amos…"
          sendDisabled
          stashBadge={null}
          tasksBadge={null}
          words=""
        />
      ) : (
        <>
          <Text className="block p-3" variant="remark">
            Ask Amos…
          </Text>
          <div className="flex items-center gap-2 p-2">
            {props.automated ? <Text variant="remark">Runs on Opus 5.5</Text> : null}
            {control}
          </div>
        </>
      )}
    </div>
  );
}

const empty = {
  automated: false,
  available: true,
  org: personaFixtures.default.org,
  persona: null,
  written: null,
} satisfies Fixture;
const inUse = { ...empty, persona: teacherPersona };
const selectedOrg = personaFixtures["org-loading"].reading.persona;

export default defineFlow(states, {
  view: View,
  frame: "page",
  states: {
    none: empty,
    "in-use": inUse,
    list: { ...inUse, open: true },
    "written-kept": {
      ...inUse,
      open: true,
      written: { name: "Short and Czech", instructions: "Answer in Czech." },
    },
    "phone-folded": { ...inUse, folded: true },
    "settings-unread": { ...empty, persona: undefined },
    switching: { ...empty, pending: { persona: teacherPersona } },
    held: { ...inUse, available: false },
    "templates-loading": {
      ...inUse,
      persona: selectedOrg,
      open: true,
      org: personaFixtures["org-loading"].org,
    },
    "templates-failed": {
      ...inUse,
      persona: selectedOrg,
      open: true,
      org: personaFixtures["org-failed"].org,
    },
    "long-name": {
      ...empty,
      folded: true,
      persona: {
        name: "Short, Czech, no small talk, cite files",
        instructions: "Be brief. Answer in Czech and cite files.",
      },
    },
    automated: { ...inUse, automated: true },
  },
});
