/**
 * A Mate's main preview (`mateMainPreviewOf`): its own running copy of everything merged, which it
 * builds each change on top of. Said where it appears: one plain line of what it is, how it stands
 * (Up to date, or Behind main with its Update), its tiles, or, its Mate stopped, that it is with the
 * Mate's Start for whoever its page offers it to, then one press to the Mate's work, the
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
import { MAIN_PREVIEW_WORDS } from "@t3tools/client-runtime/zerops/mainPreview";
import { mateStoppedWords } from "@t3tools/client-runtime/zerops/mateWord";
import { MATE_BAR_WORDS } from "@t3tools/client-runtime/zerops/mateBar";
import { ChevronRightIcon, SquareKanbanIcon } from "lucide-react";
import { Atom } from "effect/reactivity";
import { useContext, useMemo } from "react";

import { useServiceAnswers } from "../ServiceAnswers";
import { Spinner } from "~/components/ui/spinner";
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
import { useMainPreviewUpdate, type MainPreviewUpdate } from "~/zerops/useMainPreviewUpdate";

import { ChangeSiteTiles } from "../addresses/ChangeSiteTiles";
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
 * behind; nothing while a tile says it.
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
  if (read.standing === "current")
    return (
      <Text variant="meta">
        <Badge dot tone="success">
          {MAIN_PREVIEW_WORDS.current}
        </Badge>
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
 * Its Mate stopped (`matesStopped`): nothing of it runs, so it says so in its tiles' place, with the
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
      {/* What runs is said only where it does: a Mate main does not run on yet says that alone. */}
      {read.standing === "needs" && read.services ? (
        <ServiceAsk projectId={mateProjectId} services={read.services} />
      ) : read.unrun === undefined ? (
        <Text render={<p />} variant="description">
          {MAIN_PREVIEW_WORDS.is(read.name)}
        </Text>
      ) : null}
      {read.services || trouble === null ? null : <Failure cause={trouble} size="line" />}
      {read.standing === "stopped" ? (
        <MainPreviewStopped mateProjectId={mateProjectId} name={read.name} />
      ) : read.services && !read.sites ? null : read.standing === "none" ||
        read.sites === undefined ? (
        // Nothing merged, or it runs with no part a tile could open.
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
      <div className="flex min-h-6 min-w-0 flex-wrap items-center justify-between gap-3">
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
