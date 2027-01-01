/**
 * A project card's Needs you row: one entry of Needs you's list (`needsYouList`), as the card draws
 * it, with the press its entry owes (`needsYouAct`): a Mate's plan, question, reply or question to
 * another Mate opens under the row to be answered there, and every other press goes where its ask
 * is met (`useGoTo`), a change's to its sheet, where it is read before it is accepted or merged.
 * Somebody's ask for a release or a merge is answered on its row too: Not now beside the press that
 * reads it; a handed-over Mate's old key is deleted there, a GitHub account Mate was added on
 * accepted, and a suspended GitHub app resumed.
 */
import { useServiceAnswers } from "../ServiceAnswers";
import { useNavigate } from "@tanstack/react-router";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";

import { appLazy } from "~/lib/appChunks";
import { MediaAskWait, PicturesKeyWait, VoiceKeyWait } from "~/components/voice/VoiceWaits";
import { organizationVoiceLink } from "~/components/voice/voicePlaces";
import { useVoicePresses, useVoiceStanding } from "~/zerops/voice/useVoice";
import { mediaNotNowWord } from "~/zerops/made/madeStanding";
import { useOrganizationVoice, useVoiceOrganization } from "~/zerops/voice/useVoicePages";
import { waitingWords } from "@t3tools/client-runtime/data";
import { useInstallationAction } from "~/zerops/useInstallationAccept";
import { useOldKeyDelete } from "~/zerops/useOldKeyDelete";
import { useOperationContinue } from "~/zerops/useOperationContinue";
import { useTaskMarkDone, useTaskReply } from "~/zerops/useTaskSession";
import { useAskMate } from "~/zerops/useAskMate";
import { useSendCard } from "~/zerops/useSendCard";
import { useAskMateToFix } from "~/zerops/fixRequest";
import { useTakeGiven } from "~/zerops/useTaskSourceSettings";
import { openCrewWait } from "~/zerops/waitingOpens";
import { useOpenReview } from "~/zerops/review";
import { useMergeNotNow, useReleaseNotNow, type ReleaseAskAct } from "~/zerops/useReleaseAsk";
import {
  isMateWait,
  mergeAskedOf,
  needsYouAct,
  needsYouWords,
  projectWaitLabel,
  type NeedsYouEntry,
  type WaitingMateItem,
  type WaitingOperation,
  type WaitingReleaseAsk,
} from "~/zerops/waiting.logic";
import {
  fixRequest,
  readAccessLocation,
  resumableInstallation,
  type NeedsYouAct,
} from "~/zerops/waitingKinds";

import { showProposalInConversation } from "../../ask/askPress";
import { Button } from "../../ui/button";
import { Failure } from "../../ui/failure";
import { Spinner } from "../../ui/spinner";
import { Text } from "../../ui/text";
import { githubConnectionLocation, githubHoldLocation } from "../gitMirror.logic";
import { namesOriginReturn } from "../github/githubReturn";
import { ActButton, ActSaid } from "../AskPeople";
import { ReleaseAhead } from "~/zerops/useReleaseServicePlan";
import { CardWaitFace } from "./CardWaitFace";
import { OpenConversation } from "./OpenConversation";
import { WaitRow } from "./WaitRow";

// What a row opens to draws Markdown and the editor, which no first screen needs: a plain import
// here puts them in the start-up script, and the build refuses it (`scripts/startupScript.ts`).
const MateAnswer = appLazy(() =>
  import("./NeedsYouAnswer").then((module) => ({ default: module.MateAnswer })),
);
const ProposalCard = appLazy(() =>
  import("../proposal/ProposalCardContainer").then((module) => ({
    default: module.ProposalCardContainer,
  })),
);

/** Opens a Mate's conversation by its project; `then` once it is known, as a crew's wait opens. */
export type OpenMateIn = (
  projectId: string,
  then?: (thread: Parameters<typeof openCrewWait>[0]) => void,
) => void;

/** Starts a Mate's hand-over by its project; where none is offered it opens the Mate, which says why. */
export type HandOverMate = (projectId: string) => void;

/** Opens a Mate's conversation, aimed or with words in its composer (`useAskMate`). */
type AskMateIn = (
  projectId: string,
  words: string,
  options: {
    readonly send?: boolean;
    readonly threadId?: string | undefined;
    readonly environmentId?: string | undefined;
  },
) => void;

/** The conversation a wait stands in, whichever of its Mate's that is, opened with nothing written. */
const conversationAsking = ({ environmentId, threadId }: WaitingMateItem["mate"]) => ({
  send: false,
  threadId,
  environmentId,
});

/** A Needs you entry as its project's card draws it, with its press and what that opens. */
export function NeedsYouWait({
  entry,
  openMate,
  handOver = openMate,
}: {
  readonly entry: NeedsYouEntry;
  readonly openMate: OpenMateIn;
  readonly handOver?: HandOverMate | undefined;
}) {
  const act = needsYouAct(entry);
  const askMate = useAskMate();
  const go = useGoTo(openMate, askMate, handOver);
  const [said, setSaid] = useState<string>();
  const words = needsYouWords(entry, said);
  if (words !== said) setSaid(words);
  // Back from the trip to GitHub its question's card left for, the row stands open again.
  const [open, setOpen] = useState(
    () =>
      act.press === "open" &&
      act.body === "answer" &&
      entry.kind === "one" &&
      namesOriginReturn(entry.row.title),
  );
  if (entry.kind === "one" && entry.item.kind === "release-asked")
    return <ReleaseAskedWait asked={entry.item.asked} entry={entry} go={go} />;
  const merge = entry.kind === "one" ? mergeAskedOf(entry.item) : undefined;
  if (entry.kind === "one" && merge !== undefined)
    return <MergeAskedWait change={merge} entry={entry} go={go} />;
  if (entry.kind === "one" && entry.item.kind === "old-key")
    return <OldKeyWait entry={entry} oldKey={entry.item.oldKey} />;
  if (entry.kind === "one" && entry.item.kind === "services")
    return <ServicesWait entry={entry} item={entry.item} />;
  if (entry.kind === "one" && entry.item.kind === "operation")
    return <OperationWait entry={entry} operation={entry.item.operation} />;
  if (entry.kind === "one" && entry.item.kind === "installation" && !entry.item.unclear)
    return (
      <InstallationWait
        entry={entry}
        installationId={entry.item.installationId}
        verb="github-accept"
      />
    );
  const resumable =
    entry.kind === "one" && entry.item.kind === "connection"
      ? resumableInstallation(entry.item)
      : undefined;
  if (entry.kind === "one" && resumable !== undefined)
    return <InstallationWait entry={entry} installationId={resumable} verb="github-resume" />;
  if (
    entry.kind === "one" &&
    (entry.item.kind === "voice-ask" || entry.item.kind === "pictures-ask")
  )
    return (
      <MediaAsked
        asksFor={entry.item.kind === "voice-ask" ? "voice" : "pictures"}
        entry={entry}
        names={entry.item.people.map(({ called }) => called)}
      />
    );
  if (entry.kind === "one" && entry.item.kind === "voice-key")
    return <VoiceKeyBroken entry={entry} need={entry.item.need} />;
  if (entry.kind === "one" && entry.item.kind === "pictures-key")
    return <PicturesKeyBroken entry={entry} need={entry.item.need} />;
  return (
    <WaitRow
      face={<CardWaitFace wait={entry} />}
      text={words}
      whole={
        entry.kind === "one" &&
        (entry.item.kind === "connection" || entry.item.kind === "installation")
      }
      verb={
        <Button
          aria-expanded={act.press === "open" ? open : undefined}
          aria-label={projectWaitLabel(entry)}
          disabled={
            entry.kind === "one" &&
            entry.item.kind === "read-access" &&
            readAccessLocation(entry.item) === undefined
          }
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
        <OpenedInView>
          <WaitBody act={act} askMate={askMate} item={entry.item} />
        </OpenedInView>
      ) : null}
    </WaitRow>
  );
}

const OWN_MOVES = ["wheel", "touchmove", "keydown", "pointerdown"] as const;

/**
 * What a row opened to, under it. The card scrolls inside itself, so what opened at its foot is
 * brought into view as it is read in, until the person scrolls, presses or types.
 */
function OpenedInView({ children }: { readonly children: ReactNode }) {
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = body.current;
    if (element === null) return;
    const observer = new ResizeObserver(() => element.scrollIntoView({ block: "nearest" }));
    const stop = () => observer.disconnect();
    observer.observe(element);
    for (const move of OWN_MOVES) window.addEventListener(move, stop, { passive: true });
    return () => {
      stop();
      for (const move of OWN_MOVES) window.removeEventListener(move, stop);
    };
  }, []);
  return (
    <div className="col-span-full grid scroll-mb-8 gap-3 pt-2" ref={body}>
      {children}
    </div>
  );
}

/** Somebody asks the viewer to merge a change: its press opens it, and Not now answers them. */
function MergeAskedWait({
  entry,
  change,
  go,
}: {
  readonly entry: AskedEntry;
  readonly change: NonNullable<ReturnType<typeof mergeAskedOf>>;
  readonly go: ReturnType<typeof useGoTo>;
}) {
  const notNow = useMergeNotNow(change.groupId, change.number, change.decline?.basis);
  return <AskedWait entry={entry} go={go} notNow={notNow} />;
}

/** Somebody asks the viewer for a release: Not now answers everybody the row stands for at once. */
function ReleaseAskedWait({
  entry,
  asked,
  go,
}: {
  readonly entry: AskedEntry;
  readonly asked: WaitingReleaseAsk;
  readonly go: ReturnType<typeof useGoTo>;
}) {
  const notNow = useReleaseNotNow(asked.groupId, asked.requests);
  return (
    <>
      <ReleaseAhead groupId={asked.groupId} />
      <AskedWait entry={entry} go={go} notNow={notNow} />
    </>
  );
}

type AskedEntry = Extract<NeedsYouEntry, { readonly kind: "one" }>;

/** What a person asks the viewer for by name: the press that reads it, Not now, HQ's refusal under both. */
function AskedWait({
  entry,
  notNow,
  go,
}: {
  readonly entry: AskedEntry;
  readonly notNow: ReleaseAskAct | undefined;
  readonly go: ReturnType<typeof useGoTo>;
}) {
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

/** A handed-over Mate's old key, deleted in place; HQ's refusal is said under the press. */
function OldKeyWait({
  entry,
  oldKey,
}: {
  readonly entry: Extract<NeedsYouEntry, { readonly kind: "one" }>;
  readonly oldKey: Parameters<typeof useOldKeyDelete>[0];
}) {
  const presses = useOldKeyDelete(oldKey, entry.row.word ?? undefined);
  const press = presses.continue;
  const said = presses.failure !== null || presses.line !== null;
  return (
    <WaitRow
      face={<CardWaitFace wait={entry} />}
      text={entry.row.title}
      verb={
        <Button
          aria-busy={press?.busy || undefined}
          aria-label={projectWaitLabel(entry)}
          disabled={press === undefined || press.held}
          onClick={press?.press}
          size="sm"
          variant="secondary"
        >
          {press?.word ?? entry.row.word}
        </Button>
      }
      waitKey={entry.key}
      whole
    >
      {said ? (
        <div className="col-start-2 grid gap-1.5">
          {presses.failure === null ? null : <Failure cause={presses.failure} size="line" />}
          {presses.line === null ? null : (
            <Text render={<p />} variant="remark">
              {presses.line}
            </Text>
          )}
        </div>
      ) : null}
    </WaitRow>
  );
}

function ServicesWait({
  entry,
  item,
}: {
  readonly entry: AskedEntry;
  readonly item: Extract<WaitingMateItem, { kind: "services" }>;
}) {
  const { presses, reason } = useServiceAnswers(item.mate.projectId, item.services);
  return (
    <WaitRow
      face={<CardWaitFace wait={entry} />}
      text={entry.row.title}
      verb={presses}
      waitKey={entry.key}
      whole
      stacked
    >
      <div className="col-start-2 grid gap-1.5">{reason}</div>
    </WaitRow>
  );
}

/** The viewer's own operation that stopped: why it waits under its name, its Continue in place. */
function OperationWait({
  entry,
  operation,
}: {
  readonly entry: AskedEntry;
  readonly operation: WaitingOperation;
}) {
  const presses = useOperationContinue(operation, entry.row.word ?? undefined);
  const press = presses.continue;
  return (
    <WaitRow
      face={<CardWaitFace wait={entry} />}
      text={entry.row.title}
      verb={
        <Button
          aria-busy={press?.busy || undefined}
          aria-label={projectWaitLabel(entry)}
          disabled={press === undefined || press.held}
          onClick={press?.press}
          size="sm"
          variant="secondary"
        >
          {press?.word ?? entry.row.word}
        </Button>
      }
      waitKey={entry.key}
      whole
    >
      <div className="col-start-2 grid gap-1.5">
        <Text render={<p />} variant="remark">
          {waitingWords(operation.code).line}
        </Text>
        {presses.failure === null ? null : <Failure cause={presses.failure} size="line" />}
        {presses.line === null ? null : (
          <Text render={<p />} variant="remark">
            {presses.line}
          </Text>
        )}
      </div>
    </WaitRow>
  );
}

/** Who asks for voice or pictures: the page that turns it on for everyone, or Not now. */
function MediaAsked({
  asksFor,
  entry,
  names,
}: {
  readonly asksFor: "voice" | "pictures";
  readonly entry: AskedEntry;
  readonly names: ReadonlyArray<string>;
}) {
  const { notNow } = useVoicePresses();
  const asked = useOrganizationVoice();
  return (
    <MediaAskWait
      asksFor={asksFor}
      face={<CardWaitFace wait={entry} />}
      names={names}
      notNow={mediaNotNowWord(asksFor, asked)}
      onNotNow={notNow}
      organizationPage={organizationVoiceLink}
      waitKey={entry.key}
    />
  );
}

function VoiceKeyBroken({
  entry,
  need,
}: {
  readonly entry: AskedEntry;
  readonly need: "replace" | "raise-limit";
}) {
  const organization = useVoiceOrganization()?.name;
  const trouble = useVoiceStanding()?.standing.shared?.trouble;
  return (
    <VoiceKeyWait
      organization={organization ?? "Your organization"}
      organizationPage={organizationVoiceLink}
      trouble={trouble ?? { reason: need === "replace" ? "key-refused" : "no-credit" }}
      waitKey={entry.key}
    />
  );
}

function PicturesKeyBroken({
  entry,
  need,
}: {
  readonly entry: AskedEntry;
  readonly need: "replace" | "raise-limit";
}) {
  const organization = useVoiceOrganization()?.name;
  return (
    <PicturesKeyWait
      organization={organization ?? "Your organization"}
      organizationPage={organizationVoiceLink}
      reason={need === "replace" ? "key-refused" : "no-credit"}
      waitKey={entry.key}
    />
  );
}

/** A GitHub installation accepted or resumed in place; a refusal is said under the press. */
function InstallationWait({
  entry,
  installationId,
  verb,
}: {
  readonly entry: Extract<NeedsYouEntry, { readonly kind: "one" }>;
  readonly installationId: string;
  readonly verb: "github-accept" | "github-resume";
}) {
  const { working, busy, words, press } = useInstallationAction(installationId, verb);
  return (
    <WaitRow
      face={<CardWaitFace wait={entry} />}
      text={entry.row.title}
      verb={
        <Button
          aria-busy={working || undefined}
          aria-label={projectWaitLabel(entry)}
          disabled={busy}
          onClick={press}
          size="sm"
          variant="secondary"
        >
          {working ? (verb === "github-resume" ? "Resuming…" : "Accepting…") : entry.row.word}
        </Button>
      }
      waitKey={entry.key}
      whole
    >
      {words === null ? null : (
        <Text className="col-start-2" render={<p />} variant="remark">
          {words}
        </Text>
      )}
    </WaitRow>
  );
}

/**
 * Where an ask is met when its press goes there (`needsYouAct`'s `go`), the one place every press
 * lands: the change's sheet, the release at its version, the Board's task, the
 * crewmate on its Mate's Crew tab, the GitHub connection, a given task taken in place, a failed
 * Mate asked to fix it, the organization's key in Settings, a hand-over's dialog, else the
 * conversation that asks.
 */
function useGoTo(openMate: OpenMateIn, askMate: AskMateIn, handOver: HandOverMate) {
  const openReview = useOpenReview();
  const navigate = useNavigate();
  const askToFix = useAskMateToFix();
  const takeGiven = useTakeGiven();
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
      case "read-access": {
        const location = readAccessLocation(item);
        if (location !== undefined) void navigate(location);
        return;
      }
      case "release-asked":
        return openReview({ kind: "release", groupId: item.asked.groupId }, { from });
      case "work":
        return openReview(
          { kind: "change", groupId: item.change.groupId, number: item.change.number },
          { from },
        );
      case "old-key":
      case "services":
      case "operation":
        return;
      case "connection":
        return void navigate(githubConnectionLocation(item));
      case "installation":
      case "model-key":
        return void navigate({ to: "/settings/automation" });
      case "voice-ask":
      case "voice-key":
      case "pictures-ask":
      case "pictures-key":
        return void navigate({ to: "/settings/voice" });
      case "mate-key":
        return handOver(item.mate.projectId);
      case "asked":
      case "held":
        return openReview(
          { kind: "task", groupId: item.board.appId, taskId: item.board.taskId },
          { from },
        );
      case "task":
        return openReview(
          { kind: "task", groupId: item.task.appId, taskId: item.task.taskId },
          { from },
        );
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
        return takeGiven(given.appId, {
          taskId: given.taskId,
          title: given.title,
          mateProjectId: projectId,
          wordsMark: given.wordsMark,
        });
      }
      case "failed": {
        const request = fixRequest(item.mate);
        if (request === undefined) return openMate(item.mate.projectId);
        return askToFix(item.mate.projectId, request);
      }
      case "question":
      case "repo":
      case "schedule":
        return askMate(item.mate.projectId, "", conversationAsking(item.mate));
      case "proposal":
        showProposalInConversation(item.mate);
        return askMate(item.mate.projectId, "", conversationAsking(item.mate));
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
    case "answer": {
      const { name, projectId } = item.mate;
      const onOpen = () => askMate(projectId, "", conversationAsking(item.mate));
      return (
        <Suspense
          fallback={<OpenConversation onOpen={onOpen} reading={`Reading what ${name} asks`} />}
        >
          <MateAnswer item={item} onOpen={onOpen} />
        </Suspense>
      );
    }
    case "reply":
      return <ReplyBody askMate={askMate} item={item} />;
    case "send":
      return <SendBody askMate={askMate} item={item} />;
  }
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
  const wayOn = (reading: boolean) => (
    <OpenConversation
      onOpen={() => askMate(mate.projectId, "", conversationAsking(mate))}
      reading={reading ? `Reading ${mate.name}'s question` : undefined}
    />
  );
  if (card == null) return wayOn(card === undefined);
  return (
    <Suspense fallback={wayOn(true)}>
      <ProposalCard {...card} />
    </Suspense>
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
  const markDone = useTaskMarkDone(
    mate.boardTask?.appId ?? null,
    mate.boardTask?.taskId,
    mate.boardTask?.basis,
  );
  const reply = useTaskReply(mate.environmentId, mate.threadId);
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
          aria-busy={markDone.busy || undefined}
          disabled={markDone.press === null || markDone.busy}
          onClick={markDone.press ?? undefined}
          size="sm"
          variant="secondary"
        >
          {markDone.busy ? <Spinner aria-hidden="true" size="xs" tone="busy" /> : null}
          Mark done
        </Button>
        <Button
          onClick={() => askMate(mate.projectId, "", conversationAsking(mate))}
          size="sm"
          variant="ghost"
        >
          Write back
        </Button>
      </div>
      {markDone.failure === null ? null : <Failure cause={markDone.failure} size="line" />}
    </>
  );
}
