/**
 * What a calm place row says beside its name on the project page: what it runs and when.
 * Production its version and the day it went out, or the version a roll back went back to and who
 * made it; a Stage the day what it runs was chosen. The release's own words (its sheet, its
 * changes) are Production's page's.
 */
import { Text } from "~/components/ui/text";

import { RELEASE_ROW_WORDS } from "../ZeropsReleaseRows";

/** What production runs, as its row says it: its tag, when, and the release a roll back went to. */
export interface LiveRelease {
  readonly tag: string;
  /** When it went out, in the page's one form (`formatReleaseMoment`). */
  readonly when: string | undefined;
  /** The release a roll back went back to. */
  readonly backTo: string | undefined;
  /** Who made it, as the reader knows them ("you" for themselves). */
  readonly by: string | undefined;
}

/** A version and its day, the version in the row's words' ink, the day smaller. */
export function VersionSays({
  lead,
  version,
  note,
  when,
}: {
  /** Before the version: what makes it not the plain release ("Rolled back to"). */
  readonly lead?: string | undefined;
  readonly version?: string | undefined;
  /** After it: who made it so ("by Ana"). */
  readonly note?: string | undefined;
  readonly when: string | undefined;
}) {
  if (version === undefined && when === undefined) return null;
  return (
    <span className="flex min-w-0 items-baseline gap-x-1.5 text-muted-foreground">
      {lead === undefined ? null : <span className="shrink-0">{lead}</span>}
      {version === undefined ? null : <span className="shrink-0">{version}</span>}
      {note === undefined ? null : <span className="min-w-0 truncate">{note}</span>}
      {when === undefined ? null : (
        <Text className="shrink-0" render={<span />} variant="meta">
          {when}
        </Text>
      )}
    </span>
  );
}

/** Production's words: its version and when; a roll back the version it went back to, and who. */
export function LiveSays({ live }: { readonly live: LiveRelease }) {
  return live.backTo === undefined ? (
    <VersionSays version={live.tag} when={live.when} />
  ) : (
    <VersionSays
      lead={RELEASE_ROW_WORDS.rolledBack}
      note={live.by === undefined ? undefined : RELEASE_ROW_WORDS.by(live.by)}
      version={live.backTo}
      when={live.when}
    />
  );
}
