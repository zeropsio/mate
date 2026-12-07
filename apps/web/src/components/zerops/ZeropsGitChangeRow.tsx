import {
  changeKindTag,
  workChangeTone,
  type GitOverviewChange,
} from "@t3tools/client-runtime/zerops";
import { Button } from "../ui/button";
import { MateFace, STATUS_BADGE_TONE } from "./primitives";
import { Dot } from "~/components/ui/dot";
import { Row } from "~/components/ui/row";
import { agoWords } from "@t3tools/shared/timeWords";
import { useMateLook } from "~/zerops/useMateLook";

/** The same projected change and review action in the overview and repository detail. */
export function ZeropsGitChangeRow({
  change: { pull, line, standing },
  title,
  project,
  repo,
  onOpen,
}: {
  readonly change: GitOverviewChange;
  /** The change's Work title (`workTitleOf`). */
  readonly title: string;
  readonly project: string;
  readonly repo: string;
  readonly onOpen?: (() => void) | undefined;
}) {
  const look = useMateLook(pull.mateProjectId);
  return (
    <Row
      lead={<MateFace size={32} state="idle" {...look} />}
      title={<span data-zerops-surface="pull-request-title">{title}</span>}
      line={
        <span className="flex items-center gap-1.5">
          <span>{line}</span>
          <span>· {standing?.draftLabel ?? changeKindTag(pull)}</span>
          {standing?.words === undefined ? null : (
            <>
              <Dot tone={STATUS_BADGE_TONE[workChangeTone(standing?.step)]} />
              {standing.words}
            </>
          )}
        </span>
      }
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
            aria-label={`${standing.button} ${project} / ${repo} #${pull.number}`}
            onClick={onOpen}
          >
            {standing.button}
          </Button>
        )
      }
    />
  );
}
