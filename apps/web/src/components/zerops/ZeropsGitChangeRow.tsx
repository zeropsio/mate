import type { GitOverviewChange } from "@t3tools/client-runtime/zerops";
import { agoWords } from "@t3tools/shared/timeWords";

import { Dot } from "~/components/ui/dot";
import { Text } from "~/components/ui/text";
import { PageRow, RowOpens, RowSeat } from "~/components/settingsNext/pageRows";
import { useMarkedLine } from "~/zerops/useMarkedLine";
import { useMateLook } from "~/zerops/useMateLook";

import { MateFace, STATUS_BADGE_TONE } from "./primitives";

/** What a held change's own line would repeat of the row above them all. */
const HELD_WORDS = "Needs GitHub";

/**
 * One change open on a repository: its Mate's face, its title, where it stands, its number and
 * age; the row opens it. Where the repository's row says its link to GitHub stopped, a change does
 * not say it again.
 */
export function ZeropsGitChangeRow({
  appId,
  change: { pull, standing: told },
  title,
  held,
  onOpen,
}: {
  readonly appId: string;
  readonly change: GitOverviewChange;
  /** The work title (`workTitleOf`). */
  readonly title: string;
  /** The repository's own row says what holds it up. */
  readonly held: boolean;
  readonly onOpen?: (() => void) | undefined;
}) {
  const look = useMateLook(pull.mateProjectId);
  const standing = useMarkedLine(appId, told);
  const words =
    standing?.words === undefined || (held && standing.words.startsWith(HELD_WORDS))
      ? undefined
      : standing.words;
  const line =
    standing?.draftLabel === undefined && words === undefined ? undefined : (
      <span className="flex flex-wrap items-center gap-x-1.5">
        {standing?.draftLabel === undefined ? null : <span>{standing.draftLabel}</span>}
        {words === undefined || standing === undefined ? null : (
          <span>
            <Dot className="me-1.5 align-middle" tone={STATUS_BADGE_TONE[standing.ink]} />
            {words}
          </span>
        )}
      </span>
    );
  return (
    <PageRow
      end={
        <>
          <Text render={<span />} variant="meta">
            #{pull.number}
          </Text>
          {pull.updatedAt === undefined ? null : (
            <Text className="w-12 text-end" render={<span />} variant="meta">
              {agoWords(pull.updatedAt, Date.now(), { style: "compact" })}
            </Text>
          )}
          {onOpen === undefined ? null : <RowOpens />}
        </>
      }
      lead={
        <RowSeat>
          <MateFace size={20} state="idle" {...look} />
        </RowSeat>
      }
      line={line}
      onPress={onOpen}
      title={<span data-zerops-surface="pull-request-title">{title}</span>}
    />
  );
}
