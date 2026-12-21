/**
 * A Mate's main preview (`mateMainPreviewOf`): its own running copy of everything merged, which it
 * builds each change on top of. Said where it appears: one plain line of what it is, how it stands
 * (Up to date, or Behind main with its Update), which GitHub branch it calls main where its code
 * is kept there, its tiles, then one press to the Mate's work, the
 * panel its app bar's "<Mate>'s work" opens. A part that builds or did not
 * build says so on its tile; with nothing merged, or running with no address to open, one line
 * says so. Its card's door opens it as a pop (`form="pop"`), titled with the Mate's name; its own
 * page draws it as its section; the Mate's menu holds the pop as its second level (`form="menu"`),
 * titled without the name the menu says around it. A press that
 * leads elsewhere (a tile, its tasks) closes the pop or menu holding it (`LeaveDialogContext`).
 */
import {
  mateMainPreviewOf,
  type MateMainPreviewRead as MainPreviewRead,
} from "@t3tools/client-runtime/data/projections/work";
import { MAIN_PREVIEW_WORDS, mainPreviewMoves } from "@t3tools/client-runtime/zerops/mainPreview";
import { WORK_PLACE_WORDS } from "@t3tools/client-runtime/zerops";
import { MATE_BAR_WORDS } from "@t3tools/client-runtime/zerops/mateBar";
import { MAIN_BRANCH_WORDS } from "@t3tools/client-runtime/zerops/repoState";
import { ChevronRightIcon, SquareKanbanIcon } from "lucide-react";
import { Atom } from "effect/reactivity";
import { useContext, useMemo } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
import { Separator } from "~/components/ui/separator";
import { Text } from "~/components/ui/text";
import { useMateOpenTaskCount } from "~/components/chat/appBar/projectTaskReads";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useOpenMateTasks } from "~/zerops/mateTasksAsk";
import { useFollowSettings } from "~/zerops/useFollowSettings";
import { useMainPreviewUpdate, type MainPreviewUpdate } from "~/zerops/useMainPreviewUpdate";

import { ChangeSiteTiles } from "../addresses/ChangeSiteTiles";
import { LeaveDialogContext } from "../gitBrowser/GitBrowserLink";
import { DraftWhereLine, mergedAppRow, useWhereRows, WhereRowLine } from "../project/WhereItRuns";
import { PlaceLine } from "../system/PlaceLine";
import { useApplicationPlaces } from "../system/useApplicationPlaces";
import { StageMissing } from "./StageMissing";
import type { PlaceLine as PlaceLineData } from "../projects/projectCard.logic";

const READING = Atom.make<MainPreviewRead>({
  name: "",
  standing: "reading",
  sites: undefined,
  mayUpdate: false,
});

/**
 * How it stands beside its title, as quiet meta words with their dot, and its Update where it is
 * behind; nothing while a tile says it.
 */
function MainPreviewState({
  read,
  update,
}: {
  readonly read: MainPreviewRead;
  readonly update: MainPreviewUpdate;
}) {
  if (read.standing === "current")
    return (
      <Text variant="meta">
        <Badge dot tone="success">
          {MAIN_PREVIEW_WORDS.current}
        </Badge>
      </Text>
    );
  if (read.standing !== "behind") return null;
  return (
    <span className="flex min-w-0 items-center gap-3">
      <Text variant="meta">
        <Badge dot tone="warning">
          {read.behindBy === undefined
            ? MAIN_PREVIEW_WORDS.behind
            : MAIN_PREVIEW_WORDS.behindBy(read.behindBy)}
        </Badge>
      </Text>
      {read.mayUpdate ? (
        <Button disabled={update.updating} onClick={update.update} size="xs" variant="secondary">
          {update.updating ? MAIN_PREVIEW_WORDS.updating : MAIN_PREVIEW_WORDS.update}
        </Button>
      ) : null}
    </span>
  );
}

/**
 * What it is, an Update that failed, its tiles or that nothing is merged yet,
 * then its Mate's work.
 */
function MainPreviewBody({
  groupId,
  mateProjectId,
  read,
  trouble,
}: {
  readonly groupId: string;
  readonly mateProjectId: string;
  readonly read: MainPreviewRead;
  readonly trouble: string | null;
}) {
  const openTasks = useOpenMateTasks();
  const leave = useContext(LeaveDialogContext);
  const tasks = useMateOpenTaskCount(groupId, mateProjectId);
  const where = useWhereRows(groupId, mateProjectId);
  // Production and Stage stand in the block as on the project page, each with its address.
  const { places } = useApplicationPlaces(groupId);
  const own = mergedAppRow(read, false);
  // Its Mate's own After merge says what moves it; until read, its stage's hold says it.
  const follow = useFollowSettings(
    read.follows === undefined ? null : { level: "mate", projectId: mateProjectId },
  );
  const afterMerge =
    follow.rows.kind === "shown"
      ? follow.rows.rows.find(({ setting }) => setting === "afterMerge")?.value
      : undefined;
  // Its words name the Mate: until its project's Mates are read, it holds its place.
  if (read.name === "" || read.standing === "reading")
    return (
      <Loading
        className="flex h-7 items-center"
        label={MAIN_PREVIEW_WORDS.section}
        quiet
        shape="line"
      />
    );
  return (
    <div className="grid min-w-0 gap-3" data-main-preview={read.standing}>
      <Text render={<p />} variant="description">
        {MAIN_PREVIEW_WORDS.is(read.name)}
        {read.follows === undefined ? null : (
          <>
            {" "}
            <span data-main-preview-follows="">
              {MAIN_BRANCH_WORDS.follows(read.follows)}{" "}
              {MAIN_PREVIEW_WORDS.moves(mainPreviewMoves(afterMerge, read.everyPush !== false))}
            </span>
          </>
        )}
      </Text>
      {/* Where it runs: main as GitHub keeps it, this merged app's commit, this Mate's Draft Previews. */}
      <div className="grid min-w-0" data-zerops-surface="where-it-runs">
        {where.main.map((row) => (
          <WhereRowLine key={row.key} row={row} />
        ))}
        {own === undefined || (read.commits ?? []).length === 0 ? null : <WhereRowLine row={own} />}
        {menuPlaces(places).map((line) => (
          // Its name opens the place's page: the menu holding it closes as it goes.
          <div
            className="flex min-h-8 min-w-0 items-center"
            data-zerops-where={line.kind}
            key={`${line.kind}:${line.projectId ?? line.name}`}
            onClickCapture={(event) => {
              if ((event.target as HTMLElement).closest("[data-zerops-place-name]") !== null)
                leave?.();
            }}
          >
            <PlaceLine density="compact" groupId={groupId} line={line} />
          </div>
        ))}
        {places.some((line) => line.kind === "stage") ? null : <StageMissing />}
        {where.drafts.map((row) => (
          <DraftWhereLine groupId={groupId} key={row.key} row={row} />
        ))}
      </div>
      {trouble === null ? null : <Failure cause={trouble} size="line" />}
      {read.standing === "none" || read.sites === undefined ? (
        // Nothing merged, or it runs with no part a tile could open.
        <Text render={<p />} variant="remark">
          {read.standing !== "none"
            ? MAIN_PREVIEW_WORDS.noAddress
            : read.codeWithoutPart === true
              ? MAIN_PREVIEW_WORDS.noPart
              : MAIN_PREVIEW_WORDS.none}
        </Text>
      ) : (
        <ChangeSiteTiles parts={read.sites.changed} place={read.sites.place} />
      )}
      <Separator />
      {/* The row's own ground reaches past the words above, as a pressable row's does. */}
      <div className="-mx-3 -my-1">
        <Row
          badges={
            tasks === 0 ? undefined : (
              <Badge count tone="neutral">
                {String(tasks)}
              </Badge>
            )
          }
          data-main-preview-tasks=""
          lead={<SquareKanbanIcon aria-hidden="true" />}
          meta={<ChevronRightIcon aria-hidden="true" className="size-4" />}
          onClick={() => {
            leave?.();
            openTasks(mateProjectId);
          }}
          pressable
          render={<button type="button" />}
          size="sm"
          title={MATE_BAR_WORDS.work(read.name)}
        />
      </div>
    </div>
  );
}

/**
 * A Mate's main preview: its card's pop (`pop`), the Mate's menu's second level (`menu`), or the
 * section of its own page (`page`).
 */
export function MateMainPreview({
  groupId,
  mateProjectId,
  form,
}: {
  readonly groupId: string;
  readonly mateProjectId: string;
  readonly form: "pop" | "menu" | "page";
}) {
  const orgId = useAccountOrgId();
  const key = useMemo(
    () => (orgId === null ? null : { orgId, appId: groupId, mateProjectId }),
    [groupId, mateProjectId, orgId],
  );
  const read = useProjection(mateMainPreviewOf, key, READING);
  const update = useMainPreviewUpdate(mateProjectId);
  const state = <MainPreviewState read={read} update={update} />;
  const body = (
    <MainPreviewBody
      groupId={groupId}
      mateProjectId={mateProjectId}
      read={read}
      trouble={update.trouble}
    />
  );
  if (form === "page")
    return (
      <Section action={state} title={MAIN_PREVIEW_WORDS.section}>
        <Card size="md">{body}</Card>
      </Section>
    );
  return (
    <div className="grid w-96 max-w-full min-w-0 gap-3" data-zerops-surface="mate-main-preview">
      <div className="flex min-h-6 min-w-0 items-center justify-between gap-3">
        <Text render={<h3 />} truncate variant="heading">
          {read.name === "" || form === "menu"
            ? MAIN_PREVIEW_WORDS.section
            : MAIN_PREVIEW_WORDS.title(read.name)}
        </Text>
        {state}
      </div>
      {body}
    </div>
  );
}

/**
 * The places as the project page's *Where it runs* says them: a Production not made yet is "Not
 * live yet" there (its slot, with *Put live…*), never "not added".
 */
function menuPlaces(places: ReadonlyArray<PlaceLineData>): ReadonlyArray<PlaceLineData> {
  return places.map((line) =>
    line.kind === "production" && line.words[0] === WORK_PLACE_WORDS.none
      ? { ...line, words: [WORK_PLACE_WORDS.first, ...line.words.slice(1)] }
      : line,
  );
}
