/**
 * What the person may do on an application's Board, by the verb rules
 * (`@t3tools/shared/zeropsPermissions`) over their own live read of Zerops, HQ's tasks of the
 * application and its Mates (whose each is, and which are automated): whether a New task may be
 * put on the Board itself, where a Put on board may come from — only a Mate whose server takes the
 * Board — and each task's Take (which of their own Mates it may open in: only one whose server
 * reads the task's source), Release, Done, Stop, Drop the need and Edit. Surfaces draw these
 * offers. HQ decides again at the press.
 * `undefined` until Zerops is read: nothing is offered or refused on a guess.
 *
 * @module data/projections/boardOffers
 */
import { boardTaskOf } from "@t3tools/shared/hqIntake";
import {
  doneTaskPermission,
  dropNeedPermission,
  handTaskPermission,
  putTaskPermission,
  releaseTaskPermission,
  stopTaskPermission,
  takeTaskPermission,
  taskEditable,
  topTaskPermission,
  type BoardMate,
  type BoardTask,
  type PermissionFacts,
  type TaskWords,
} from "@t3tools/shared/zeropsPermissions";

import { hqAppsScope, placementsScope } from "../families/hqNavigation.ts";
import { settingId } from "../families/hqTaskSources.ts";
import type { Projection } from "../store.ts";
import { mateTakers } from "./mate/index.ts";
import type { HandMate } from "./work/index.ts";
import { zeropsPeople } from "./zeropsPeople.ts";
import { sameValue } from "./equal.ts";
import { decided, livePermissionFacts } from "./permissionFacts.ts";

/** A task's verbs, each offered or not. */
export interface BoardTaskOffer {
  /**
   * The person's own Mates in the application its Take may open in: never an automated one, only
   * one whose server reads the task's source (`mateBoardProtocolOf`); empty, no Take.
   */
  readonly takeInto: ReadonlyArray<string>;
  readonly release: boolean;
  readonly done: boolean;
  readonly stop: boolean;
  /** Drop one of its needs: it is held, and the reader put it or is an owner or admin. */
  readonly dropNeed: boolean;
  /** Whether its title and brief can be edited in place (`taskEditable`). */
  readonly words: TaskWords;
  /** The application's Mates Hand to… may give it to (`handTaskPermission`); empty, none. */
  readonly handTo: ReadonlyArray<HandMate>;
  /** Move to the top of Backlog (`topTaskPermission`). */
  readonly top: boolean;
}

/**
 * One task's verbs for the person, by the verb rules over its record and the application's Mates;
 * `ownerName` names a Mate's owner by their user id.
 */
export function boardTaskOffer(
  facts: PermissionFacts,
  task: BoardTask,
  mates: ReadonlyArray<BoardMate>,
  ownerName: (userId: string) => string | undefined,
): BoardTaskOffer {
  return {
    takeInto: mates
      .filter((mate) => takeTaskPermission(facts, task, [mate], mate.projectId).allow)
      .map((mate) => mate.projectId),
    release: releaseTaskPermission(facts, task).allow,
    done: doneTaskPermission(facts, task).allow,
    stop: stopTaskPermission(facts, task).allow,
    dropNeed: dropNeedPermission(facts, task).allow,
    words: taskEditable(facts, task),
    handTo: mates
      .filter((mate) => handTaskPermission(facts, task, mates, mate.projectId).allow)
      .map((mate) => ({
        ...mate,
        owner:
          mate.automated || mate.ownerUserId === undefined
            ? undefined
            : ownerName(mate.ownerUserId),
        yours: !mate.automated && mate.ownerUserId === facts.member?.userId,
      })),
    top: topTaskPermission(facts, task).allow,
  };
}

export interface BoardOffers {
  /** Whether a New task may be put on the Board directly: wherever the person develops in the application (never a Reader). */
  readonly put: boolean;
  /** The application's Mates a Put on board may come from: all of them, where the person develops in it. */
  readonly putFrom: ReadonlyArray<string>;
  /** Each task HQ answered, by its id; `undefined` while the Board is not read. */
  readonly tasks: Readonly<Record<string, BoardTaskOffer>> | undefined;
}

export const boardOffers: Projection<
  { readonly orgId: string; readonly appId: string },
  BoardOffers | undefined
> = {
  name: "boardOffers",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  derive: (read, { orgId, appId }) => {
    const app = read.fact("hqApp", appId);
    if (app.kind !== "known" || !read.members(hqAppsScope(orgId)).ids.includes(appId))
      return undefined;
    const projectIds =
      app.value.projectIds ??
      read.members(placementsScope(orgId)).ids.filter((projectId) => {
        const placement = read.fact("placement", projectId);
        return placement.kind === "known" && placement.value.appId === appId;
      });
    const mates = mateTakers.derive(read, { orgId, appId });
    const tasks = read.fact("hqAppTasks", settingId({ orgId, appId }));
    const known = tasks.kind === "known";
    const people = zeropsPeople(read, orgId);
    const ownerName = (userId: string) => people.get(userId)?.called;
    return decided(livePermissionFacts(read, orgId), projectIds, (facts) => ({
      put: putTaskPermission(facts, projectIds).allow,
      // Its agent proposes the work and its card puts it: only a Mate whose server draws that card.
      putFrom: mates
        .filter(
          (mate) =>
            mate.boardProtocol >= 1 && putTaskPermission(facts, projectIds, mate.projectId).allow,
        )
        .map((mate) => mate.projectId),
      tasks: !known
        ? undefined
        : Object.fromEntries(
            tasks.value.map((task) => {
              return [task.id, boardTaskOffer(facts, boardTaskOf(task), mates, ownerName)];
            }),
          ),
    }));
  },
  equals: sameValue,
};
