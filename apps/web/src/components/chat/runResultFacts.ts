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
  projectNameInApp,
  workGoesLive,
  type MateWorkLine,
  type ZeropsProject,
  type ZeropsService,
} from "@t3tools/client-runtime/zerops";
import {
  appWorkIsReading,
  NOT_READ_VAULT,
  VAULT_ASK_ACTIVITY_KIND,
  vaultAtom,
  shownHqAppChangesAtom,
  type VaultAskActivityPayload,
} from "@t3tools/client-runtime/data";
import type {
  ProcessPerson,
  ProcessReader,
  WorkProcess,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { changeWorkProcess } from "@t3tools/client-runtime/zerops/work/workCard";
import type { EnvironmentId, OrchestrationThreadActivity } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { mateRow } from "@t3tools/client-runtime/data/projections/mate";
import { Atom } from "effect/reactivity";
import { createContext, useContext, useMemo, useState } from "react";

import { useCrew } from "../../zerops/crew/useCrew";
import { useInventoryRead } from "../../zerops/inventoryContext";
import { useAccountOrgId, useProjection } from "../../zerops/accountData";
import { NO_MATE_ROW } from "../../zerops/mateRowFallback";
import { useDetailDemand, useProjectServices } from "../../zerops/ZeropsAccountData";
import { useThreadDetail } from "../../state/entities";
import { formatShortTimestamp } from "../../timestampFormat";
import { useClientSettings } from "../../hooks/useSettings";
import { useZeropsSessionOptional } from "../../zerops/sessionContext";
import { useHqPersonNames } from "../../zerops/useZeropsMateOwners";
import { useMateOfEnvironment } from "../../zerops/accountEnvironments";
import { useChangePlacement } from "../../zerops/projectFlows";
import { useAppReleaseEnded } from "../../zerops/useZeropsChangeLandedEvents";
import { useReleaseFacts } from "../../zerops/useReleaseFacts";
import { useHqAppMateWork } from "../../zerops/useZeropsMateNextStep";
import { useHqAppDetails } from "../../zerops/useHqAppDetail";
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

const NO_APPS: ReadonlyArray<string> = [];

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

/**
 * A Mate's Zerops project as the inventory reads it, and the project (group) it belongs to as its
 * row holds it (`mate.application`).
 */
export function useMateGroup(projectId: string | undefined) {
  const inventory = useInventoryRead();
  const project = inventory?.projects.find((entry) => entry.id === projectId);
  const orgId = useAccountOrgId();
  const groupId = useProjection(
    mateRow,
    orgId === null || projectId === undefined ? null : { orgId, projectId },
    NO_MATE_ROW,
  ).application?.id;
  return { project, groupId };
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
  const { row, environmentId, projectId, project, groupId } = useRunMate();
  const services = useProjectServices(projectId).services;
  const changes = useMateChanges(groupId, project, (outcome?.cards?.length ?? 0) > 0);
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

/**
 * A Mate's changes as HQ reads them for this reader (`changeRow`): its application's navigation
 * and detail, its work rows where asked (`readsWork`), its releases, and the reader. `undefined`
 * while unread or outside a project.
 */
export function useMateChanges(
  groupId: string | undefined,
  project: ZeropsProject | undefined,
  readsWork: boolean,
): ResultFacts["changes"] {
  const rows = useAtomValue(shownHqAppChangesAtom, (apps) =>
    groupId === undefined ? undefined : apps[groupId],
  );
  const appIds = useMemo(() => (groupId === undefined ? NO_APPS : [groupId]), [groupId]);
  const detail = useHqAppDetails(appIds)[groupId ?? ""];
  const ended = detail?.changes;
  const releasesEnded = useAppReleaseEnded(groupId);
  const placement = useChangePlacement(groupId, project?.id);
  const { work, release, releaseMeter } = useReleaseFacts(readsWork ? (groupId ?? null) : null);
  const workReading = appWorkIsReading(work);
  const session = useZeropsSessionOptional();
  const userId = session?.user?.id;
  const person = useHqPersonNames(session?.activeOrganization?.id);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const mateName = project === undefined ? "Mate" : projectNameInApp(project);
  return useMemo<ResultFacts["changes"]>(
    () =>
      groupId === undefined || rows === undefined
        ? undefined
        : {
            groupId,
            rows,
            placement,
            workReading,
            releasesEnded,
            release,
            releaseMeter,
            ...(ended === undefined ? {} : { ended }),
            reader: {
              mateName,
              userId,
              person,
              clock: (at) => formatShortTimestamp(at, timestampFormat),
            },
          },
    [
      ended,
      groupId,
      mateName,
      person,
      placement,
      release,
      releaseMeter,
      workReading,
      releasesEnded,
      rows,
      timestampFormat,
      userId,
    ],
  );
}

/**
 * The moment of a change of a Mate's, as its work card reads it (`changeRow`, then
 * `changeWorkProcess`), and the reader it is read for: what a task's head and its capsule stand at
 * (`chapterStanding`). The moment is `null` until HQ's record of the change is read, or where it
 * has no steps.
 */
export function useChangeMoment(
  environmentId: EnvironmentId | null,
  change: { readonly repo: string; readonly number: number } | null,
): {
  readonly process: WorkProcess | null;
  readonly reader: ProcessReader;
  readonly goesLive: boolean;
} {
  const projectId = useMateOfEnvironment(environmentId)?.projectId;
  const { project, groupId } = useMateGroup(projectId);
  const changes = useMateChanges(change === null ? undefined : groupId, project, change !== null);
  const taskPlacement = useChangePlacement(change === null ? groupId : undefined);
  const [now] = useState(() => Date.now());
  const repository = change?.repo;
  const number = change?.number;
  const row = useMemo(
    () =>
      repository === undefined || number === undefined || changes === undefined
        ? null
        : changeRow({ repository, number }, changes),
    [changes, number, repository],
  );
  const work = row?.change?.work;
  const process = useMemo(
    () =>
      work === undefined || projectId === undefined
        ? null
        : changeWorkProcess(
            {
              mate: { id: projectId, name: changes?.reader.mateName ?? "", tint: "slate" },
              owner: work.owner,
            },
            work.facts,
          ),
    [changes?.reader.mateName, projectId, work],
  );
  const person = work?.reader ?? NO_READER;
  const clock = changes?.reader.clock;
  const reader = useMemo<ProcessReader>(
    () => ({ person, now, clock: clock ?? ((iso) => iso) }),
    [clock, now, person],
  );
  return { process, reader, goesLive: work?.goesLive ?? workGoesLive(taskPlacement.ladder) };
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
