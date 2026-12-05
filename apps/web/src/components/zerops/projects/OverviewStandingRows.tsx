import type { ChangeStandingLine } from "@t3tools/client-runtime/zerops";
import { changeWorkKey } from "@t3tools/client-runtime/data";
import type { HqWorkAsk } from "@t3tools/shared/hqWork";
import { Button } from "~/components/ui/button";
import { useOpenReview } from "~/zerops/review";
import { ChangeList, ChangeRow } from "../system/ChangeRow";
import { ChangeGlyph } from "../board/ChangeGlyph";

/** The overview's change lines below a Mate, in the strip's words and order. */
export function OverviewStandingRows({
  groupId,
  rows,
  asks,
}: {
  readonly groupId: string;
  readonly rows: ReadonlyArray<ChangeStandingLine>;
  readonly asks: ReadonlyMap<string, HqWorkAsk>;
}) {
  const openReview = useOpenReview();
  if (rows.length === 0) return null;
  return (
    <div className="ps-9">
      <ChangeList label="Changes" look="ruled">
        {rows.map((row) => (
          <ChangeRow
            detail={row.detail}
            face={<ChangeGlyph className="text-muted-foreground" />}
            key={JSON.stringify([row.repository, row.number])}
            line={row.words}
            title={row.title}
            verb={
              row.button === undefined ? undefined : (
                <Button
                  onClick={(event) =>
                    openReview(
                      { kind: "change", groupId, repository: row.repository, number: row.number },
                      { from: event.currentTarget },
                    )
                  }
                  size="xs"
                  variant={
                    !asks.has(changeWorkKey(row.repository, row.number))
                      ? "ghost"
                      : row.phraseKey === "preview-not-yet"
                        ? "link"
                        : "secondary"
                  }
                >
                  {row.button}
                </Button>
              )
            }
          />
        ))}
      </ChangeList>
    </div>
  );
}
