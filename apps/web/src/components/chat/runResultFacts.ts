/**
 * The facts a run's result follows from outside the run: where its Mate's
 * change stands on the forge, what the platform says of its Mate's services,
 * and where its crew's tasks are — read from the thread's environment: its
 * Zerops project, the group that project belongs to.
 *
 * Every fact is undefined while unread, so a row stays as the run left it
 * until its fact is known. Until the forge answers, no change is known.
 */
import {
  chatDraftlessWork,
  type MateWorkLine,
  type ZeropsService,
} from "@t3tools/client-runtime/zerops";
import {
  NOT_READ_VAULT,
  VAULT_ASK_ACTIVITY_KIND,
  vaultAtom,
  type VaultAskActivityPayload,
} from "@t3tools/client-runtime/data";
import { workReading, type WorkReading } from "@t3tools/client-runtime/data/projections/work";
import type {
  ProcessPerson,
  ProcessReader,
  WorkProcess,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import type { EnvironmentId, OrchestrationThreadActivity } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { createContext, useContext, useMemo, useState } from "react";

import { useCrew } from "../../zerops/crew/useCrew";
import { useMateRow } from "../../zerops/useMateRow";
import { useDetailDemand, useProjectServices } from "../../zerops/ZeropsAccountData";
import { useAccountOrgId, useProjection } from "../../zerops/accountData";
import { useThreadDetail } from "../../state/entities";
import { formatShortTimestamp } from "../../timestampFormat";
import { useClientSettings } from "../../hooks/useSettings";
import { useZeropsSessionOptional } from "../../zerops/sessionContext";
import { useMateOfEnvironment } from "../../zerops/accountEnvironments";
import { useHqAppMateWork } from "../../zerops/useZeropsMateNextStep";
import type { OutcomeModel } from "./conversation.logic";
import { changeRow, runEffortFacts, runEffortWords, type ResultFacts } from "./runResult.logic";
import { TimelineRowCtx, type TimelineRowSharedState } from "./timelineContext";

export function readRunResultFacts(input: {
  /** The Zerops project of the thread's environment: the Mate's. */
  readonly projectId: string | undefined;
  /** The application HQ places that Mate in (`mate.application`); none while unread. */
  readonly groupId: string | undefined;
  /** The Mate project's services; `undefined` while they are not read. */
  readonly services: ReadonlyArray<ZeropsService> | undefined;
  readonly changes: ResultFacts["changes"];
  readonly crew: {
    readonly environmentId: EnvironmentId;
    readonly tasks: ReadonlyArray<{
      readonly id: string;
      readonly number: number;
      readonly state: string;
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
            tasks: new Map(
              input.crew.tasks.map((task) => [
                task.number,
                { id: task.id, state: task.state, owner: task.owner },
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
 * The thread's asks for values as one string — a line each: its request, key, vault, the stage or
 * production it is in (none for the Mate's own), state and time — so a change elsewhere in the
 * thread draws nothing here, and an ask for production never stands for one of the Mate's own.
 */
const vaultAskRecordsKey = (detail: { readonly activities?: unknown } | null): string =>
  ((detail?.activities ?? []) as ReadonlyArray<OrchestrationThreadActivity>)
    .filter((activity) => activity.kind === VAULT_ASK_ACTIVITY_KIND)
    .map((activity) => {
      const ask = activity.payload as VaultAskActivityPayload;
      const host = ask.scope.kind === "service" ? ask.scope.hostname : "";
      const elsewhere = ask.environment === undefined ? "" : JSON.stringify(ask.environment);
      return [ask.requestId, ask.key, host, elsewhere, ask.state, activity.createdAt].join("\t");
    })
    .join("\n");

/** The records back from their string: what the result rows read of each. */
const vaultAskRecords = (key: string): ReadonlyArray<OrchestrationThreadActivity> =>
  key === ""
    ? []
    : key.split("\n").map((line) => {
        const [requestId, askKey, host, elsewhere, state, createdAt] = line.split("\t");
        return {
          kind: VAULT_ASK_ACTIVITY_KIND,
          createdAt,
          payload: {
            requestId,
            key: askKey,
            scope: host === "" ? { kind: "shared" } : { kind: "service", hostname: host },
            ...(elsewhere === undefined || elsewhere === ""
              ? {}
              : { environment: JSON.parse(elsewhere) as unknown }),
            state,
          },
        } as unknown as OrchestrationThreadActivity;
      });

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

/** The project (group) a Mate's Zerops project belongs to, as its row holds it (`mate.application`). */
export function useMateGroup(projectId: string | undefined) {
  const groupId = useMateRow(projectId).application?.id;
  return { groupId };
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
  const shown = useMemo(
    () => (cards ?? []).map(({ repository, number }) => ({ repo: repository, number })),
    [cards],
  );
  const changes = useMateWork(groupId, projectId, shown);
  // The crew's feed only for a run that worked a crew task.
  const crew = useCrew((outcome?.crewTask ?? null) === null ? null : environmentId);
  const tasks = crew.snapshot?.board.tasks;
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
        crew: environmentId === null || tasks === undefined ? null : { environmentId, tasks },
      }),
      ...(asks === undefined ? {} : { asks }),
    }),
    [asks, changes, environmentId, groupId, projectId, services, tasks],
  );
  return handed ?? read;
}

const NO_WORK = Atom.make<WorkReading | undefined>(undefined);
const NO_CHANGES: ReadonlyArray<{ readonly repo: string; readonly number: number }> = [];

/**
 * A Mate's changes as HQ reads them for this reader (`workReading`): the ones asked, its
 * application's open setup change, and the reader's clock. `undefined` while unread or outside a
 * project.
 */
function useMateWork(
  groupId: string | undefined,
  projectId: string | undefined,
  asked: ReadonlyArray<{ readonly repo: string; readonly number: number }>,
): ResultFacts["changes"] {
  const orgId = useAccountOrgId();
  const session = useZeropsSessionOptional();
  const reading = useProjection(
    workReading,
    orgId === null || groupId === undefined || projectId === undefined
      ? null
      : {
          orgId,
          appId: groupId,
          mateProjectId: projectId,
          changes: asked,
          userId: session?.user?.id,
          viewer: session?.activeOrganization ?? undefined,
        },
    NO_WORK,
  );
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  return useMemo<ResultFacts["changes"]>(
    () =>
      groupId === undefined || reading === undefined
        ? undefined
        : { groupId, reading, clock: (at) => formatShortTimestamp(at, timestampFormat) },
    [groupId, reading, timestampFormat],
  );
}

/** The environment of the Mate whose changes are read; none outside a conversation. */
type MateEnvironment = EnvironmentId | null;

/**
 * The moment of a change of a Mate's, the one its work card draws (`changeRow`), and the reader it
 * is read for: what a task's head and its capsule stand at (`chapterStanding`). The moment is
 * `null` until HQ's record of the change is read, or where it has no steps.
 */
export function useChangeMoment(
  environmentId: MateEnvironment,
  change: { readonly repo: string; readonly number: number } | null,
): {
  readonly process: WorkProcess | null;
  readonly reader: ProcessReader;
} {
  const repository = change?.repo;
  const number = change?.number;
  const asked = useMemo(
    () =>
      repository === undefined || number === undefined
        ? NO_CHANGES
        : [{ repo: repository, number }],
    [number, repository],
  );
  const { processes, reader } = useChangeMoments(environmentId, asked);
  return { process: processes[0] ?? null, reader };
}

/**
 * The moments of several changes of a Mate's, in the order asked (`useChangeMoment` for each, in
 * one read): what the row of open works above the composer stands them at.
 */
export function useChangeMoments(
  environmentId: MateEnvironment,
  asked: ReadonlyArray<{ readonly repo: string; readonly number: number }>,
): {
  readonly processes: ReadonlyArray<WorkProcess | null>;
  readonly reader: ProcessReader;
} {
  const projectId = useMateOfEnvironment(environmentId)?.projectId;
  const { groupId } = useMateGroup(projectId);
  const changes = useMateWork(asked.length === 0 ? undefined : groupId, projectId, asked);
  const [now] = useState(() => Date.now());
  const rows = useMemo(
    () =>
      asked.map(({ repo, number }) =>
        changes === undefined ? null : changeRow({ repository: repo, number }, changes),
      ),
    [asked, changes],
  );
  const processes = useMemo(() => rows.map((row) => row?.change?.work.process ?? null), [rows]);
  // Every change is read for the same person: the first read one names them.
  const person = rows.find((row) => row?.change !== undefined)?.change?.work.reader ?? NO_READER;
  const clock = changes?.clock;
  const reader = useMemo<ProcessReader>(
    () => ({ person, now, clock: clock ?? ((iso) => iso) }),
    [clock, now, person],
  );
  return { processes, reader };
}

const NO_READER: ProcessPerson = { id: "", name: "You" };

const NO_EFFORT_FACTS: ReturnType<typeof runEffortFacts> = { facts: [], rest: [] };

/**
 * The run's effort for its worked line, in its parts: the facts its closed
 * line holds, the rest for its opened work's head, and all of it in words
 * (`runEffortFacts`, `runEffortWords`).
 */
export function useRunEffort(
  outcome: OutcomeModel | null | undefined,
): ReturnType<typeof runEffortFacts> & { readonly words: string | null } {
  return useMemo(
    () =>
      outcome === null || outcome === undefined
        ? { ...NO_EFFORT_FACTS, words: null }
        : { ...runEffortFacts(outcome), words: runEffortWords(outcome) },
    [outcome],
  );
}
