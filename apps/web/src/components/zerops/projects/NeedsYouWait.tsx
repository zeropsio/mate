/**
 * A project card's Needs you row: one entry of Needs you's list (`needsYouList`), as the card draws
 * it, with the press its entry owes (`needsYouAct`). A change's press goes through HQ in place
 * (`useChangeAskPress`, the press its chat card makes), a task given to the viewer's Mate is taken
 * in place, a Mate's plan, question, reply or question to another Mate opens under the row to be
 * answered there, and every other press goes where its ask is met.
 */
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { useChangeAskPress } from "~/zerops/useChangeSheet";
import { useTaskMarkDone, useTaskReply } from "~/zerops/useTaskSession";
import { useAskMate } from "~/zerops/useAskMate";
import { useSendCard } from "~/zerops/useSendCard";
import { useAskMateToFix } from "~/zerops/fixRequest";
import { useMateRows } from "~/zerops/useMateRows";
import { rowAppId } from "~/zerops/mateRowFallback";
import { useTakeGiven } from "~/zerops/useTaskSourceSettings";
import { openCrewWait } from "~/zerops/waitingOpens";
import { useOpenReview } from "~/zerops/review";
import {
  isMateWait,
  needsYouAct,
  projectWaitLabel,
  type NeedsYouEntry,
  type WaitingItem,
  type WaitingMateItem,
} from "~/zerops/waiting.logic";
import { fixRequest, type NeedsYouAct } from "~/zerops/waitingKinds";

import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { Skeleton } from "../../ui/skeleton";
import { Spinner } from "../../ui/spinner";
import { Text } from "../../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { githubHoldLocation } from "../gitMirror.logic";
import { ProposalCardContainer } from "../proposal/ProposalCardContainer";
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
 * One wait on a card's ground: who wants it, a sentence, its one verb; a narrow card puts the verb
 * under the sentence. What it opens to stands under them.
 */
export function WaitRow({
  waitKey,
  face,
  text,
  verb,
  children,
}: {
  readonly waitKey: string;
  readonly face: ReactNode;
  readonly text: string;
  readonly verb: ReactNode;
  readonly children?: ReactNode;
}) {
  return (
    // A flat card in the list of them set in the callout's well (`Card`'s `lifting`).
    <Card data-zerops-wait={waitKey} size="rows" variant="lifting">
      <div className="grid grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-x-3 @max-[17rem]/waits:grid-cols-[24px_minmax(0,1fr)] @max-[17rem]/waits:items-start @max-[17rem]/waits:gap-y-1.5">
        <span
          aria-hidden="true"
          className="grid size-6 place-items-center rounded-control text-primary"
        >
          {face}
        </span>
        <span className="line-clamp-3 text-body leading-4.75">{text}</span>
        <span className="flex @max-[17rem]/waits:col-start-2">{verb}</span>
        {children}
      </div>
    </Card>
  );
}

/** What a wait says: its row's title and its change's number, or a hold's cause and its count. */
function waitWords(entry: NeedsYouEntry): string {
  if (entry.kind === "hold")
    return `${entry.hold.cause} · ${String(entry.items.length)} changes wait`;
  const { item, row } = entry;
  const number = row.mark?.number ?? changeNumber(item);
  return number === undefined || row.title.includes(`#${String(number)}`)
    ? row.title
    : `${row.title} #${String(number)}`;
}

/** A change's number, which it keeps at every stop, where the ask is a change's. */
const changeNumber = (item: WaitingItem): number | undefined =>
  item.kind === "work"
    ? item.change.number
    : isMateWait(item)
      ? item.mate.change?.number
      : undefined;

/** A Needs you entry as its project's card draws it, with its press and what that opens. */
export function NeedsYouWait({
  entry,
  openMate,
}: {
  readonly entry: NeedsYouEntry;
  readonly openMate: OpenMateIn;
}) {
  const act = needsYouAct(entry);
  const label = projectWaitLabel(entry);
  const word = entry.kind === "hold" ? entry.word : (entry.row.word ?? "");
  const go = useGoTo(openMate);
  const askMate = useAskMate();
  const [open, setOpen] = useState(false);
  const verb =
    act.press === "change" ? (
      <ChangeAskPress act={act} key={act.act} label={label} word={word} />
    ) : (
      <Button
        aria-expanded={act.press === "open" ? open : undefined}
        aria-label={label}
        onClick={(event) => {
          if (act.press === "open") setOpen(!open);
          else go(entry, event.currentTarget);
        }}
        size="sm"
        variant="secondary"
      >
        {word}
      </Button>
    );
  return (
    <WaitRow
      face={<CardWaitFace wait={entry} />}
      text={waitWords(entry)}
      verb={verb}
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
 * Where an ask is met when its press goes there (`needsYouAct`'s `go` and `take`), the one place
 * every press lands: the change's sheet, the release at its version, the Board's task, the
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

/**
 * A change's press (`useChangeAskPress`, the press its chat card and the tasks panel make). Before
 * it is pressed it reads nothing: pressed, it mounts the press and sends it once.
 */
function ChangeAskPress({
  act,
  word,
  label,
}: {
  readonly act: Extract<NeedsYouAct, { readonly press: "change" }>;
  readonly word: string;
  readonly label: string;
}) {
  const [pressed, setPressed] = useState(false);
  if (!pressed)
    return (
      <Button aria-label={label} onClick={() => setPressed(true)} size="sm" variant="secondary">
        {word}
      </Button>
    );
  return <ArmedChangePress act={act} label={label} word={word} />;
}

function ArmedChangePress({
  act,
  word,
  label,
}: {
  readonly act: Extract<NeedsYouAct, { readonly press: "change" }>;
  readonly word: string;
  readonly label: string;
}) {
  const press = useChangeAskPress({ appId: act.appId, number: act.number }, act.act);
  const sent = useRef(false);
  const { press: send } = press;
  // Sent once, as it mounts: the press that armed it.
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    send();
  }, [send]);
  if (press.pending || (press.held === undefined && press.said === undefined))
    return (
      <Text
        className="flex h-7 items-center gap-1.5 px-2"
        render={<span />}
        role="status"
        variant="remark"
      >
        <Spinner aria-hidden="true" size="xs" tone="busy" />
        {word}
      </Text>
    );
  const button = (
    <Button
      aria-disabled={press.held === undefined ? undefined : true}
      aria-label={label}
      onClick={press.press}
      size="sm"
      variant="secondary"
    >
      {word}
    </Button>
  );
  // Why it did not go, or cannot: HQ's words, under the pointer as the tasks panel's press says them.
  return (
    <Tooltip>
      <TooltipTrigger render={button} />
      <TooltipPopup>{press.held ?? press.said}</TooltipPopup>
    </Tooltip>
  );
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
      {mate.text === undefined ? null : (
        <Text render={<p />} variant="description">
          {mate.text}
        </Text>
      )}
      <div className="flex flex-wrap gap-1.5">
        <CardMateWrite
          environmentId={mate.environmentId}
          lift={{ kind: item.kind === "plan" ? "plan" : "question" }}
          name={mate.name}
          onAsk={(text) => askMate(mate.projectId, text, { threadId: mate.threadId })}
          onFix={() => undefined}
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
