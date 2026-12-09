import {
  RELEASE_SHEET_CHOICE_WORDS as WORDS,
  releaseChoose,
  type ReleaseChoice,
  type ReleaseSheetRead,
} from "@t3tools/client-runtime/zerops/work/releaseSheet";
import { PLACE_STOP, WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { useState, type ReactNode } from "react";

import { GitHubIcon } from "~/components/Icons";
import { Chip } from "~/components/ui/chip";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import { Button, InlineButton } from "../../ui/button";
import { Checkbox } from "../../ui/checkbox";
import { Text } from "../../ui/text";
import { gitCommitLink, useGitLinkProps, type GitLink } from "../gitBrowser/GitBrowserLink";
import { MateFace } from "../primitives";
import type { ReviewReleaseRow } from "../review/ZeropsReviewSurface";

/** How many changes stand before "Show N more". */
export const RELEASE_ROWS_SHOWN = 6;

/** Choosing part of main: the sheet HQ listed, what goes now, and the change of it. */
export interface ReleaseSheetChoosing {
  readonly sheet: Extract<ReleaseSheetRead, { s: "known" }>;
  readonly choice: ReleaseChoice;
  readonly onChoice: (choice: ReleaseChoice) => void;
}

/**
 * What a release takes to Production (docs/architecture/project-board.md §3.10): every change HQ
 * lists, the first few with "Show N more". Releasing all of main is the one press; where HQ can cut
 * main (`choosing`), a quiet "Release only part of main…" lists each repository's merges newest
 * first with a check each: checking one takes every earlier merge with it, unchecking one leaves
 * every later one in Merged (`releaseChoose`). Its two named states: `list` and `choosing`.
 */
export function ReleaseSheet({
  rows,
  choosing,
  appId,
  onOpen,
}: {
  /** Every change it takes, in the sheet's order, with its Mate and Stage joined. */
  readonly rows: ReadonlyArray<ReviewReleaseRow>;
  /** Absent where part of main cannot go: a single change, HQ naming no needs, or no offer. */
  readonly choosing: ReleaseSheetChoosing | undefined;
  readonly appId: string | undefined;
  readonly onOpen: ((row: ReviewReleaseRow) => void) | undefined;
}) {
  const [state, setState] = useState<"list" | "choosing">("list");
  const [allRows, setAllRows] = useState(false);
  if (state === "choosing" && choosing !== undefined) {
    const { sheet, choice, onChoice } = choosing;
    const byKey = new Map(rows.map((row) => [row.key, row]));
    const goes = (key: string) => choice.c === "all" || choice.goes.has(key);
    const going = sheet.repos
      .flatMap((repo) => repo.changes)
      .filter((change) => goes(change.key)).length;
    return (
      <div className="grid gap-3" data-release-sheet="choosing">
        {sheet.repos.map((repo) => (
          <div className="grid gap-1" key={repo.repo}>
            {sheet.repos.length > 1 ? (
              <Text render={<p />} variant="meta">
                {repo.repo}
              </Text>
            ) : null}
            {repo.changes.map((change) => {
              const row = byKey.get(change.key);
              const on = goes(change.key);
              return row === undefined ? null : (
                <div className="flex min-w-0 items-center gap-2" key={change.key}>
                  <Checkbox
                    aria-label={change.title}
                    checked={on}
                    onCheckedChange={(checked) =>
                      onChoice(releaseChoose(sheet, choice, change.key, checked === true))
                    }
                  />
                  <div className={on ? "min-w-0 flex-1" : "min-w-0 flex-1 opacity-64"}>
                    <ReleaseChangeRows appId={appId} onOpen={onOpen} rows={[row]} />
                  </div>
                  {on ? null : (
                    <Text className="shrink-0" render={<span />} variant="remark">
                      {WORDS.stays}
                    </Text>
                  )}
                </div>
              );
            })}
          </div>
        ))}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <Text render={<p />} variant="remark">
            {WORDS.goes(going, sheet.count)}
          </Text>
          <Text render={<span />} variant="remark">
            <InlineButton
              onClick={() => {
                onChoice({ c: "all" });
                setState("list");
              }}
              tone="muted"
            >
              {WORDS.all}
            </InlineButton>
          </Text>
        </div>
      </div>
    );
  }
  const shown = allRows ? rows : rows.slice(0, RELEASE_ROWS_SHOWN);
  return (
    <div className="grid gap-1" data-release-sheet="list">
      {rows.length === 0 ? null : <ReleaseChangeRows appId={appId} onOpen={onOpen} rows={shown} />}
      {rows.length > shown.length ? (
        <Button onClick={() => setAllRows(true)} size="sm" variant="ghost">
          Show {rows.length - shown.length} more
        </Button>
      ) : null}
      {choosing === undefined ? null : (
        <Text render={<p />} variant="remark">
          <InlineButton onClick={() => setState("choosing")} tone="muted">
            {WORDS.choose}
          </InlineButton>
        </Text>
      )}
    </div>
  );
}

/** The rows' one grid: each title on one edge, whatever leads its row. */
export const RELEASE_ROWS =
  "-mx-2.5 m-0 grid list-none grid-cols-[auto_minmax(0,1fr)_auto] gap-x-2.5 p-0";
export const RELEASE_ROW =
  "col-span-full grid min-h-10 grid-cols-subgrid items-center rounded-control px-2.5 transition-colors duration-150 ease-out-strong";

const STAGE_WORDS: Record<ReviewReleaseRow["stage"], string | undefined> = {
  "on-stage": undefined,
  "deploying-on-stage": "deploying on stage",
  "failed-on-stage": "failed on stage",
  none: undefined,
};

/**
 * What goes out, in the Board's and the pill's row: its `#N` in Merged's ink, its title, and at
 * its end who made it (its Mate's face; GitHub's mark for a change no Mate made) — or where it
 * stands on Stage, where that stands out. Who made it and when it merged is its tooltip. A change
 * opens its sheet in place; a commit no change landed opens its page in the Git browser.
 */
export function ReleaseChangeRows({
  rows,
  onOpen,
  appId,
}: {
  readonly rows: ReadonlyArray<ReviewReleaseRow>;
  readonly onOpen?: ((row: ReviewReleaseRow) => void) | undefined;
  readonly appId?: string | undefined;
}) {
  return (
    <ul className={RELEASE_ROWS}>
      {rows.map((row) => (
        <li className="col-span-full grid grid-cols-subgrid" key={row.key}>
          <ReleaseChangeRow appId={appId} onOpen={onOpen} row={row} />
        </li>
      ))}
    </ul>
  );
}

function ReleaseChangeRow({
  row,
  onOpen,
  appId,
}: {
  readonly row: ReviewReleaseRow;
  readonly onOpen: ((row: ReviewReleaseRow) => void) | undefined;
  readonly appId: string | undefined;
}) {
  const stage = STAGE_WORDS[row.stage];
  const maker =
    row.face === undefined ? (
      row.change === undefined ? null : (
        <GitHubIcon aria-hidden="true" className="size-4 text-muted-foreground" />
      )
    ) : (
      <MateFace
        shape={row.face.shape}
        size={16}
        state={row.face.state ?? "idle"}
        tint={row.face.tint}
      />
    );
  const end =
    stage === undefined ? (
      maker === null || row.sub === "" ? (
        maker
      ) : (
        <Tooltip>
          <TooltipTrigger render={<span className="flex" />}>{maker}</TooltipTrigger>
          <TooltipPopup>{row.sub}</TooltipPopup>
        </Tooltip>
      )
    ) : (
      <Text render={<span />} variant={row.stage === "failed-on-stage" ? "error" : "meta"}>
        {stage}
      </Text>
    );
  const parts = (
    <span className={cn(RELEASE_ROW, "pointer-fine:group-hover/row:bg-item-hover")}>
      {row.change === undefined ? (
        <span />
      ) : (
        <Chip form="change" ink={{ stop: PLACE_STOP.stage }}>
          {WORK_CARD_WORDS.number(row.change.number)}
        </Chip>
      )}
      <Text render={<span />} truncate variant="heading">
        {row.title}
      </Text>
      <span className="flex justify-end">{end}</span>
    </span>
  );
  if (onOpen === undefined)
    return <span className="col-span-full grid grid-cols-subgrid">{parts}</span>;
  if (row.change === undefined)
    return appId === undefined || row.commit === undefined ? (
      <span className="col-span-full grid grid-cols-subgrid">{parts}</span>
    ) : (
      <ReleaseCommitRow
        rowKey={row.key}
        to={gitCommitLink({ appId, repo: row.commit.repository }, row.commit.sha)}
      >
        {parts}
      </ReleaseCommitRow>
    );
  return (
    <Button
      className="group/row col-span-full grid grid-cols-subgrid text-start"
      data-release-row={row.key}
      onClick={() => onOpen(row)}
      variant="bare"
    >
      {parts}
    </Button>
  );
}

/** A commit nobody reviewed, the whole row a link to its page in the Git browser. */
function ReleaseCommitRow({
  rowKey,
  to,
  children,
}: {
  readonly rowKey: string;
  readonly to: GitLink;
  readonly children: ReactNode;
}) {
  return (
    <Button
      className="group/row col-span-full grid grid-cols-subgrid text-start"
      data-release-row={rowKey}
      render={<a {...useGitLinkProps(to)} />}
      variant="bare"
    >
      {children}
    </Button>
  );
}
