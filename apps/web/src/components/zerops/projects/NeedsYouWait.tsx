/**
 * A project card's Needs you row: one entry of Needs you's list (`needsYouList`), as the card draws
 * it, with the press its entry owes (`needsYouAct`): a Mate's plan, question, reply or question to
 * another Mate opens under the row to be answered there, and every other press goes where its ask
 * is met (`useGoTo`), a change's to its sheet, where it is read before it is accepted or merged.
 * Somebody's ask for a release is answered on its row too: Not now beside the press that reads it.
 */
import { useNavigate } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";

import { cn } from "~/lib/utils";
import { useTaskMarkDone, useTaskReply } from "~/zerops/useTaskSession";
import { useAskMate } from "~/zerops/useAskMate";
import { useSendCard } from "~/zerops/useSendCard";
import { useAskMateToFix } from "~/zerops/fixRequest";
import { useMateRows } from "~/zerops/useMateRows";
import { rowAppId } from "~/zerops/mateRowFallback";
import { useTakeGiven } from "~/zerops/useTaskSourceSettings";
import { openCrewWait } from "~/zerops/waitingOpens";
import { useOpenReview } from "~/zerops/review";
import { useReleaseNotNow } from "~/zerops/useReleaseAsk";
import {
  isMateWait,
  needsYouAct,
  projectWaitLabel,
  type NeedsYouEntry,
  type WaitingMateItem,
  type WaitingReleaseAsk,
} from "~/zerops/waiting.logic";
import { fixRequest, type NeedsYouAct } from "~/zerops/waitingKinds";

import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { Skeleton } from "../../ui/skeleton";
import { Spinner } from "../../ui/spinner";
import { Text } from "../../ui/text";
import { githubHoldLocation } from "../gitMirror.logic";
import { ProposalCardContainer } from "../proposal/ProposalCardContainer";
import { ActButton, ActSaid } from "../review/ReleaseAsk";
import { CardMateWrite } from "./overviewSlots";
import { CardWaitFace } from "./CardWaitFace";

/** Opens a Mate's conversation by its project; `then` once it is known, as a crew's wait opens. */
export type OpenMateIn = (
  projectId: string,
  then?: (thread: Parameters<typeof openCrewWait>[0]) => void,
) => void;

/** Opens a Mate's conversation, aimed or with words in its composer (`useAskMate`). */
type AskMateIn = (
  projectId: string,
  words: string,
  options: { readonly send?: boolean; readonly threadId?: string | undefined },
) => void;

/**
 * One wait, a row on the card's own ground inside the callout: who wants it, a sentence, its one
 * verb; a narrow card puts the verb under the sentence, and `stacked` always does, for two presses
 * would leave the sentence no room beside them. What it opens to stands under them, its
 * sentence then whole.
 */
export function WaitRow({
  waitKey,
  face,
  text,
  verb,
  stacked = false,
  children,
}: {
  readonly waitKey: string;
  readonly face: ReactNode;
  readonly text: string;
  readonly verb: ReactNode;
  readonly stacked?: boolean;
  readonly children?: ReactNode;
}) {
  return (
    <Card data-zerops-wait={waitKey} size="rows" variant="flat">
      <div
        className={cn(
          "grid gap-x-2",
          stacked
            ? "grid-cols-[24px_minmax(0,1fr)] items-start gap-y-1.5"
            : "grid-cols-[24px_minmax(0,1fr)_auto] items-center @max-[17rem]/waits:grid-cols-[24px_minmax(0,1fr)] @max-[17rem]/waits:items-start @max-[17rem]/waits:gap-y-1.5",
        )}
      >
        <span
          aria-hidden="true"
          className="grid size-6 place-items-center rounded-control text-primary"
        >
          {face}
        </span>
        <span className={cn("text-body leading-4.75", children == null && "line-clamp-3")}>
          {text}
        </span>
        <span className={cn("flex", stacked ? "col-start-2" : "@max-[17rem]/waits:col-start-2")}>
          {verb}
        </span>
        {children}
      </div>
    </Card>
  );
}

/** A Needs you entry as its project's card draws it, with its press and what that opens. */
export function NeedsYouWait({
  entry,
  openMate,
}: {
  readonly entry: NeedsYouEntry;
  readonly openMate: OpenMateIn;
}) {
  const act = needsYouAct(entry);
  const go = useGoTo(openMate);
  const askMate = useAskMate();
  const [open, setOpen] = useState(false);
  if (entry.kind === "one" && entry.item.kind === "release-asked")
    return <ReleaseAskedWait asked={entry.item.asked} entry={entry} go={go} />;
  return (
    <WaitRow
      face={<CardWaitFace wait={entry} />}
      text={entry.kind === "hold" ? entry.title : entry.row.title}
      verb={
        <Button
          aria-expanded={act.press === "open" ? open : undefined}
          aria-label={projectWaitLabel(entry)}
          onClick={(event) => {
            if (act.press === "open") setOpen(!open);
            else go(entry, event.currentTarget);
          }}
          size="sm"
          variant="secondary"
        >
          {entry.kind === "hold" ? entry.word : entry.row.word}
        </Button>
      }
      waitKey={entry.key}
    >
      {open && act.press === "open" && entry.kind === "one" && isMateWait(entry.item) ? (
        <div className="col-span-full grid gap-3 pt-2">
          <WaitBody act={act} askMate={askMate} item={entry.item} />
        </div>
      ) : null}
    </WaitRow>
  );
}

/**
 * Somebody asks the viewer for a release: Review opens it, and Not now answers everybody the row
 * stands for at once. HQ's refusal is said under both.
 */
function ReleaseAskedWait({
  entry,
  asked,
  go,
}: {
  readonly entry: Extract<NeedsYouEntry, { readonly kind: "one" }>;
  readonly asked: WaitingReleaseAsk;
  readonly go: ReturnType<typeof useGoTo>;
}) {
  const notNow = useReleaseNotNow(asked.groupId, asked.requests);
  const said = notNow !== undefined && (notNow.view.failure !== null || notNow.view.line !== null);
  return (
    <WaitRow
      face={<CardWaitFace wait={entry} />}
      stacked
      text={entry.row.title}
      verb={
        <span className="flex flex-wrap gap-1.5">
          <Button
            aria-label={projectWaitLabel(entry)}
            onClick={(event) => go(entry, event.currentTarget)}
            size="sm"
            variant="secondary"
          >
            {entry.row.word}
          </Button>
          {notNow === undefined ? null : (
            <ActButton
              aria-label={`${notNow.view.word}: ${entry.row.title}`}
              onClick={notNow.onPress}
              size="sm"
              variant="outline"
              view={notNow.view}
            />
          )}
        </span>
      }
      waitKey={entry.key}
    >
      {notNow === undefined || !said ? null : (
        <div className="col-start-2 grid gap-1.5">
          <ActSaid view={notNow.view} />
        </div>
      )}
    </WaitRow>
  );
}

/**
 * Where an ask is met when its press goes there (`needsYouAct`'s `go`), the one place every press
 * lands: the change's sheet, the release at its version, the Board's task, the
 * crewmate on its Mate's Crew tab, the GitHub connection, a given task taken in place, a failed
 * Mate asked to fix it, else the conversation that asks.
 */
function useGoTo(openMate: OpenMateIn) {
  const openReview = useOpenReview();
  const navigate = useNavigate();
  const askToFix = useAskMateToFix();
  const takeGiven = useTakeGiven();
  const mateRows = useMateRows();
  return (entry: NeedsYouEntry, from: HTMLElement) => {
    if (entry.kind === "hold") {
      void navigate(githubHoldLocation(entry.groupId, entry.hold));
      return;
    }
    const { item } = entry;
    switch (item.kind) {
      case "release":
        return openReview(
          { kind: "release", groupId: item.release.groupId, tag: item.release.tag },
          { from },
        );
      case "release-asked":
        return openReview({ kind: "release", groupId: item.asked.groupId }, { from });
      case "work":
        return openReview(
          { kind: "change", groupId: item.change.groupId, number: item.change.number },
          { from },
        );
      case "asked":
      case "held":
        return openReview(
          { kind: "task", groupId: item.board.appId, taskId: item.board.taskId },
          { from },
        );
      case "task": {
        const { projectId, put, taskId } = item.task;
        const groupId = rowAppId(mateRows, projectId);
        // The viewer answers a task they put on the Board on its own card there.
        if (put === true && groupId !== undefined)
          return openReview({ kind: "task", groupId, taskId }, { from });
        return openMate(projectId);
      }
      case "crew":
        return openMate(item.crew.projectId, (thread) => openCrewWait(thread, item.crew));
      case "change": {
        const { change } = item.mate;
        if (change !== undefined && change.signIn !== true)
          return openReview(
            { kind: "change", groupId: change.groupId, number: change.number },
            { from },
          );
        return openMate(item.mate.projectId);
      }
      case "given": {
        const { given, projectId } = item.mate;
        // A stopped Mate starts, and a signed-out one signs in, on its own page.
        if (
          given === undefined ||
          given.stopped === true ||
          given.signIn === true ||
          takeGiven === null
        )
          return openMate(projectId);
        return takeGiven(given.appId, given.taskId, projectId);
      }
      case "failed": {
        const request = fixRequest(item.mate);
        if (request === undefined) return openMate(item.mate.projectId);
        return askToFix(item.mate.projectId, request);
      }
      case "question":
      case "plan":
      case "sign-in":
      case "replied":
      case "send":
        return openMate(item.mate.projectId);
    }
  };
}

/** What a press opens to under its row: a Mate's plan or question, its reply, its question to another Mate. */
function WaitBody({
  act,
  askMate,
  item,
}: {
  readonly act: Extract<NeedsYouAct, { readonly press: "open" }>;
  readonly askMate: AskMateIn;
  readonly item: WaitingMateItem;
}) {
  switch (act.body) {
    case "answer":
      return <MateAnswer askMate={askMate} item={item} />;
    case "reply":
      return <ReplyBody askMate={askMate} item={item} />;
    case "send":
      return <SendBody askMate={askMate} item={item} />;
  }
}

/** A Mate's plan or question, answered in place as its card answers it (`CardMateWrite`). */
function MateAnswer({
  askMate,
  item,
}: {
  readonly askMate: AskMateIn;
  readonly item: WaitingMateItem;
}) {
  const { mate } = item;
  return (
    <>
      {/* A question's words stand whole in the row above; a plan's, and what is asked where to
          start, only here. */}
      {mate.text === undefined ||
      (item.kind === "question" && mate.startQuestion !== true) ? null : (
        <Text render={<p />} variant="description">
          {mate.text}
        </Text>
      )}
      <div className="flex flex-wrap gap-1.5">
        <CardMateWrite
          environmentId={mate.environmentId}
          asks={item.kind === "plan" ? "plan" : "question"}
          name={mate.name}
          onAsk={(text) => askMate(mate.projectId, text, { threadId: mate.threadId })}
          onOpen={() => askMate(mate.projectId, "", { send: false, threadId: mate.threadId })}
          threadId={mate.threadId}
        />
      </div>
    </>
  );
}

/**
 * A Mate's question to another Mate: the card its conversation shows, with that card's Send
 * (`ProposalCardContainer`), and the way to its conversation while the card is read or where it
 * stands above what is read: a Mate that does not answer never leaves the row without a way on.
 */
function SendBody({
  askMate,
  item,
}: {
  readonly askMate: AskMateIn;
  readonly item: WaitingMateItem;
}) {
  const { mate } = item;
  const card = useSendCard(mate.environmentId, mate.threadId, mate.send?.proposalId);
  if (card != null) return <ProposalCardContainer {...card} />;
  return (
    <div className="flex flex-col items-start gap-1.5">
      {card === undefined && (
        <Skeleton
          aria-label={`Reading ${mate.name}'s question`}
          className="h-24 w-full"
          role="status"
        />
      )}
      <Button
        onClick={() => askMate(mate.projectId, "", { send: false, threadId: mate.threadId })}
        size="sm"
        variant="secondary"
      >
        Open its conversation
      </Button>
    </div>
  );
}

/** A Mate's reply to a task the viewer took: read first, then Mark done, or written back to. */
function ReplyBody({
  askMate,
  item,
}: {
  readonly askMate: AskMateIn;
  readonly item: WaitingMateItem;
}) {
  const { mate } = item;
  // Its Board is read while the reply is open: the offer of Mark done is the Board's.
  const markDone = useTaskMarkDone(mate.boardTask?.appId ?? null, mate.boardTask?.taskId);
  const reply = useTaskReply(mate.environmentId, mate.threadId);
  const [marking, setMarking] = useState(false);
  return (
    <>
      {/* The reply whole, scrolling inside the row past about twelve lines. */}
      <Text
        className="max-h-60 overflow-y-auto overscroll-y-contain whitespace-pre-line [scrollbar-width:thin]"
        render={<p />}
        variant="description"
      >
        {reply ?? mate.reply ?? `${mate.name} replied in its conversation.`}
      </Text>
      <div className="flex flex-wrap gap-1.5">
        <Button
          disabled={markDone === null || marking}
          onClick={() => {
            if (markDone === null) return;
            setMarking(true);
            void markDone();
          }}
          size="sm"
          variant="secondary"
        >
          {marking ? <Spinner aria-hidden="true" size="xs" tone="busy" /> : null}
          Mark done
        </Button>
        <Button
          onClick={() => askMate(mate.projectId, "", { send: false, threadId: mate.threadId })}
          size="sm"
          variant="ghost"
        >
          Write back
        </Button>
      </div>
    </>
  );
}
