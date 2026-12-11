import { SIGN_IN_WORDS } from "@t3tools/client-runtime/zerops/signInWords";

import { Link } from "@tanstack/react-router";

import { useMateSettingsLocation } from "../settingsNext/mates/useMateSettingsLocation";
import { Button } from "../ui/button";
import type { MatesWithoutOpenMate, OpenableMate } from "./NoOpenMate.logic";
import { SettingsRow, SettingsSection } from "./settingsLayout";

/** What each state's line says on the page: what the page reads from a Mate. */
export interface NoOpenMateWords {
  readonly finding: string;
  readonly connecting: string;
  /** None of the person's Mates waits for their sign-in. */
  readonly none: string;
  /** Over the Mates that do. */
  readonly some: string;
}

/**
 * Each Mate holds what the page shows: with none open, the Mates whose sign-in waits on the person,
 * each opening its page, where its agents are signed in.
 */
export function NoOpenMate({
  setting,
  words,
  state,
}: {
  readonly setting: { readonly id: string; readonly title: string };
  readonly words: NoOpenMateWords;
  readonly state: MatesWithoutOpenMate;
}) {
  // No spinner while finding or connecting: either can last, and a repainting
  // animation would run the whole time.
  if (state.kind !== "open") {
    return (
      <SettingsSection {...setting}>
        <SettingsRow
          title={state.kind === "finding" ? "Finding your Mates" : "Connecting to your Mates"}
          description={state.kind === "finding" ? words.finding : words.connecting}
        />
      </SettingsSection>
    );
  }
  return (
    <SettingsSection {...setting}>
      <SettingsRow
        title={state.mates.length === 0 ? "Your Mates are signed in" : SIGN_IN_WORDS.needs}
        description={state.mates.length === 0 ? words.none : words.some}
      />
      {state.mates.map((mate) => (
        <SettingsRow
          key={mate.projectId}
          title={mate.name}
          description={mate.project}
          control={<OpenAgents mate={mate} />}
        />
      ))}
    </SettingsSection>
  );
}

/** Its page, where its agents are signed in; nothing while the menu does not list it yet. */
function OpenAgents({ mate }: { readonly mate: OpenableMate }) {
  const page = useMateSettingsLocation(mate.groupId, mate.projectId);
  if (page === null) return null;
  return (
    <Button
      aria-label={`Open ${mate.name}'s agents`}
      render={<Link {...page} />}
      size="sm"
      variant="secondary"
    >
      Open
    </Button>
  );
}
