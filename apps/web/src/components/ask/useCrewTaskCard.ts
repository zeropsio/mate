/**
 * What a crew's task card reads beside its crew's run, answered once for every host that draws it:
 * who the card names — the task's Mate, its reader, its application and who reviews
 * (`useCrewTaskFrame`) — and, for a task a Mate gives the crew it has (a `crew-run` fence), the
 * offer of that crew: the proposal the card draws, the press that starts the task on what the card
 * picked, and what came of it (`useCrewRunOffer`). A card reads these and decides nothing.
 */
import type { CrewLineUpReader } from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import {
  type CrewMeter,
  type CrewSpend,
  crewMetered,
  crewShowsPlan,
  crewSpendOf,
} from "@t3tools/client-runtime/zerops/crew/crewMeter";
import { crewRunActive } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { crewStartOf } from "@t3tools/client-runtime/zerops/crew/crewValues";
import { CREW_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";
import { MATE_WORD } from "@t3tools/client-runtime/zerops/mateWord";
import type { ProcessMate, ProcessReader } from "@t3tools/client-runtime/zerops/work/processSteps";
import type { CrewRunDraftKey, CrewRunFrom, EnvironmentId } from "@t3tools/contracts";
import {
  CREW_BRIEF_FILE,
  CREW_HOME_FILE,
  parseCrewHome,
  renderCrewHome,
} from "@t3tools/shared/crewHome";
import { useMemo, useState } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { useServerConfigs } from "~/state/entities";
import { withBrief } from "~/zerops/crew/crewHome";
import { useCrewValues } from "~/zerops/crew/crewValues";
import { useCrew } from "~/zerops/crew/useCrew";
import { useCrewAccess } from "~/zerops/crew/useCrewAccess";
import {
  crewPressFailedWords,
  useCrewCommand,
  type UseCrewCommand,
} from "~/zerops/crew/useCrewCommand";
import { useProjectName } from "~/zerops/projectDoor";
import { useMateAppId } from "~/zerops/useTaskSession";
import { useZeropsMate } from "~/zerops/useZeropsMates";
import { crewProcessReader } from "../zerops/crew/CrewSetupProcess.logic";
import { useCrewReader, useCrewReviewer } from "../zerops/crew/useCrewReader";
import type { CrewDraftLine } from "./crewAsk.logic";
import { crewProposalSeats } from "./crewCard.logic";
import type { CrewProposal } from "./crewOnCard.logic";
import { type CrewRunAsk, crewRunBrief } from "./crewRunAsk.logic";

/** Who a crew's task card names beside its crew. */
export interface CrewTaskFrameRead {
  /** The Mate whose task it is: it opens the Draft once the crew's pieces are in. */
  readonly mate: ProcessMate;
  readonly reader: ProcessReader;
  /** The application's name, for the path's tips; empty until it is read. */
  readonly app: string;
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
  const [now] = useState(() => Date.now());
  const app = useProjectName(useMateAppId(environmentId)) ?? "";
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
      you,
    }),
    [app, environmentId, mate?.name, mate?.shape, mate?.tint, now, person, timestampFormat, you],
  );
}

/** Start's first step: the goal saved as the crew's brief, which each crewmate reads next. */
export const saveCrewGoal =
  (ask: Pick<CrewRunAsk, "goal">) =>
  async (commands: UseCrewCommand): Promise<boolean> => {
    const files = await commands.readFiles();
    if (files === null) return false;
    const definition = parseCrewHome("crew", files.files).definition;
    if (definition === undefined) return false;
    const brief = crewRunBrief(ask);
    const written = renderCrewHome(withBrief(definition, brief.title, brief.text)).filter(
      (file) => file.path === CREW_HOME_FILE || file.path === CREW_BRIEF_FILE,
    );
    if (!(await commands.writeFiles({ files: written }))) return false;
    return (await commands.send({ _tag: "briefSave", apply: "nextTurn" })) !== null;
  };

/** The Mate's standing crew offered for a task, and the press that starts the task on it. */
export interface CrewRunOffer {
  /** The crew as the card proposes it; `null` until its feed is read. */
  readonly proposal: CrewProposal | null;
  /** The press was taken and the crew has not named the card's run yet. */
  readonly pressed: boolean;
  /** Why the press did not take, until the next one. */
  readonly refused: string | null;
  /** The task in its goal's own first words. */
  readonly title: string;
  /** Saves the goal as the crew's brief and starts the crew on it, on the values the card holds. */
  readonly start: () => void;
}

export function useCrewRunOffer({
  environmentId,
  crewId,
  ask,
  from,
  draft,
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
  /** Where its work goes, as the card says it (`crewDraftLine`). */
  readonly where: CrewDraftLine | null;
}): CrewRunOffer {
  const whoLivesHere = useZeropsMate(environmentId);
  const mate = whoLivesHere.kind === "mate" ? whoLivesHere.mate : undefined;
  const { snapshot, view } = useCrew(environmentId, crewId);
  const commands = useCrewCommand(environmentId, mate?.tint, snapshot?.crewId ?? "");
  const access = useCrewAccess(environmentId, snapshot);
  const reviewer = useCrewReviewer(mate?.projectId);
  const [values, pickValues] = useCrewValues(environmentId, snapshot?.run ?? null);
  const providers = useServerConfigs().get(environmentId)?.providers;
  // The press taken, until the crew names this card's run; a refusal ends it and is said in place.
  const [pressed, setPressed] = useState<{ readonly refused: string | null } | null>(null);
  // The crew's logins, once its feed is read: until then its spend is offered as it would be unread.
  const logins = snapshot === null ? undefined : snapshot.crewmates.map((row) => row.login.id);
  const meter: CrewMeter = logins === undefined ? "unknown" : crewMetered(logins, providers);
  const spend: CrewSpend =
    logins === undefined ? { kind: "pick" } : crewSpendOf(meter, logins, providers);
  const hasLead = snapshot?.crewmates.some((crewmate) => crewmate.kind === "lead") === true;
  const brief = crewRunBrief(ask);
  const start = async () => {
    setPressed({ refused: null });
    const started =
      (await saveCrewGoal(ask)(commands)) &&
      (await commands.send({
        ...crewStartOf(values, { hasLead, spend, showsPlan: crewShowsPlan(meter) }),
        ask: ask.key,
        from,
        ...(draft === undefined ? {} : { draft }),
        // The lead is told to plan it as the run begins: now, or once the crew at work is done.
        goal: brief.title,
      })) !== null;
    if (!started) setPressed({ refused: crewPressFailedWords(commands.lastFailure()) });
  };
  const closed = where?.closed === true;
  const proposal: CrewProposal | null =
    snapshot === null
      ? null
      : {
          name: snapshot.crew?.name ?? "",
          kind: "use",
          atWork: crewRunActive(snapshot.run ?? null),
          seats: crewProposalSeats({
            standing: {
              crewmates: snapshot.crewmates,
              working: new Set(
                view === null
                  ? []
                  : view.crewmates.flatMap((row) => (row.working ? [row.crewmate.handle] : [])),
              ),
            },
            members: [],
            mateTint: mate?.tint,
            mateHas: new Set(),
          }),
          you: reviewer,
          jobs: null,
          limits: { values, spend, onPick: pickValues },
          held: closed ? (where?.words ?? null) : hasLead ? null : CREW_WORDS.giveOff,
          where: closed ? null : (where?.words ?? null),
          missing: [],
          signIns: [],
          mateName: mate?.name ?? MATE_WORD,
          acts: !access.reading && access.reach({ kind: "crew" }) === null,
        };
  return {
    proposal,
    pressed: pressed !== null && pressed.refused === null,
    refused: pressed?.refused ?? null,
    title: brief.title,
    start: () => void start(),
  };
}
