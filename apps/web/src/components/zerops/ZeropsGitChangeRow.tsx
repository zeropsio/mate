import type { GitOverviewChange } from "@t3tools/client-runtime/zerops";
import { agoWords } from "@t3tools/shared/timeWords";

import { Dot } from "~/components/ui/dot";
import { Text } from "~/components/ui/text";
import { PageRow, RowOpens, RowSeat } from "~/components/settingsNext/pageRows";
import { useIsMobile } from "~/hooks/useMediaQuery";
import { useMarkedLine } from "~/zerops/useMarkedLine";
import { useMateLook } from "~/zerops/useMateLook";

import { MateFace, STATUS_BADGE_TONE } from "./primitives";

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
  const phone = useIsMobile();
  const age =
    pull.updatedAt === undefined
      ? undefined
      : agoWords(pull.updatedAt, Date.now(), { style: "compact" });
  const standing = useMarkedLine(appId, told);
  // Its step says GitHub holds it (`step.github`): the repository's row says that for all of them.
  const words =
    standing?.words === undefined || (held && standing.step.github !== undefined)
      ? undefined
      : standing.words;
  const line =
    standing?.draftLabel === undefined && words === undefined && !phone ? undefined : (
      <span className="flex flex-wrap items-center gap-x-1.5">
        {/* On a phone the title has the row's width: its number and age stand under it. */}
        {phone ? <span>{[`#${String(pull.number)}`, age].filter(Boolean).join(", ")}</span> : null}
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
          {phone ? null : (
            <>
              <Text render={<span />} variant="meta">
                #{pull.number}
              </Text>
              {age === undefined ? null : (
                <Text className="w-12 text-end" render={<span />} variant="meta">
                  {age}
                </Text>
              )}
            </>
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
