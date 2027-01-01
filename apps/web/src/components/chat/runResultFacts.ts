import { changeUsesClock } from "@t3tools/client-runtime/zerops";
import { useNowMs } from "~/zerops/useNowMs";
import { useShownPages } from "../zerops/designs/app/shownPages";
import {
  chatDraftlessWork,
  type MateWorkLine,
  type ZeropsService,
} from "@t3tools/client-runtime/zerops";
import { NOT_READ_VAULT, VAULT_ASK_ACTIVITY_KIND, vaultAtom } from "@t3tools/client-runtime/data";
import { isPoolServiceType } from "@t3tools/client-runtime/zerops/topology";
import { crewPieceStands } from "@t3tools/client-runtime/zerops/crew/crewPieceStands";
import { crewAtWorkNow } from "@t3tools/client-runtime/zerops/crew/crewPulse";
import { crewRunRead } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import type { EnvironmentId, OrchestrationThreadActivity } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { createContext, useContext, useMemo } from "react";

import { crewOfThread } from "../../zerops/crew/crewTab";
import { useCrew } from "../../zerops/crew/useCrew";
import { useMateGroup } from "../../zerops/useMateGroup";
import { useMateWork } from "../../zerops/useMateWork";
import { useDetailDemand, useProjectServices } from "../../zerops/ZeropsAccountData";
import { useThreadDetail } from "../../state/entities";
import { formatShortTimestamp } from "../../timestampFormat";
import { useClientSettings } from "../../hooks/useSettings";
import { useMateOfEnvironment } from "../../zerops/accountEnvironments";
import { useHqAppMateWork } from "../../zerops/useZeropsMateNextStep";
import type { OutcomeModel } from "./conversation.logic";
import { runEffortFacts, runEffortWords, type ResultFacts } from "./runResult.logic";
import { TimelineRowCtx, type TimelineRowSharedState } from "./timelineContext";

function readRunResultFacts(input: {
  /** The Zerops project of the thread's environment: the Mate's. */
  readonly projectId: string | undefined;
  /** The application HQ places that Mate in (`mate.application`); none while unread. */
  readonly groupId: string | undefined;
  /** The Mate project's services; `undefined` while they are not read. */
  readonly services: ReadonlyArray<ZeropsService> | undefined;
  readonly changes: ResultFacts["changes"];
  readonly crew: {
    readonly environmentId: EnvironmentId;
    readonly crewId: string;
    readonly tasks: ReadonlyArray<{
      readonly id: string;
      readonly number: number;
      readonly state: string;
      readonly yours: boolean;
      readonly owner: string;
    }>;
  } | null;
}): ResultFacts {
  const { projectId, groupId, changes } = input;
  if (projectId === undefined) return {};
  return {
    mate: { projectId, groupId },
    ...(changes === undefined ? {} : { changes }),
    ...(input.services !== undefined
      ? {
          services: new Map(
            input.services.map((service: ZeropsService) => [
              service.name,
              {
                status: service.status,
                since: service.lastUpdate ?? null,
                versionAt: service.activeAppVersion?.created ?? null,
                pool: isPoolServiceType(service.base ?? ""),
              },
            ]),
          ),
        }
      : {}),
    ...(input.crew === null
      ? {}
      : {
          crew: {
            environmentId: input.crew.environmentId,
            crewId: input.crew.crewId,
            tasks: new Map(
              input.crew.tasks.map((task) => [
                task.number,
                { id: task.id, state: task.state, yours: task.yours, owner: task.owner },
              ]),
            ),
          },
        }),
  };
}

/**
 * The facts a run's result follows now, for the conversation it stands in.
 * Outside a conversation (a harness, a test) and outside a Zerops project it
 * knows nothing, and the rows stand as the run left them.
 */
const UNREAD_VAULT = Atom.make(NOT_READ_VAULT);

/**
 * The thread's asks for values as one string, so a change elsewhere in the thread draws nothing
 * here. Each keeps all `engineVaultAskFor` reads: its vault, so an ask for production never stands
 * for one of the Mate's own, and its answer, so an ask after an answered one is known as new.
 */
export const vaultAskRecordsKey = (detail: { readonly activities?: unknown } | null): string =>
  JSON.stringify(
    ((detail?.activities ?? []) as ReadonlyArray<OrchestrationThreadActivity>)
      .filter((activity) => activity.kind === VAULT_ASK_ACTIVITY_KIND)
      .map(({ kind, createdAt, payload }) => ({ kind, createdAt, payload })),
  );

/** The records back from their string, as `engineVaultAskFor` reads them. */
export const vaultAskRecords = (key: string): ReadonlyArray<OrchestrationThreadActivity> =>
  JSON.parse(key) as ReadonlyArray<OrchestrationThreadActivity>;

/**
 * Whose conversation the row stands in: its thread's environment's Mate, that Mate's Zerops
 * project, and the project (group) it belongs to — each undefined while unread.
 */
export function useRunMate() {
  // The row context is absent where a result is drawn on its own.
  const row = useContext(TimelineRowCtx) as TimelineRowSharedState | null;
  const environmentId = row?.threadRef?.environmentId ?? null;
  const projectId = useMateOfEnvironment(environmentId)?.projectId;
  return { row, environmentId, projectId, ...useMateGroup(projectId) };
}

/** The Mate's work in this conversation that no Draft holds yet, as HQ reports it (`chatDraftlessWork`). */
export function useChatDraftlessWork(
  projectId: string | undefined,
  threadId: string | undefined,
): ReadonlyArray<MateWorkLine> {
  const { groupId } = useMateGroup(projectId);
  const lines = useHqAppMateWork(groupId)[projectId ?? ""]?.work.lines;
  return useMemo(
    () => (threadId === undefined ? NO_LINES : chatDraftlessWork(lines, threadId)),
    [lines, threadId],
  );
}

const NO_LINES: ReadonlyArray<MateWorkLine> = [];

/**
 * What a run's result read outside the run, handed in where nothing can be read: a design harness
 * walks a change's card through its states from made-up facts. Null in the app.
 */
export const HandedResultFactsContext = createContext<ResultFacts | null>(null);

export function useRunResultFacts(outcome: OutcomeModel | null | undefined): ResultFacts {
  const handed = useContext(HandedResultFactsContext);
  const { row, environmentId, projectId, groupId } = useRunMate();
  const services = useProjectServices(projectId).services;
  const cards = outcome?.cards;
  const shown = useMemo(() => (cards ?? []).map(({ number }) => number), [cards]);
  const changes = useChangeFacts(groupId, projectId, shown);
  // The crew's feed only for a run that worked a crew task: the crew of the crewmate's conversation.
  const crew = useCrew(
    (outcome?.crewTask ?? null) === null ? null : environmentId,
    crewOfThread(row?.threadRef?.threadId ?? "") ?? "",
  );
  const { snapshot, view, current, relayed } = crew;
  const tasks = useMemo(() => {
    if (snapshot === null) return undefined;
    const by = {
      needs: snapshot.attention,
      run: crewRunRead(snapshot),
      working: crewAtWorkNow({ snapshot, view, current, relayed }),
    };
    return snapshot.board.tasks.map((task) => ({
      ...task,
      yours: crewPieceStands(task, by) === "review",
    }));
  }, [current, relayed, snapshot, view]);
  const crewId = snapshot?.crewId;
  // The asks' records and the vault only for a run that asked the person for a value.
  const asked = (outcome?.asks?.length ?? 0) > 0;
  const askProject = asked ? (projectId ?? null) : null;
  useDetailDemand("projectVariables", undefined, askProject);
  useDetailDemand("serviceVariable", undefined, askProject);
  useDetailDemand("process", "history", askProject);
  const vault = useAtomValue(askProject === null ? UNREAD_VAULT : vaultAtom(askProject));
  const askRecords = useThreadDetail(asked ? (row?.threadRef ?? null) : null, vaultAskRecordsKey);
  const asks = useMemo(
    () =>
      asked
        ? {
            activities: vaultAskRecords(askRecords),
            vault,
          }
        : undefined,
    [askRecords, asked, vault],
  );
  const read = useMemo(
    () => ({
      ...readRunResultFacts({
        projectId,
        groupId,
        services,
        changes,
        crew:
          environmentId === null || tasks === undefined || crewId === undefined
            ? null
            : { environmentId, crewId, tasks },
      }),
      ...(asks === undefined ? {} : { asks }),
    }),
    [asks, changes, crewId, environmentId, groupId, projectId, services, tasks],
  );
  return handed ?? read;
}

/** The Mate's changes a report draws (`useMateWork`), and the reader's clock. */
function useChangeFacts(
  groupId: string | undefined,
  projectId: string | undefined,
  asked: ReadonlyArray<number>,
): ResultFacts["changes"] {
  const reading = useMateWork(groupId, projectId, asked);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const now = useNowMs(reading?.changes.some(changeUsesClock) === true);
  return useMemo<ResultFacts["changes"]>(
    () =>
      groupId === undefined || reading === undefined
        ? undefined
        : { groupId, reading, now, clock: (at) => formatShortTimestamp(at, timestampFormat) },
    [groupId, reading, now, timestampFormat],
  );
}

const NO_EFFORT_FACTS: ReturnType<typeof runEffortFacts> = { facts: [], rest: [] };

/**
 * The run's effort for its worked line, in its parts: the facts its closed
 * line holds, the rest for its opened work's head, and all of it in words
 * (`runEffortFacts`, `runEffortWords`).
 */
export function useRunEffort(
  outcome: OutcomeModel | null | undefined,
): ReturnType<typeof runEffortFacts> & { readonly words: string | null } {
  const shown = useShownPages(outcome?.turnKey);
  return useMemo(
    () =>
      outcome === null || outcome === undefined
        ? { ...NO_EFFORT_FACTS, words: null }
        : { ...runEffortFacts(outcome, shown), words: runEffortWords(outcome, shown) },
    [outcome, shown],
  );
}
