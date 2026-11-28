import type { MateStandingLine } from "@t3tools/client-runtime/zerops";
import { GitPullRequestIcon } from "lucide-react";
import { Button } from "~/components/ui/button";
import { useOpenReview } from "~/zerops/review";
import { ChangeList, ChangeRow } from "../system/ChangeRow";

/** The overview's change lines below a Mate, in the strip's words and order. */
export function OverviewStandingRows({
  groupId,
  rows,
}: {
  readonly groupId: string;
  readonly rows: ReadonlyArray<MateStandingLine>;
}) {
  const openReview = useOpenReview();
  if (rows.length === 0) return null;
  return (
    <div className="ps-9">
      <ChangeList label="Changes" look="ruled">
        {rows.map((row) => (
          <ChangeRow
            face={
              <GitPullRequestIcon aria-hidden="true" className="size-4 text-muted-foreground" />
            }
            key={JSON.stringify([row.repository, row.number])}
            line={row.words.summary ?? row.words.title}
            title={row.title}
            verb={
              <Button
                onClick={(event) =>
                  openReview(
                    { kind: "change", groupId, repository: row.repository, number: row.number },
                    { from: event.currentTarget },
                  )
                }
                size="xs"
                variant={row.asks ? "secondary" : "ghost"}
              >
                {row.button}
              </Button>
            }
          />
        ))}
      </ChangeList>
    </div>
  );
}
