/**
 * A press on a project whose answer was lost, told where the thing it acts on stands: HQ's own
 * answer about that act (`may`) is read with the press laid over it, so every surface that draws
 * the act draws it. Until HQ answers, the act is held; refused at last, it is offered again with
 * HQ's reason beside it. Nothing of HQ's is stored changed.
 *
 * @module data/heldPresses
 */
import type { HqProjectMay } from "@t3tools/shared/hqStream";

import {
  PRESS_UNCONFIRMED,
  projectPress,
  PROJECT_REFUSED,
  UNCONFIRMED,
} from "../zerops/hq/projectPress.ts";
import { factKey, type AccountState, type FactKey, type AccountPress } from "./model.ts";

type May = HqProjectMay;
type Act = Parameters<typeof projectPress>[1];
interface Part {
  readonly may?: May | undefined;
}

/** What the reader is told about a birth's own Delete, whose offer HQ sends as no `may`. */
export interface BirthDeleteSaid {
  readonly deleteSaid?: { readonly held: boolean; readonly line: string };
}

/** The project's whole card waits with its deletion: what else HQ would take is not known. */
const APP_ACTS: ReadonlyArray<Act> = [
  "app_deletion",
  "app_rename",
  "add_mate",
  "add_stage",
  "put_live",
  "create_production",
];

function targetOf({ kind, at }: AccountPress): {
  readonly key: FactKey;
  readonly acts: ReadonlyArray<Act>;
} | null {
  const app = (acts: ReadonlyArray<Act>) =>
    at.appId === undefined ? null : { key: factKey("hqStructure", at.appId), acts };
  const place = (act: Act) =>
    at.appId === undefined ? null : { key: factKey("hqAppDeploys", at.appId), acts: [act] };
  const project = (act: Act) =>
    at.projectId === undefined ? null : { key: factKey("placement", at.projectId), acts: [act] };
  switch (kind) {
    case "create-birth":
      return at.projectId !== undefined
        ? project("set_up_mate")
        : at.appId !== undefined
          ? app(["add_mate"])
          : { key: factKey("hqOrganization", at.orgId), acts: ["create_app"] };
    case "delete-birth":
      return app([]);
    case "start-app-deletion":
      return app(APP_ACTS);
    case "start-environment":
      return app(at.tier === "production" ? ["put_live", "create_production"] : ["add_stage"]);
    case "start-stage-removal":
      return place("stage_removal");
    case "start-production-removal":
      return place("production_removal");
    case "start-mate-deletion":
      return project("mate_deletion");
    case "start-project-move":
      return project("project_move");
  }
}

/** The fact a held press is told on, whose readers hear of it. */
export const heldPressFact = (press: AccountPress): FactKey | null => targetOf(press)?.key ?? null;

function saidOn<T extends Part>(part: T, acts: ReadonlyArray<Act>, press: AccountPress): T {
  let may: May = part.may ?? [];
  for (const act of acts) {
    const answer = projectPress(part, act);
    // Never the reader's, or held by HQ for its own reason: that stays the answer.
    if (answer.kind === "absent") continue;
    if (press.refused !== undefined && answer.kind !== "offered") continue;
    may = [
      ...may.filter((entry) => entry.act !== act),
      press.refused === undefined
        ? { act, not: UNCONFIRMED, line: PRESS_UNCONFIRMED }
        : { act, not: PROJECT_REFUSED, line: press.refused },
    ];
  }
  return may === part.may ? part : { ...part, may };
}

interface Told extends Part {
  readonly mate?: Part | null;
  readonly births?: ReadonlyArray<{ readonly id: string }>;
  readonly environments?: ReadonlyArray<
    Part & { readonly environmentId?: string; readonly target?: unknown }
  >;
}

function overlaid(value: Told, press: AccountPress, acts: ReadonlyArray<Act>): Told {
  const { kind, at } = press;
  if (kind === "delete-birth")
    return {
      ...value,
      births: value.births?.map((birth) =>
        birth.id === at.birthId
          ? {
              ...birth,
              deleteSaid: {
                held: press.refused === undefined,
                line: press.refused ?? PRESS_UNCONFIRMED,
              },
            }
          : birth,
      ),
    } as Told;
  if (kind === "start-mate-deletion")
    return value.mate == null ? value : { ...value, mate: saidOn(value.mate, acts, press) };
  if (kind === "start-stage-removal" || kind === "start-production-removal")
    return {
      ...value,
      environments: value.environments?.map((place) =>
        // HQ names the place by its project, and the press by the place's own record.
        (at.environmentId !== undefined && place.environmentId === at.environmentId) ||
        (kind === "start-production-removal" &&
          at.projectId !== undefined &&
          (place.target as { readonly projectId?: string } | undefined)?.projectId === at.projectId)
          ? saidOn(place, acts, press)
          : place,
      ),
    } as Told;
  return saidOn(value, acts, press);
}

const drawn = new WeakMap<object, { readonly presses: unknown; readonly value: object }>();

/** A fact's value with the presses held on it; the same object while neither changed. */
export function withHeldPresses<T>(state: AccountState, key: FactKey, value: T): T {
  if (state.heldPresses.size === 0 || typeof value !== "object" || value === null) return value;
  const kept = drawn.get(value);
  if (kept?.presses === state.heldPresses) return kept.value as T;
  let told = value as Told;
  // A refusal first: another press of the same act still unanswered holds it.
  for (const refused of [true, false])
    for (const press of state.heldPresses.values()) {
      if ((press.refused !== undefined) !== refused) continue;
      const target = targetOf(press);
      if (target?.key === key) told = overlaid(told, press, target.acts);
    }
  drawn.set(value, { presses: state.heldPresses, value: told });
  return told as T;
}
