/**
 * What a crew's task card reads beside its crew's run, answered once for every host that draws it:
 * who the card names — the task's Mate, its reader, its application and who reviews
 * (`useCrewTaskFrame`) — and, for a task a Mate gives the crew it has (a `crew-run` fence), the
 * offer of that crew: the proposal the card draws, the press that starts the task on what the card
 * picked, and what came of it (`useCrewRunOffer`). A card reads these and decides nothing.
 */
import type { CrewRunAsk } from "@t3tools/shared/agentCards";
import { useNowMs } from "~/zerops/useNowMs";
import type { CrewLineUpReader } from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import type { CrewTaskCardHold } from "@t3tools/client-runtime/zerops/crew/crews";
import { type CrewMeter, crewMetered } from "@t3tools/client-runtime/zerops/crew/crewMeter";
import { crewAtWorkNow } from "@t3tools/client-runtime/zerops/crew/crewPulse";
import {
  crewRunActive,
  crewStartOptions,
} from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { CREW_WORDS, crewAskRefused } from "@t3tools/client-runtime/zerops/crew/phrases";
import { MATE_WORD } from "@t3tools/client-runtime/zerops/mateWord";
import type { ProcessMate, ProcessReader } from "@t3tools/client-runtime/zerops/work/processSteps";
import type {
  CrewRunDraftKey,
  CrewRunFrom,
  EnvironmentId,
  ScopedThreadRef,
} from "@t3tools/contracts";
import {
  CREW_BRIEF_FILE,
  CREW_HOME_FILE,
  parseCrewHome,
  renderCrewHome,
} from "@t3tools/shared/crewHome";
import { use, useEffect, useEffectEvent, useMemo, useState } from "react";
import { create } from "zustand";

import { useClientSettings } from "~/hooks/useSettings";
import { useServerConfigs } from "~/state/entities";
import { withBrief } from "~/zerops/crew/crewHome";
import { openCrewView } from "~/zerops/crew/crewTab";
import { useCrewCardStart } from "~/zerops/crew/crewCardStart";
import { useCrew, useCrewAheadOf } from "~/zerops/crew/useCrew";
import { useCrewAccess } from "~/zerops/crew/useCrewAccess";
import {
  crewPressFailedWords,
  useCrewCommand,
  type UseCrewCommand,
} from "~/zerops/crew/useCrewCommand";
import { useProjectName } from "~/zerops/projectDoor";
import { useMateAppId } from "~/zerops/useTaskSession";
import { useMateWrite } from "~/zerops/useMateWrite";
import { useZeropsMate } from "~/zerops/useZeropsMates";
import { crewProcessReader } from "../zerops/crew/CrewSetupProcess.logic";
import { TimelineRowActivityCtx } from "../chat/timelineContext";
import { useCrewReader, useCrewReviewer } from "../zerops/crew/useCrewReader";
import type { CrewDraftLine } from "./crewAsk.logic";
import { crewProposalSeats } from "./crewCard.logic";
import type { CrewProposal } from "./crewOnCard.logic";
import { crewRunBrief } from "./crewRunAsk.logic";

/** Who a crew's task card names beside its crew. */
export interface CrewTaskFrameRead {
  /** The Mate whose task it is: it opens the Draft once the crew's pieces are in. */
  readonly mate: ProcessMate;
  readonly reader: ProcessReader;
  /** The application's name, for the path's tips; empty until it is read. */
  readonly app: string;
  /** The Mate's application, whose sheets the card opens; `null` while it is unread. */
  readonly appId: string | null;
  /** Who reviews while no crewmate does. */
  readonly you: CrewLineUpReader | null;
}

export function useCrewTaskFrame(environmentId: EnvironmentId): CrewTaskFrameRead {
  const whoLivesHere = useZeropsMate(environmentId);
  const mate = whoLivesHere.kind === "mate" ? whoLivesHere.mate : undefined;
  const person = useCrewReader();
  const you = useCrewReviewer(mate?.projectId);
  const timestampFormat = useClientSettings((s) => s.timestampFormat);
  // The moment the card is read at: it shows no wait of its own, so its first frame is enough.
  const now = useNowMs(false);
  const appId = useMateAppId(environmentId);
  const app = useProjectName(appId) ?? "";
  return useMemo(
    () => ({
      mate: {
        id: environmentId,
        name: mate?.name ?? MATE_WORD,
        tint: mate?.tint ?? "slate",
        shape: mate?.shape,
      },
      reader: crewProcessReader(person, now, timestampFormat),
      app,
      appId,
      you,
    }),
    [
      app,
      appId,
      environmentId,
      mate?.name,
      mate?.shape,
      mate?.tint,
      now,
      person,
      timestampFormat,
      you,
    ],
  );
}

/**
 * Where the task's work goes, as its card says it until its lead has a plan: as it was said when the
 * crew took it. A start's place is settled at the press, so a Draft that opens or merges while the
 * crew waits its turn or sets up adds no line to the card.
 */
export function useCrewWorkGoes(
  /** Nobody has the task yet: the card still says where it would go now. */
  offered: boolean,
  line: CrewDraftLine | null,
): string | null {
  const now = line === null || line.held ? null : line.words;
  const [said, setSaid] = useState(now);
  if (offered && said !== now) setSaid(now);
  return offered ? now : said;
}

/**
 * Start: the goal saved as the crew's brief, which each crewmate reads next, then `then` (the
 * start), one job of the Mate's.
 */
export const saveCrewGoal =
  (ask: Pick<CrewRunAsk, "goal">) =>
  async (
    commands: UseCrewCommand,
    then: Parameters<UseCrewCommand["sendAll"]>[0],
  ): Promise<boolean> => {
    const files = await commands.readFiles();
    if (files === null) return false;
    const definition = parseCrewHome("crew", files.files).definition;
    if (definition === undefined) return false;
    const brief = crewRunBrief(ask);
    const written = renderCrewHome(withBrief(definition, brief.title, brief.text)).filter(
      (file) => file.path === CREW_HOME_FILE || file.path === CREW_BRIEF_FILE,
    );
    return commands.writeFiles({ files: written }, [
      { _tag: "briefSave", apply: "nextTurn" },
      ...then,
    ]);
  };

/** The Mate's standing crew offered for a task, and the press that starts the task on it. */
export interface CrewRunOffer {
  /** The crew as the card proposes it; `null` until its feed is read. */
  readonly proposal: CrewProposal | null;
  /** The press is under way: the crew's record does not show it yet (`useCrewCardStart`). */
  readonly pressed: boolean;
  /** Why the press did not take, until the next one. */
  readonly refused: string | null;
  /** The task in its goal's own first words. */
  readonly title: string;
  /** Saves the goal as the crew's brief and starts the crew on it (`crewStartOptions`). */
  readonly start: () => void;
}

export function useCrewRunOffer({
  environmentId,
  crewId,
  ask,
  from,
  draft,
  hold,
  where,
}: {
  readonly environmentId: EnvironmentId;
  /** The crew the card is for, as its feed is read (`useCrewOfRunAsk`). */
  readonly crewId: string;
  readonly ask: CrewRunAsk;
  /** The card's conversation, which the run reports to (`crewRunFrom`). */
  readonly from: CrewRunFrom;
  /** The open Draft its run works in; none builds on main. */
  readonly draft: CrewRunDraftKey | undefined;
  /** What holds the card (`useCrewTaskCardHold`), which its press waits to see move on. */
  readonly hold: CrewTaskCardHold["kind"];
  /** Where its work goes, as the card says it (`crewDraftLine`). */
  readonly where: CrewDraftLine | null;
}): CrewRunOffer {
  const whoLivesHere = useZeropsMate(environmentId);
  const mate = whoLivesHere.kind === "mate" ? whoLivesHere.mate : undefined;
  const { snapshot, view, current, relayed = null } = useCrew(environmentId, crewId);
  const behind = useCrewAheadOf(environmentId, snapshot?.crewId ?? crewId);
  const commands = useCrewCommand(environmentId, mate?.tint, snapshot?.crewId ?? "");
  const access = useCrewAccess(environmentId, snapshot);
  const reviewer = useCrewReviewer(mate?.projectId);
  const providers = useServerConfigs().get(environmentId)?.providers;
  const act = useCrewCardStart(environmentId, ask.key, hold, snapshot);
  // Why the last press was refused, until the next one.
  const [refused, setRefused] = useState<string | null>(null);
  // The crew's logins, once its feed is read: until then its usage stop is set as it would be unread.
  const logins = snapshot === null ? undefined : snapshot.crewmates.map((row) => row.login.id);
  const meter: CrewMeter = logins === undefined ? "unknown" : crewMetered(logins, providers);
  const hasLead = snapshot?.crewmates.some((crewmate) => crewmate.kind === "lead") === true;
  const brief = crewRunBrief(ask);
  const mateName = mate?.name ?? MATE_WORD;
  const start = async () => {
    setRefused(null);
    const started = await act.press(() =>
      saveCrewGoal(ask)(commands, [
        {
          _tag: "start",
          ...crewStartOptions(meter, hasLead),
          ask: ask.key,
          from,
          ...(draft === undefined ? {} : { draft }),
          // The lead is told to plan it as the run begins: now, or once the crew at work is done.
          goal: brief.title,
        },
      ]),
    );
    if (!started) setRefused(crewPressFailedWords(commands.lastFailure()));
  };
  const held = where?.held === true ? where.words : null;
  const proposal: CrewProposal | null =
    snapshot === null
      ? null
      : {
          name: snapshot.crew?.name ?? "",
          kind: "use",
          atWork: crewRunActive(snapshot.run ?? null),
          behind,
          seats: crewProposalSeats({
            standing: {
              crewmates: snapshot.crewmates,
              working: crewAtWorkNow({ snapshot, view, current, relayed }),
            },
            members: [],
            mateTint: mate?.tint,
            providers: providers ?? [],
          }),
          you: reviewer,
          jobs: null,
          held:
            held !== null
              ? { words: held, edit: false }
              : hasLead
                ? null
                : { words: CREW_WORDS.giveOff, edit: true },
          where: held === null ? (where?.words ?? null) : null,
          missing: [],
          signIns: [],
          mateName,
          acts: !access.reading && access.reach({ kind: "crew" }) === null,
        };
  return {
    proposal,
    pressed: act.starting,
    refused,
    title: brief.title,
    start: () => void start(),
  };
}

/**
 * The task cards the person put off (Not now, or the Mate alone instead of the crew offered), by
 * Mate and card, while the page stays: each host of a card that offers a crew reads it.
 */
export const useCrewCardNotNow = create<{
  readonly put: ReadonlySet<string>;
  readonly putOff: (key: string) => void;
}>()((set) => ({
  put: new Set(),
  putOff: (key) => set((state) => ({ put: new Set(state.put).add(key) })),
}));

/** Edit crew on a card that offers a standing crew: that crew, as it stands, in the Crew tab. */
export const editStandingCrew = (threadRef: ScopedThreadRef, crewId: string): void =>
  openCrewView(threadRef, { kind: "crew", crew: crewId });

/**
 * Words a task's card sends its Mate in the card's conversation, as the person's own message: a
 * builder's copy to fix, the crew's last work to ship. One act with every write to that
 * conversation (`useMateWrite`): sending, its wait, and a send that did not go, said on the card
 * until the next. What was asked is under way (`asked`) until the Mate's turn on it is over, which
 * `onAnswered` hears.
 */
export function useCrewCardAsk(
  threadRef: ScopedThreadRef,
  mateName: string,
  onAnswered?: () => void,
): {
  readonly ask: (text: string) => void;
  readonly refused: string | null;
  readonly asked: boolean;
} {
  const write = useMateWrite(threadRef.environmentId, threadRef.threadId, mateName);
  // Pressed before its conversation was read: nothing went.
  const [unread, setUnread] = useState(false);
  const works = use(TimelineRowActivityCtx)?.isWorking === true;
  const [asked, setAsked] = useState<"sent" | "works" | null>(null);
  const { failure } = write.act.view;
  const over = asked !== null && (failure !== null || (asked === "works" && !works));
  if (asked === "sent" && works) setAsked("works");
  const answered = useEffectEvent(() => {
    setAsked(null);
    if (failure === null) onAnswered?.();
  });
  useEffect(() => {
    if (over) answered();
  }, [over]);
  return {
    refused: unread ? crewAskRefused(mateName) : failure,
    asked: asked !== null && !over,
    ask: (text) => {
      const sent = write.send(text);
      setUnread(!sent);
      setAsked(sent ? "sent" : null);
    },
  };
}
