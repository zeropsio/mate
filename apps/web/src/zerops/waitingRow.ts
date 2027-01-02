/** Needs you's items (`needsOfViewer`) as the web's rows: who asks, in which project, and what the press opens. */
import {
  workReference,
  type NeedsYouItem,
  type ZeropsAgentActivity,
} from "@t3tools/client-runtime/data";
import { mateStoppedNamed } from "@t3tools/client-runtime/data/mateStatus";
import { recordedMateFace } from "@t3tools/client-runtime/zerops";
import {
  crewDigestSeat,
  type crewRunStanding,
} from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { needsSignIn } from "@t3tools/client-runtime/zerops/signInWords";
import { askedMateNames } from "@t3tools/client-runtime/zerops/model";
import { workTitleOf } from "@t3tools/client-runtime/zerops/work/workTitle";
import { MATE_SHAPE_OF_TINT } from "@t3tools/shared/brand";
import { openCodeKeyProviderOfModel } from "@t3tools/shared/openCodeKeyProviders";
import {
  crewWaitingNeed,
  waitingKindOf,
  type BoardWait,
  type WaitingItem,
  type WaitingMate,
} from "~/zerops/waiting.logic";

/** What the rows name that Needs you's items hold by id only. */
export interface WaitingRowFacts {
  /** The menu's Mates, by project. */
  readonly mates: ReadonlyMap<
    string,
    {
      readonly place: Pick<
        WaitingMate,
        "projectId" | "name" | "tint" | "shape" | "chief" | "environmentId"
      >;
      readonly activity?: ZeropsAgentActivity | undefined;
      readonly task?: WaitingMateTask | null | undefined;
      readonly appName?: string | undefined;
    }
  >;
  /** A Mate's name and face as its menu row holds them, also where `mates` has no row of it. */
  readonly faceOf: (projectId: string) => Pick<WaitingMate, "name" | "tint" | "shape">;
  /** The Mates' environments as HQ names them, and their crews, by project. */
  readonly crews: ReadonlyMap<
    string,
    {
      readonly environmentId?: string | undefined;
      readonly standing: ReturnType<typeof crewRunStanding> | undefined;
    }
  >;
  readonly appNames: ReadonlyMap<string, string>;
  /** The GitHub accounts more than one waiting installation is on (`sharedAccountsOf`). */
  readonly sharedAccounts: ReadonlySet<string>;
}

/** The GitHub accounts that more than one of `items` waits on: their rows read the same. */
export function sharedAccountsOf(
  items: ReadonlyArray<{ readonly kind: string; readonly account?: string }>,
): ReadonlySet<string> {
  const accounts = items.flatMap(({ kind, account }) =>
    kind === "installation" && account !== undefined ? [account] : [],
  );
  return new Set(accounts.filter((account, index) => accounts.indexOf(account) !== index));
}

/** The task a Mate is on, as navigation names it. */
interface WaitingMateTask {
  readonly id: string;
  readonly title: string;
  readonly url: string | null;
}

export function isReleaseResult(
  item: NeedsYouItem,
): item is Extract<NeedsYouItem, { tag: string }> {
  return item.kind === "release-failed" || item.kind === "release-unknown";
}

/** One item's row, named by the project its ask is of, wherever its Mate stands now. */
export function waitingRowOf(item: NeedsYouItem, facts: WaitingRowFacts): WaitingItem {
  const row = rowOf(item, facts);
  const since =
    item.kind === "work"
      ? item.ask.since
      : "since" in item
        ? item.since
        : item.kind === "mate"
          ? facts.mates.get(item.projectId)?.activity?.at
          : undefined;
  return {
    ...row,
    ...(since === undefined ? {} : { since }),
  };
}

function rowOf(
  item: NeedsYouItem,
  { mates, faceOf, crews, appNames, sharedAccounts }: WaitingRowFacts,
): WaitingItem {
  const projectId = "projectId" in item ? item.projectId : null;
  const view = projectId === null ? undefined : mates.get(projectId);
  const appName = ("appId" in item ? appNames.get(item.appId) : undefined) ?? "Project";
  const key =
    "appId" in item
      ? JSON.stringify(["app", item.appId, item.sourceKey])
      : JSON.stringify([
          item.kind,
          projectId,
          item.kind === "crew" ? item.need : null,
          item.sourceKey,
          // The same proposal in two conversations waits on two cards.
          item.kind === "schedule" ? item.threadId : null,
        ]);
  // HQ names a Mate's environment also where this browser has never connected to it: what it asks
  // then opens in place too.
  const environmentId =
    view?.place.environmentId ??
    (projectId === null ? undefined : crews.get(projectId)?.environmentId);
  const mate = (kind: WaitingMate["kind"]): WaitingMate => ({
    ...(view?.place ?? {
      projectId: projectId ?? "",
      // Named as its menu row names it, never "Mate", where this list holds no row of it.
      ...(projectId === null
        ? { name: "Mate", ...recordedMateFace(undefined) }
        : faceOf(projectId)),
    }),
    environmentId,
    kind,
    face: "needs",
    ...(view?.appName === undefined ? {} : { appName: view.appName }),
  });
  if (item.kind === "mate") {
    const kind = waitingKindOf(item.question);
    const activity = view?.activity?.threadId === item.sourceKey ? view.activity : undefined;
    const asking = mate(kind);
    return {
      key,
      kind,
      mate: {
        ...asking,
        threadId: item.sourceKey,
        ...(kind === "failed"
          ? {
              text: activity === undefined ? undefined : mateStoppedNamed(activity, asking.name),
              error: activity?.errorLine,
            }
          : // Its question or nothing: its last message is no question.
            { text: activity?.question }),
        ...(item.held === undefined ? {} : { held: item.held }),
        ...(activity?.asksFor === "start" ? { startQuestion: true as const } : {}),
      },
    };
  }
  if (item.kind === "send")
    return {
      key,
      kind: "send",
      mate: {
        ...mate("send"),
        threadId: item.threadId,
        // Named as its card's press names it: "Vera", not "Billing - Vera".
        send: { proposalId: item.sourceKey, to: askedMateNames({ mateName: item.to }).mate },
      },
    };
  if (item.kind === "repo")
    return {
      key,
      kind: "repo",
      mate: {
        ...mate("repo"),
        threadId: item.threadId,
        repo: {
          on: item.on,
          name: item.repository,
          ...(item.stopped ? { stopped: true as const } : {}),
        },
      },
    };
  if (item.kind === "schedule")
    return {
      key,
      kind: "schedule",
      mate: {
        ...mate("schedule"),
        threadId: item.threadId,
        schedule: { name: item.name, rule: item.rule },
      },
    };
  if (item.kind === "proposal")
    return {
      key,
      kind: "proposal",
      mate: {
        ...mate("proposal"),
        threadId: item.threadId,
        proposal: { id: item.sourceKey, title: item.title },
      },
    };
  if (item.kind === "services")
    return { key, kind: "services", mate: mate("services"), services: item.services };
  if (item.kind === "mate-key")
    return {
      key,
      kind: "mate-key",
      mate: { ...mate("mate-key"), keyWithoutProject: item.keyWithoutProject },
    };
  if (item.kind === "connection") return { ...item, key };
  if (item.kind === "installation")
    return {
      key,
      kind: "installation",
      installationId: item.sourceKey,
      connection: item.connection,
      account: item.account,
      unclear: item.account === undefined || sharedAccounts.has(item.account),
    };
  if (item.kind === "read-access")
    return {
      ...item,
      key,
      appName: item.place === undefined ? undefined : (appNames.get(item.place.appId) ?? "Project"),
    };
  if (item.kind === "voice-ask" || item.kind === "pictures-ask")
    return {
      key,
      kind: item.kind,
      people: [item.person ?? { called: "Somebody", avatarUrl: null }],
    };
  if (item.kind === "voice-key" || item.kind === "pictures-key")
    return { key, kind: item.kind, need: item.need };
  if (item.kind === "operation")
    return {
      key,
      kind: "operation",
      operation: {
        id: item.sourceKey,
        what: item.what,
        place: item.place,
        code: item.code,
        since: item.since,
      },
    };
  if (item.kind === "model-key")
    return {
      key,
      kind: "model-key",
      provider: openCodeKeyProviderOfModel(item.sourceKey)?.name ?? item.sourceKey,
    };
  if (item.kind === "sign-in") {
    const signIn = mate("sign-in");
    const name = signIn.name;
    const text = needsSignIn(name);
    return {
      key,
      kind: "sign-in",
      mate: { ...signIn, text, signInNeed: item.need, appName: view?.appName },
    };
  }
  if (item.kind === "crew") {
    const crew = crews.get(item.projectId);
    const seat = crew?.standing == null ? undefined : crewDigestSeat(crew.standing, item.handle);
    const need = crewWaitingNeed(item);
    return {
      key,
      kind: "crew",
      crew: {
        projectId: item.projectId,
        mateName: view?.place.name ?? "Mate",
        environmentId,
        crewmate: {
          handle: item.handle,
          name: seat?.name ?? item.handle,
          tint: seat?.tint ?? "slate",
          shape: seat?.shape ?? MATE_SHAPE_OF_TINT.slate,
          threadId: seat?.threadId ?? null,
        },
        need,
        ...(item.title === undefined ? {} : { title: item.title }),
      },
    };
  }
  if (isReleaseResult(item))
    return {
      key,
      kind: "release",
      release: {
        outcome: item.kind,
        groupId: item.appId,
        name: appName,
        tag: item.tag,
        ...(item.missed === undefined ? {} : { missed: item.missed }),
      },
    };
  if (item.kind === "old-key") {
    const place: Pick<WaitingMate, "name" | "tint" | "shape" | "chief"> =
      view?.place ?? faceOf(item.projectId);
    const { name, tint, shape, chief } = place;
    return {
      key,
      kind: "old-key",
      oldKey: {
        groupId: item.appId,
        appName,
        projectId: item.projectId,
        name,
        tint,
        shape,
        ...(chief === undefined ? {} : { chief }),
        operationId: item.sourceKey,
      },
    };
  }
  if (item.kind === "release-asked")
    return {
      key,
      kind: "release-asked",
      asked: {
        groupId: item.appId,
        name: appName,
        by: item.by,
        requests: item.requests,
        count: item.count,
        title: item.title,
      },
    };
  const ref = workReference(item.sourceKey);
  // A task's own ask stands under its change's key once it has one: its press opens the task.
  if (item.task === undefined && ref.change !== null) {
    const number = ref.change;
    const title = item.title ?? workTitleOf(number);
    const change = {
      groupId: item.appId,
      appName,
      repository: item.repo,
      number,
      title,
      need: item.ask.kind,
      decline: item.ask.decline,
      ...(item.by === undefined ? {} : { askedBy: item.by, askedAt: item.ask.since }),
      ...(item.signIn === true ? { signIn: true as const } : {}),
    };
    if (item.projectId === null) return { key, kind: "work", change };
    return {
      key,
      kind: "change",
      mate: {
        ...mate("change"),
        appName,
        change,
        text: title,
        threadId: view?.activity?.threadId,
        ...(item.draft === true ? { reviewCounts: { drafts: 1, changes: 0 } } : {}),
      },
    };
  }
  const taskId = item.task ?? ref.task ?? item.sourceKey;
  const need = item.ask.kind;
  const task = view?.task?.id === taskId ? view?.task : undefined;
  const title = task?.title ?? item.title ?? "Task";
  const at = item.ask.since;
  // A task somebody put for the viewer's Mate, still on the Board: who gave it, and Take.
  if (need === "take" && projectId !== null) {
    const { by } = item;
    return {
      key,
      kind: "given",
      mate: {
        ...mate("given"),
        text: item.title ?? title,
        appName,
        given: {
          appId: item.appId,
          taskId,
          title: item.title ?? title,
          ...(item.wordsMark === undefined ? {} : { wordsMark: item.wordsMark }),
          ...(by === undefined ? {} : { by }),
          ...(item.stopped === true ? { stopped: true as const } : {}),
          ...(item.signIn === true ? { signIn: true as const } : {}),
        },
      },
    };
  }
  // Its Mate replied to a task the viewer took: its conversation, where the reply stands.
  if (need === "mark-done" && projectId !== null)
    return {
      key,
      kind: "replied",
      mate: {
        ...mate("replied"),
        text: item.title ?? title,
        at,
        appName,
        reply: view?.activity?.snippet,
        threadId: view?.activity?.threadId,
        boardTask: {
          appId: item.appId,
          taskId,
          ...(item.basis === undefined ? {} : { basis: item.basis }),
        },
      },
    };
  if (need === "answer" && task != null && view !== undefined) {
    return {
      key,
      kind: "task",
      task: {
        ...view.place,
        taskId,
        title,
        url: task.url,
        askedAt: at,
        appId: item.appId,
      },
    };
  }
  const board: BoardWait = { appId: item.appId, appName, taskId, title, at };
  return need === "answer" ? { key, kind: "asked", board } : { key, kind: "held", board, need };
}
