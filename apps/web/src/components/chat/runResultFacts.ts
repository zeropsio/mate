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
  projectNameInApp,
  readZeropsMembership,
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
import type { EnvironmentId, OrchestrationThreadActivity } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useContext, useMemo } from "react";

import { useCrew } from "../../zerops/crew/useCrew";
import { useInventoryRead } from "../../zerops/inventoryContext";
import { useDetailDemand, useProjectServices } from "../../zerops/ZeropsAccountData";
import { useThreadDetail } from "../../state/entities";
import { formatShortTimestamp } from "../../timestampFormat";
import { useClientSettings } from "../../hooks/useSettings";
import { useZeropsSessionOptional } from "../../zerops/sessionContext";
import { useHqPersonNames } from "../../zerops/useZeropsMateOwners";
import { useMateOfEnvironment } from "../../zerops/accountEnvironments";
import { useChangePlacement } from "../../zerops/projectFlows";
import { useAppWork } from "../../zerops/useReleaseStanding";
import { useHqAppDetails } from "../../zerops/useHqAppDetail";
import type { OutcomeModel } from "./conversation.logic";
import { runEffortFacts, runEffortWords, type ResultFacts } from "./runResult.logic";
import { TimelineRowCtx, type TimelineRowSharedState } from "./timelineContext";

export function readRunResultFacts(input: {
  /** The Zerops project of the thread's environment: the Mate's. */
  readonly projectId: string | undefined;
  readonly inventory: { readonly projects: ReadonlyArray<ZeropsProject> } | null;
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
  const { projectId, inventory, changes } = input;
  if (projectId === undefined) return {};
  const project = inventory?.projects.find((entry) => entry.id === projectId);
  const groupId = project === undefined ? undefined : readZeropsMembership(project).groupId;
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

export function useRunResultFacts(outcome: OutcomeModel | null | undefined): ResultFacts {
  // The row context is absent where a result is drawn on its own.
  const row = useContext(TimelineRowCtx) as TimelineRowSharedState | null;
  const environmentId = row?.threadRef?.environmentId ?? null;
  const projectId = useMateOfEnvironment(environmentId)?.projectId;
  const inventory = useInventoryRead();
  const services = useProjectServices(projectId).services;
  const project = inventory?.projects.find((entry) => entry.id === projectId);
  const groupId = project === undefined ? undefined : readZeropsMembership(project).groupId;
  const rows = useAtomValue(shownHqAppChangesAtom, (apps) =>
    groupId === undefined ? undefined : apps[groupId],
  );
  const appIds = useMemo(() => (groupId === undefined ? NO_APPS : [groupId]), [groupId]);
  const detail = useHqAppDetails(appIds)[groupId ?? ""];
  const ended = detail?.changes;
  const releasesEnded = row?.releasesEnded;
  const placement = useChangePlacement(groupId, projectId);
  const work = useAppWork(outcome?.changes.length ? (groupId ?? null) : null);
  const workRows = work.rows;
  const workReading = appWorkIsReading(work);
  const session = useZeropsSessionOptional();
  const userId = session?.user?.id;
  const person = useHqPersonNames(session?.activeOrganization?.id);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const mateName = project === undefined ? "Mate" : projectNameInApp(project);
  const changes = useMemo<ResultFacts["changes"]>(
    () =>
      groupId === undefined || rows === undefined
        ? undefined
        : {
            groupId,
            rows,
            placement,
            workRows,
            workReading,
            releasesEnded,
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
      workRows,
      workReading,
      releasesEnded,
      rows,
      timestampFormat,
      userId,
    ],
  );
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
  return useMemo(
    () => ({
      ...readRunResultFacts({
        projectId,
        inventory,
        services,
        changes,
        crew: environmentId === null || tasks === undefined ? null : { environmentId, tasks },
      }),
      ...(asks === undefined ? {} : { asks }),
    }),
    [asks, changes, environmentId, inventory, projectId, services, tasks],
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
  return useMemo(
    () =>
      outcome === null || outcome === undefined
        ? { ...NO_EFFORT_FACTS, words: null }
        : { ...runEffortFacts(outcome), words: runEffortWords(outcome) },
    [outcome],
  );
}
