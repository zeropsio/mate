/**
 * A project's Automation on its page, under the Mates people talk to: what feeds it, what is left
 * to spend and the Mates that take the tasks, in one card. Its first row is the way to its own page
 * (`AutomationPage`) and says the one thing that stops it, with the press that mends it where one
 * dialog does. With nothing set up it is a dashed row, as tall, that offers to.
 */
import { Link } from "@tanstack/react-router";
import { PlusIcon } from "lucide-react";
import { Suspense, useState, type ReactNode } from "react";

import { PageRow, PageRows, RowOpens } from "~/components/settingsNext/pageRows";
import { automationLocation } from "~/components/settingsNext/settingsNext.logic";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Dot } from "~/components/ui/dot";
import { Meter } from "~/components/ui/meter";
import { Section } from "~/components/ui/section";
import { Text } from "~/components/ui/text";
import { appLazy } from "~/lib/appChunks";
import { cn } from "~/lib/utils";

import { AUTOMATION_TITLE, AutomationHelp } from "../project/projectHelp";
import { AUTOMATION_WORDS } from "./automationWords";
import { feedsOf, troubleSaid, type Feed } from "./automationSection.logic";
import { EmptyFaces, EmptySources, SourceMark } from "./marks";
import { useProjectAutomation, type ProjectAutomationRead } from "./useProjectAutomation";

/** Its code comes with its press: the page's opening never loads it. */
const NewBoardTaskDialog = appLazy(() =>
  import("../projectAutomation/NewBoardTask").then((module) => ({
    default: module.NewBoardTaskDialog,
  })),
);

export function AutomationSection({
  groupId,
  children,
}: {
  readonly groupId: string;
  /** The automated Mates' rows. */
  readonly children: ReactNode;
}) {
  const automation = useProjectAutomation(groupId);
  return (
    <Section
      data-zerops-surface="project-automation-section"
      help={<AutomationHelp />}
      title={AUTOMATION_TITLE}
    >
      {automation.standing.kind === "none" ? (
        <NothingSetUp admin={automation.sources.admin} groupId={groupId} />
      ) : (
        <PageRows aria-label={AUTOMATION_TITLE}>
          <AutomationBand automation={automation} groupId={groupId} />
          {children}
        </PageRows>
      )}
    </Section>
  );
}

/** Nothing of it is there: what it would be, and, for who may, the way to set it up. */
function NothingSetUp({ groupId, admin }: { readonly groupId: string; readonly admin: boolean }) {
  return (
    <Card variant="slot">
      <PageRow
        end={
          admin ? (
            <Button
              render={<Link {...automationLocation(groupId)} />}
              size="sm"
              variant="secondary"
            >
              Set up
            </Button>
          ) : (
            <Text variant="note">An Owner or Admin sets it up</Text>
          )
        }
        title={
          <span className="flex min-w-0 items-center gap-4">
            <span className="flex flex-none items-center gap-2 max-sm:hidden">
              <EmptySources leads />
              <EmptyFaces />
            </span>
            <Text className="min-w-0" variant="description">
              Mates that take GitHub issues, Slack requests and schedules by themselves
            </Text>
          </span>
        }
      />
    </Card>
  );
}

/** Its first row: the whole row opens its page. */
function AutomationBand({
  groupId,
  automation,
}: {
  readonly groupId: string;
  readonly automation: ProjectAutomationRead;
}) {
  const feeds = feedsOf(automation.sources.rows, automation.waiting);
  return (
    <div className="bg-foreground/4 first:rounded-t-card last:rounded-b-card">
      <PageRow
        end={
          <>
            <BandEnd automation={automation} groupId={groupId} />
            <RowOpens />
          </>
        }
        render={<Link {...automationLocation(groupId)} />}
        title={
          <span className="flex min-w-0 items-center gap-3 overflow-hidden">
            <span className="flex-none text-muted-foreground max-sm:sr-only">
              {AUTOMATION_WORDS.tasksFrom}
            </span>
            {feeds.map((feed) => (
              <FeedSaid feed={feed} key={feed.key} />
            ))}
            {/* The Board alone feeds it: what else could, and that its page adds it. */}
            {feeds.length > 1 || !automation.sources.admin || automation.sources.reading ? null : (
              <span className="flex min-w-0 items-center gap-3">
                <span className="flex flex-none max-sm:hidden">
                  <EmptySources />
                </span>
                <span className="min-w-0 truncate font-medium text-primary">Add a source</span>
              </span>
            )}
          </span>
        }
      />
    </div>
  );
}

/** One thing that feeds it: its mark, its name, what waits there. On a phone its mark alone. */
function FeedSaid({ feed }: { readonly feed: Feed }) {
  return (
    <span
      className={cn(
        "flex min-w-0 items-center gap-1.5",
        feed.kind === "board" && "flex-none",
        feed.disconnected && "text-status-attention-text",
      )}
    >
      <SourceMark
        className={cn(
          "size-4 flex-none",
          feed.disconnected ? "text-status-attention-text" : "text-muted-foreground",
        )}
        kind={feed.kind}
      />
      <span className="min-w-0 truncate max-sm:sr-only">{feed.name}</span>
      {feed.label === undefined ? null : (
        <span className="flex flex-none max-md:hidden">
          <Badge>{feed.label}</Badge>
        </span>
      )}
      {feed.waiting === 0 ? null : (
        <Badge aria-label={`${String(feed.waiting)} waiting`} count>
          {feed.waiting}
        </Badge>
      )}
    </span>
  );
}

/** What stops it, with the press that mends it; its first task; else what is left this month. */
function BandEnd({
  groupId,
  automation: { standing, month, sources, addMates, setKey, mayPut },
}: {
  readonly groupId: string;
  readonly automation: ProjectAutomationRead;
}) {
  if (standing.kind === "none") return null;
  const { trouble } = standing;
  if (trouble !== null) {
    const said = troubleSaid(trouble, sources.admin);
    return (
      <>
        <span
          className={cn(
            "flex items-center gap-2 text-line",
            said.tone === "danger" && "font-medium text-status-failed-text",
            said.tone === "warning" && "font-medium text-status-attention-text",
            said.tone === "neutral" && "text-muted-foreground",
          )}
        >
          {trouble.kind === "budget" ? (
            <Meter className="w-14 max-sm:hidden" tone="danger" value={1} />
          ) : said.tone === "neutral" ? null : (
            <Dot tone={said.tone} />
          )}
          {said.words}
        </span>
        {said.press === undefined ? null : (
          <Button
            onClick={trouble.kind === "key" ? setKey : addMates}
            size="sm"
            variant="secondary"
          >
            {said.press}
          </Button>
        )}
      </>
    );
  }
  if (standing.unused) return <FirstTask groupId={groupId} mayPut={mayPut} />;
  return month === null || month.left === null ? null : (
    <span className="flex items-center gap-2">
      <Meter className="w-14 max-sm:hidden" tone="primary" value={month.share ?? 0} />
      <Text variant="remark">{month.left} left</Text>
    </span>
  );
}

/** All is there and no task ever came: the Board's New task, for who may put one there. */
function FirstTask({
  groupId,
  mayPut,
}: {
  readonly groupId: string;
  readonly mayPut: boolean | undefined;
}) {
  // Asked for once, its dialog stays, so its draft does.
  const [asked, setAsked] = useState<"never" | "open" | "shut">("never");
  return (
    <>
      {mayPut === true ? (
        <Button onClick={() => setAsked("open")} size="sm" variant="secondary">
          <PlusIcon aria-hidden="true" />
          New task
        </Button>
      ) : null}
      {asked === "never" ? null : (
        <Suspense>
          <NewBoardTaskDialog
            appId={groupId}
            mayPut={mayPut}
            onOpenChange={(open) => setAsked(open ? "open" : "shut")}
            open={asked === "open"}
          />
        </Suspense>
      )}
    </>
  );
}
