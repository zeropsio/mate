/**
 * The presses on a project HQ keeps under the operation's own id, which this window follows until
 * the operation answers: what is stored of one, and which later press is the same request.
 *
 * @module data/operations/projectPress
 */
import * as Hash from "effect/Hash";
import * as Schema from "effect/Schema";

import type { OperationRecord } from "../model.ts";
import type { IntentOf, SavedPress } from "./kind.ts";

export const PROJECT_PRESS_KINDS = [
  "create-birth",
  "delete-birth",
  "start-project-move",
  "start-app-deletion",
  "start-stage-removal",
  "start-production-removal",
  "start-mate-deletion",
  "start-environment",
] as const;

export type ProjectPressKind = (typeof PROJECT_PRESS_KINDS)[number];
export type ProjectPressIntent = IntentOf<ProjectPressKind>;

/**
 * No name or word a person wrote is kept: `body` tells the same request from another, `subject`
 * what it acts on. `requestId` is the operation's id at HQ.
 */
export const savedProjectPress = Schema.Struct({
  requestId: Schema.NonEmptyString,
  orgId: Schema.NonEmptyString,
  kind: Schema.Literals(PROJECT_PRESS_KINDS),
  subject: Schema.String,
  body: Schema.Int,
  sentAt: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  /** Where it is told while nobody has answered it; absent on one an earlier build kept. */
  at: Schema.optionalKey(
    Schema.Struct({
      appId: Schema.optionalKey(Schema.String),
      projectId: Schema.optionalKey(Schema.String),
      environmentId: Schema.optionalKey(Schema.String),
      birthId: Schema.optionalKey(Schema.String),
      tier: Schema.optionalKey(Schema.String),
    }),
  ),
});
export type SavedProjectPress = typeof savedProjectPress.Type;
/** The ids of what a press acts on, and no name. */
export type PressedAt = NonNullable<SavedProjectPress["at"]>;

function pressedAt(intent: ProjectPressIntent): PressedAt {
  const { appId, projectId, environmentId, birthId } = intent as PressedAt;
  return {
    ...(appId === undefined ? {} : { appId }),
    ...(projectId === undefined ? {} : { projectId }),
    ...(environmentId === undefined ? {} : { environmentId }),
    ...(birthId === undefined ? {} : { birthId }),
    ...(intent.kind === "start-environment" ? { tier: intent.start.tier } : {}),
  };
}

export const isProjectPress = (intent: { readonly kind: string }): intent is ProjectPressIntent =>
  PROJECT_PRESS_KINDS.some((kind) => kind === intent.kind);

export const isSavedProjectPress = (press: SavedPress): press is SavedProjectPress =>
  isProjectPress(press);

/** The id HQ keeps the press under. A creation records its attempts under ids of its own. */
export const projectPressId = (intent: ProjectPressIntent): string =>
  intent.kind === "start-environment" ? intent.start.id : intent.id;

/** The same request under the id HQ may hold it by. */
export const asProjectPress = <Intent extends ProjectPressIntent>(
  intent: Intent,
  id: string,
): Intent =>
  (intent.kind === "start-environment"
    ? { ...intent, start: { ...intent.start, id } }
    : { ...intent, id }) as Intent;

function subjectOf(intent: ProjectPressIntent): ReadonlyArray<string> {
  switch (intent.kind) {
    case "create-birth":
      // Several Mates may start in one application at once: each is its own subject.
      return intent.projectId !== undefined
        ? [intent.projectId]
        : [intent.appId ?? "", intent.app?.name ?? "", JSON.stringify(intent.intent.placement)];
    case "delete-birth":
      return [intent.birthId];
    case "start-app-deletion":
      return [intent.appId];
    case "start-stage-removal":
      return [intent.environmentId];
    case "start-environment":
      return [
        intent.appId,
        intent.start.tier,
        intent.start.environment?.name ?? intent.start.create?.name ?? intent.start.projectId ?? "",
      ];
    default:
      return [intent.projectId];
  }
}

export const keptProjectPress = (
  intent: ProjectPressIntent,
  _recordId: string,
  sentAt: number,
): SavedProjectPress => ({
  requestId: projectPressId(intent),
  orgId: intent.orgId,
  kind: intent.kind,
  subject: Hash.string(JSON.stringify(subjectOf(intent))).toString(36),
  body: Hash.string(JSON.stringify(asProjectPress(intent, ""))),
  sentAt,
  at: pressedAt(intent),
});

/** This tab's record of the press: the attempt still open, else the last one. */
export function projectRecordOf(
  operations: ReadonlyMap<string, OperationRecord>,
  press: SavedProjectPress,
): string | undefined {
  let last: string | undefined;
  let open: string | undefined;
  for (const [recordId, { intent, receipt }] of operations) {
    if (!isProjectPress(intent) || intent.orgId !== press.orgId) continue;
    if (intent.kind !== press.kind || projectPressId(intent) !== press.requestId) continue;
    last = recordId;
    if (receipt === null) open = recordId;
  }
  return open ?? last;
}
