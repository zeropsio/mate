/**
 * A Mate's main preview (`mateMainPreviewOf`), read as **<Mate>'s app**: its own running copy of
 * everything merged, which it builds each change on top of. Its own page draws it as a row of its
 * top card (`form="row"`): a dot for how it stands, one line (what it is while it runs all of it,
 * how many changes it lacks with its Update, or what is wrong) and its app's button at the row's
 * end. The Mate's menu holds it as a pop at its second level (`form="pop"`): the same answer with
 * that button, then one press to the Mate's work.
 * A press that leads elsewhere (an address, its tasks) closes the pop or menu holding it
 * (`LeaveDialogContext`).
 */
import {
  mateMainPreviewOf,
  type MateMainPreviewRead as MainPreviewRead,
} from "@t3tools/client-runtime/data/projections/work";
import { MAIN_PREVIEW_WORDS } from "@t3tools/client-runtime/zerops/mainPreview";
import { mateStoppedWords } from "@t3tools/client-runtime/zerops/mateWord";
import { MATE_BAR_WORDS } from "@t3tools/client-runtime/zerops/mateBar";
import { ChevronRightIcon, GlobeIcon, SquareKanbanIcon } from "lucide-react";
import { Atom } from "effect/reactivity";
import { countWords } from "@t3tools/shared/listWords";
import { useContext, useMemo, type ReactNode } from "react";

import { useServiceAnswers } from "../ServiceAnswers";
import { Spinner } from "~/components/ui/spinner";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import { Separator } from "~/components/ui/separator";
import { Text } from "~/components/ui/text";
import { useMateTaskCounts } from "~/components/chat/appBar/projectTaskReads";
import { PageRow, RowOpens } from "~/components/settingsNext/pageRows";
import { Dot } from "~/components/ui/dot";
import { LogoTile } from "~/components/ui/logo-tile";
import { Skeleton } from "~/components/ui/skeleton";
import { useProjectName } from "~/zerops/projectDoor";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useOpenMateTasks } from "~/zerops/mateTasksAsk";
import { useMainPreviewUpdate, type MainPreviewUpdate } from "~/zerops/useMainPreviewUpdate";

import { AppsList, OpenApp } from "../addresses/OpenApp";
import { listedApps } from "../addresses/openApp.logic";
import { LeaveDialogContext } from "../gitBrowser/GitBrowserLink";
import { MateStartPress } from "../MateLinkLine";

const READING = Atom.make<MainPreviewRead>({
  name: "",
  standing: "reading",
  sites: undefined,
  update: "no",
});

/**
 * How it stands beside its title, as quiet meta words with their dot, and its Update where it is
 * behind.
 */
function MainPreviewState({
  read,
  update,
}: {
  readonly read: MainPreviewRead;
  readonly update: MainPreviewUpdate;
}) {
  // Its Mate stopped, its body says so once.
  if (read.standing === "stopped") return null;
  if ((read.standing === "needs" || read.standing === "creating") && read.services)
    return (
      <Text variant="meta">
        {read.standing === "creating" ? (
          <span className="inline-flex items-center gap-2">
            <Spinner size="xs" />
            {read.services.badge}
          </span>
        ) : (
          <Badge dot tone="warning">
            <span className="whitespace-normal wrap-anywhere">{read.services.badge}</span>
          </Badge>
        )}
      </Text>
    );
  if (read.standing === "unknown")
    return (
      <Text variant="meta">
        <Badge dot tone="neutral">
          {MAIN_PREVIEW_WORDS.unknown}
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
      {read.update !== "no" ? (
        <Button
          disabled={update.updating || read.update === "held"}
          onClick={update.update}
          size="xs"
          variant="secondary"
        >
          {update.updating ? MAIN_PREVIEW_WORDS.updating : MAIN_PREVIEW_WORDS.update}
        </Button>
      ) : null}
    </span>
  );
}

/**
 * Its Mate stopped (`matesStopped`): nothing of it runs, so it says so in its button's place, with the
 * Mate's Start where its page offers it (`MateStartPress`).
 */
function MainPreviewStopped({
  mateProjectId,
  name,
}: {
  readonly mateProjectId: string;
  readonly name: string;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-3">
      <Text render={<p />} variant="remark">
        {`${mateStoppedWords(name)}.`}
      </Text>
      <MateStartPress projectId={mateProjectId} />
    </div>
  );
}

function ServiceAsk({
  projectId,
  services,
}: {
  readonly projectId: string;
  readonly services: NonNullable<MainPreviewRead["services"]>;
}) {
  const { reason, presses } = useServiceAnswers(projectId, services);
  return (
    <div className="grid min-w-0 gap-1.5 wrap-anywhere">
      {services.counted ? (
        <Text render={<p />} variant="description">
          {services.title}
        </Text>
      ) : null}
      {reason}
      {presses}
    </div>
  );
}

/**
 * What it is, an Update that failed, its button or that nothing is merged yet,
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
  const tasks = useMateTaskCounts(groupId, mateProjectId).open;
  const project = useProjectName(groupId);
  // Its words name the Mate: until its project's Mates are read, it holds its place.
  if (read.name === "" || read.standing === "reading")
    return (
      <Loading
        className="flex h-7 items-center"
        label={MAIN_PREVIEW_WORDS.title(read.name)}
        quiet
        shape="line"
      />
    );
  return (
    <div className="grid min-w-0 gap-3" data-main-preview={read.standing}>
      {/* What runs is said only where it does: a Mate main does not run on yet says that alone. */}
      {read.standing === "needs" && read.services ? (
        <ServiceAsk projectId={mateProjectId} services={read.services} />
      ) : read.standing === "current" && read.sites !== undefined ? (
        <Text render={<p />} variant="description">
          {MAIN_PREVIEW_WORDS.is(project)}
        </Text>
      ) : null}
      {read.services || trouble === null ? null : <Failure cause={trouble} size="line" />}
      {read.standing === "stopped" ? (
        <MainPreviewStopped mateProjectId={mateProjectId} name={read.name} />
      ) : read.services && !read.sites ? null : read.standing === "none" ||
        read.sites === undefined ||
        listedApps(read.sites.changed).length === 0 ? (
        // Nothing merged, or it runs with no part to open.
        <Text render={<p />} variant="remark">
          {read.standing !== "none"
            ? MAIN_PREVIEW_WORDS.noAddress
            : read.unrun === undefined
              ? MAIN_PREVIEW_WORDS.none
              : read.unrun === "noPart"
                ? MAIN_PREVIEW_WORDS.noPart
                : MAIN_PREVIEW_WORDS.notYet(read.name)}
        </Text>
      ) : (
        // In a pop already: the list itself, never a button that opens a second pop.
        <AppsList parts={read.sites.changed} place={read.sites.place} />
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

/** A Mate's own app as HQ and the platform answer it, read while something of it is drawn. */
export function useMateMainPreview(groupId: string, mateProjectId: string): MainPreviewRead {
  const orgId = useAccountOrgId();
  const key = useMemo(
    () => (orgId === null ? null : { orgId, appId: groupId, mateProjectId }),
    [groupId, mateProjectId, orgId],
  );
  return useProjection(mateMainPreviewOf, key, READING);
}

/**
 * A Mate's main preview: its own page's row (`row`), its card's pop (`pop`), or the Mate's menu's
 * second level (`menu`).
 */
export function MateMainPreview({
  groupId,
  mateProjectId,
  form,
}: {
  readonly groupId: string;
  readonly mateProjectId: string;
  readonly form: "pop" | "row";
}) {
  const read = useMateMainPreview(groupId, mateProjectId);
  const update = useMainPreviewUpdate(mateProjectId);
  if (form === "row")
    return (
      <MainPreviewRow groupId={groupId} mateProjectId={mateProjectId} read={read} update={update} />
    );
  return (
    <div className="grid w-96 max-w-full min-w-0 gap-3" data-zerops-surface="mate-main-preview">
      <div className="flex min-h-6 min-w-0 flex-wrap items-center justify-between gap-3">
        <Text render={<h3 />} truncate variant="heading">
          {read.name === "" ? null : MAIN_PREVIEW_WORDS.title(read.name)}
        </Text>
        <MainPreviewState read={read} update={update} />
      </div>
      <MainPreviewBody
        groupId={groupId}
        mateProjectId={mateProjectId}
        read={read}
        trouble={update.trouble}
      />
    </div>
  );
}

/**
 * The mark before its line, where the line says something is going on: that it runs is its app's
 * button's to say, a failure is said in red, and what is stopped or not there yet in its words.
 */
function standingMark(read: MainPreviewRead): ReactNode {
  switch (read.standing) {
    case "creating":
    case "building":
      return <Spinner size="xs" />;
    case "needs":
    case "behind":
      return <Dot tone="warning" />;
    case "reading":
    case "none":
    case "stopped":
    case "failed":
    case "unknown":
    case "current":
      return null;
  }
}

/** Its one line: what it is while it runs all of it, else what it lacks or what is wrong. */
export function standingLine(read: MainPreviewRead, project: string | undefined): ReactNode {
  switch (read.standing) {
    case "reading":
      return undefined;
    case "none":
      return read.unrun === undefined
        ? MAIN_PREVIEW_WORDS.none
        : read.unrun === "noPart"
          ? MAIN_PREVIEW_WORDS.noPart
          : MAIN_PREVIEW_WORDS.notYet(read.name);
    case "stopped":
      return `${mateStoppedWords(read.name)}.`;
    case "needs":
    case "creating":
      return read.services?.badge;
    case "behind":
      return read.behindBy === undefined
        ? MAIN_PREVIEW_WORDS.behind
        : MAIN_PREVIEW_WORDS.behindBy(read.behindBy);
    case "failed":
      return <span className="text-status-failed-text">{MAIN_PREVIEW_WORDS.failed}</span>;
    case "building":
      return MAIN_PREVIEW_WORDS.updating;
    case "unknown":
      return MAIN_PREVIEW_WORDS.unknown;
    case "current":
      return read.sites === undefined
        ? MAIN_PREVIEW_WORDS.noAddress
        : MAIN_PREVIEW_WORDS.is(project);
  }
}

/** What stands before a Mate's own app, wherever its row is drawn. */
export function MateAppTile() {
  return (
    <LogoTile>
      <GlobeIcon />
    </LogoTile>
  );
}

/**
 * "<Mate>'s app" on its page: always the top card's row after its work, whatever its state. Behind
 * it offers Update, the dark press, beside its buttons; asked for services, what it asks stands
 * under its words with its presses; an Update that failed says why in red in its line's place.
 */
function MainPreviewRow({
  groupId,
  mateProjectId,
  read,
  update,
}: {
  readonly groupId: string;
  readonly mateProjectId: string;
  readonly read: MainPreviewRead;
  readonly update: MainPreviewUpdate;
}) {
  const project = useProjectName(groupId);
  const behind = read.standing === "behind" && read.update !== "no";
  const runs = read.standing !== "stopped" && read.standing !== "none" && read.sites !== undefined;
  return (
    <PageRow
      aria-busy={read.standing === "reading" ? "true" : undefined}
      below={
        read.standing === "needs" && read.services ? (
          <ServiceAsk projectId={mateProjectId} services={read.services} />
        ) : undefined
      }
      end={
        runs && read.sites !== undefined ? (
          <OpenApp
            of={MAIN_PREVIEW_WORDS.title(read.name)}
            parts={read.sites.changed}
            place={read.sites.place}
          />
        ) : undefined
      }
      fix={
        behind ? (
          <Button
            disabled={update.updating || read.update === "held"}
            onClick={update.update}
            size="sm"
            variant="primary"
          >
            {update.updating ? MAIN_PREVIEW_WORDS.updating : MAIN_PREVIEW_WORDS.update}
          </Button>
        ) : undefined
      }
      lead={<MateAppTile />}
      line={
        read.standing === "reading" ? (
          <Loading className="flex h-5 items-center" label="Reading" quiet shape="line" />
        ) : update.trouble !== null && !read.services ? (
          <span className="text-status-failed-text">{update.trouble}</span>
        ) : (
          <span className="inline-flex min-w-0 items-center gap-2">
            {standingMark(read)}
            {standingLine(read, project)}
          </span>
        )
      }
      title={
        read.name === "" ? (
          <Skeleton className="h-2.5 w-24" surface="card" />
        ) : (
          MAIN_PREVIEW_WORDS.title(read.name)
        )
      }
    />
  );
}

/**
 * "<Mate>’s work" on its page, the top card's row before its app: its Drafts and those in review
 * ("2 Drafts, 1 in review"); it opens what its tasks button opens.
 */
export function MateWorkRow({
  groupId,
  mateProjectId,
  name,
}: {
  readonly groupId: string;
  readonly mateProjectId: string;
  readonly name: string;
}) {
  const openTasks = useOpenMateTasks();
  const { read, drafts, review } = useMateTaskCounts(groupId, mateProjectId);
  const said = [
    drafts === 0 ? null : countWords(drafts, "Draft"),
    review === 0 ? null : `${String(review)} in review`,
  ].filter((part) => part !== null);
  return (
    <MateWorkRowView
      line={
        !read ? (
          <Loading className="flex h-5 items-center" label="Reading" quiet shape="line" />
        ) : said.length === 0 ? (
          MATE_WORK_WORDS.none
        ) : (
          said.join(", ")
        )
      }
      name={name}
      onPress={() => openTasks(mateProjectId)}
    />
  );
}

/** The work row as it is drawn: the Mate's name, what is open, and the press that opens it. */
export function MateWorkRowView({
  name,
  line,
  onPress,
}: {
  readonly name: string;
  readonly line: ReactNode;
  readonly onPress: () => void;
}) {
  return (
    <PageRow
      end={<RowOpens />}
      lead={
        <LogoTile>
          <SquareKanbanIcon />
        </LogoTile>
      }
      line={line}
      onPress={onPress}
      title={MATE_BAR_WORDS.work(name)}
    />
  );
}

const MATE_WORK_WORDS = { none: "Nothing open" } as const;
