import { changeKindTag, type GitOverviewChange } from "@t3tools/client-runtime/zerops";
import { Button } from "../ui/button";
import { MateFace, STATUS_BADGE_TONE } from "./primitives";
import { Dot } from "~/components/ui/dot";
import { Row } from "~/components/ui/row";
import { agoWords } from "@t3tools/shared/timeWords";
import { useMarkedLine } from "~/zerops/useMarkedLine";
import { useMateLook } from "~/zerops/useMateLook";

/** The same projected change and review action in the overview and repository detail. */
export function ZeropsGitChangeRow({
  appId,
  change: { pull, line, standing: told },
  title,
  project,
  onOpen,
}: {
  readonly appId: string;
  readonly change: GitOverviewChange;
  /** The change's Work title (`workTitleOf`). */
  readonly title: string;
  readonly project: string;
  readonly onOpen?: (() => void) | undefined;
}) {
  const look = useMateLook(pull.mateProjectId);
  const standing = useMarkedLine(appId, told);
  return (
    <Row
      lead={<MateFace size={32} state="idle" {...look} />}
      title={<span data-zerops-surface="pull-request-title">{title}</span>}
      line={
        <span className="flex flex-wrap items-center gap-x-1.5">
          <span>
            {line} · {standing?.draftLabel ?? changeKindTag(pull)}
          </span>
          {standing?.words === undefined ? null : (
            <span>
              <Dot tone={STATUS_BADGE_TONE[standing.ink]} className="me-1.5 align-middle" />
              {standing.words}
            </span>
          )}
        </span>
      }
      lineWraps
      meta={
        pull.updatedAt === undefined
          ? undefined
          : agoWords(pull.updatedAt, Date.now(), { style: "compact" })
      }
      control={
        standing?.button === undefined ? undefined : (
          <Button
            variant="secondary"
            size="xs"
            disabled={onOpen === undefined}
            aria-label={`${standing.button} ${project} #${pull.number}`}
            onClick={onOpen}
          >
            {standing.button}
          </Button>
        )
      }
    />
  );
}
