import { matePress, mateStartOwner } from "@t3tools/client-runtime/data/mateState";
import { mateServiceAsks } from "@t3tools/client-runtime/zerops/mateServiceAsks";
import type { HqNavigationMateStage } from "@t3tools/shared/hqStream";
import {
  birthPresentation,
  mateHandOverOf,
  mateProjectChangeOf,
  mateRestartOf,
  projectMoveOf,
  type MateDeletion,
  type SharedBirth,
} from "@t3tools/client-runtime/data";
import type {
  MateRowFacts,
  MateState,
  MateStopStanding,
  MateVerbs,
} from "@t3tools/client-runtime/data/projections/mate";
import type { ZeropsMembership } from "@t3tools/client-runtime/zerops";

import type { StagePress } from "~/zerops/useMainPreviewUpdate";
import type { ZeropsCandidatePresentation } from "~/zerops/useZeropsCandidates";
import { HAND_OVER_AGAIN, HAND_OVER_VERB } from "~/zerops/mateHandOver.logic";
import { CHANGE_FACE_VERB } from "../ZeropsChangeFaceDialog.logic";
import { deleteMateVerb } from "../ZeropsDeleteMateDialog.logic";
import { endProjectOperationIntent } from "../ZeropsOperationEnd.logic";
import type { ZeropsMenuAction, ZeropsMenuSeparator } from "../ZeropsProjectMenu";

/**
 * Whether an open Stop dialog has nothing left to ask: its Mate stops or stands stopped, by a
 * colleague's press or by the person's own whose answer was lost. A press still on its way is
 * answered first.
 */
export function stopAsked(pending: boolean, stop: MateStopStanding | undefined): boolean {
  return !pending && (stop === "stopping" || stop === "stopped");
}

export type MateMenuIntent =
  | { readonly kind: "open-in-platform"; readonly projectId: string }
  | {
      readonly kind: "continue-operation";
      readonly key: string;
      readonly orgId: string;
      readonly id: string;
      readonly projectId?: string;
    }
  | {
      readonly kind: "end-operation";
      readonly candidate: ZeropsCandidatePresentation;
      readonly id: string;
      readonly operationKind: string;
    }
  | {
      readonly kind: "end-birth";
      readonly birth: {
        readonly birthId: string;
        readonly appId: string;
        readonly orgId: string;
        readonly key: string;
        readonly name: string;
      };
    }
  | {
      readonly kind: "delete-birth";
      readonly birth: {
        readonly birthId: string;
        readonly orgId: string;
        /** An adopted birth describes what it left in the existing project. */
        readonly adopted: boolean;
        readonly name: string;
      };
    }
  | {
      readonly kind:
        | "start"
        | "restart"
        | "stop"
        | "rename"
        | "face"
        | "assign"
        | "access"
        | "move"
        | "leave"
        | "delete"
        | "delete-birth-project";
      readonly candidate: ZeropsCandidatePresentation;
    }
  | {
      /** A press on the Mate's stage, its main's preview (HQ's Stage): Hold, Follow or Update. */
      readonly kind: "stage";
      readonly key: string;
      readonly orgId: string;
      readonly projectId: string;
      readonly press: StagePress;
    }
  | {
      /** Whether the Mate rings the person, on every device of theirs (`bellMates.ts`). */
      readonly kind: "bell";
      readonly key: string;
      readonly projectId: string;
      readonly rings: boolean;
    }
  | { readonly kind: "none" };

/** The stage presses' labels (design-system.md §2: <Mate>'s app, Out of date, Update). */
const STAGE_MENU_WORDS = {
  hold: "Keep its app as it is",
  follow: "Keep its app up to date",
  update: "Update its app",
  updateBehind: "Update its app (out of date)",
  why: "Its app stays as it is until you update it.",
} as const;

/**
 * The stage presses its state allows (`stage.may`) to a reader who may make them (`verb`): Hold on a
 * stage that follows main; on a held one, Update and Keep it on the latest main. Update says Behind
 * main while a repository is.
 */
export function stageMenuOffers(
  stage: HqNavigationMateStage | undefined,
  verb: MateVerbs["stage"],
  key: string,
  orgId: string | undefined,
  projectId: string,
  busy: boolean,
  awaitsServices = false,
): ReadonlyArray<MateMenuAction> {
  if (stage === undefined || orgId === undefined || verb === "no") return [];
  const offer = (press: StagePress, label: string, why?: string): MateMenuAction => ({
    id: `stage-${press}`,
    label,
    disabled: busy || verb === "held",
    ...(why === undefined ? {} : { why }),
    intent: { kind: "stage", key, orgId, projectId, press },
  });
  const entries: MateMenuAction[] = [];
  if (!awaitsServices && stage.may.includes("update")) {
    entries.push(
      offer("update", stage.behind ? STAGE_MENU_WORDS.updateBehind : STAGE_MENU_WORDS.update),
    );
  }
  if (stage.may.includes("follow")) entries.push(offer("follow", STAGE_MENU_WORDS.follow));
  if (stage.may.includes("hold"))
    entries.push(offer("hold", STAGE_MENU_WORDS.hold, STAGE_MENU_WORDS.why));
  return entries;
}

type MateMenuAction = Omit<ZeropsMenuAction, "onSelect"> & { readonly intent: MateMenuIntent };
export type MateMenuOffer = MateMenuAction | ZeropsMenuSeparator;

function mateFaceOffered(face: MateVerbs["face"], busy: boolean): boolean {
  return face === "offered" && !busy;
}

/** The same birth presses appear on its own row and on its project's Mate. */
export function mateBirthMenuOffers(
  birth: SharedBirth,
  candidate: ZeropsCandidatePresentation | undefined,
  busyKey: string | null,
  orgId: string | undefined,
): ReadonlyArray<MateMenuAction> {
  const key = candidate?.key ?? `birth:${birth.projectId ?? birth.id}`;
  const disabled = busyKey === key;
  const name = birth.intent?.placement.name ?? "Mate";
  const { actions, press } = birthPresentation(birth);
  const entries: MateMenuAction[] = [];

  if (orgId !== undefined && actions.includes("continue-operation")) {
    entries.push({
      id: "continue-operation",
      label: press,
      disabled,
      intent: {
        kind: "continue-operation",
        key,
        orgId,
        id: birth.deletion?.id ?? birth.id,
        ...(birth.deletion !== undefined && birth.projectId !== null
          ? { projectId: birth.projectId }
          : {}),
      },
    });
  }
  if (orgId !== undefined && actions.includes("end-operation")) {
    entries.push({
      id: "end-operation",
      label: "End",
      variant: "destructive",
      disabled,
      intent:
        birth.deletion !== undefined && candidate !== undefined
          ? {
              kind: "end-operation",
              candidate,
              id: birth.deletion.id,
              operationKind: "birth_deletion",
            }
          : {
              kind: "end-birth",
              birth: { birthId: birth.id, appId: birth.appId, orgId, key, name },
            },
    });
  }
  if (birth.deletes === "birth") {
    entries.push({
      id: "delete",
      label: "Delete",
      variant: "destructive",
      disabled,
      ...(birth.deleteSaid === undefined ? {} : { why: birth.deleteSaid }),
      intent: {
        kind: "delete-birth",
        birth: { birthId: birth.id, orgId: orgId ?? "", adopted: birth.adopted === true, name },
      },
    });
  }
  if (birth.deletes === "project" && candidate !== undefined) {
    entries.push({
      id: "delete",
      label: "Delete",
      variant: "destructive",
      disabled,
      intent: { kind: "delete-birth-project", candidate },
    });
  }
  if (birth.deletes === "held") {
    entries.push({
      id: "delete-held",
      label: "Delete",
      variant: "destructive",
      disabled: true,
      why: birth.deleteSaid ?? "Available once its setup finishes or stops",
      intent: { kind: "none" },
    });
  }
  return entries;
}

/** The Mate's entries in display order, using the verbs and operation standing already read. */
export function mateMenuOffers(
  candidate: ZeropsCandidatePresentation,
  tags: Pick<ZeropsMembership, "groupId">,
  deletion: MateDeletion,
  births: {
    readonly open: ReadonlyArray<SharedBirth>;
    readonly candidates: ReadonlyArray<ZeropsCandidatePresentation>;
  },
  busyKey: string | null,
  viewer: {
    readonly orgId: string | undefined;
    readonly state: Pick<MateState, "menu" | "operates" | "verbs" | "held">;
  },
  /** Its row (`mateRow`): the name its Delete says, the server version HQ last heard. */
  row: Pick<MateRowFacts, "name" | "version">,
  /** Whether it rings the person; absent while HQ has not said. */
  rings?: boolean,
): { readonly setupOnly: boolean; readonly entries: ReadonlyArray<MateMenuOffer> } {
  const { orgId, state } = viewer;
  const { key, project } = candidate;
  const busy = busyKey === key;
  const entries: MateMenuOffer[] = [];
  const offerOperation = (
    standing: Parameters<typeof endProjectOperationIntent>[0],
    operationKind: string,
    continueId: string,
    endId: string,
  ) => {
    if (standing.kind === "waiting" && standing.yours && orgId !== undefined) {
      entries.push({
        id: continueId,
        label: standing.press,
        ...(standing.says ? { why: standing.says.line } : {}),
        disabled: busy,
        intent: { kind: "continue-operation", key, orgId, id: standing.id, projectId: project.id },
      });
    }
    const end = endProjectOperationIntent(standing, orgId, project.id);
    if (end !== undefined) {
      entries.push({
        id: endId,
        label: "End",
        variant: "destructive",
        disabled: busy,
        intent: { kind: "end-operation", candidate, id: end.id, operationKind },
      });
    }
  };

  // A deletion awaiting a fresh token takes precedence over every other offer.
  if (deletion.kind === "waiting") {
    offerOperation(deletion, deletion.operationKind, "continue-operation", "end-deletion");
    return { setupOnly: true, entries };
  }
  const { menu, verbs, operates } = state;
  if (menu === "none") return { setupOnly: false, entries };
  if (menu === "outside") {
    entries.push({
      id: "open-in-platform",
      label: "Open in Platform",
      intent: { kind: "open-in-platform", projectId: project.id },
    });
    return { setupOnly: true, entries };
  }
  if (menu === "birth") {
    const birth = births.open.find((entry) => entry.projectId === project.id);
    if (birth !== undefined) {
      const birthCandidate = births.candidates.find(
        (entry) => entry.project.id === birth.projectId,
      );
      entries.push(...mateBirthMenuOffers(birth, birthCandidate, busyKey, orgId));
    }
    return { setupOnly: true, entries };
  }
  const moving = projectMoveOf(project);
  const restarting = mateRestartOf(project);
  const mateOperation = mateProjectChangeOf(project.hq?.operation);
  /** The entry as the one answer about its act draws it: gone where it is never the reader's. */
  const pressed = (
    act: Parameters<typeof matePress>[2],
    entry: Omit<MateMenuAction, "disabled" | "why">,
  ): ReadonlyArray<MateMenuAction> => {
    const answer = matePress(candidate, state.held, act);
    if (answer.kind === "absent") return [];
    const held = answer.kind === "held";
    const why = held ? answer.why : answer.note;
    // One reason holding several is said once, on the first.
    const said = held && entries.some((one) => "why" in one && one.why === why);
    return [
      {
        ...entry,
        disabled: busy || held,
        ...(why === undefined || said ? {} : { why }),
      },
    ];
  };
  const canRetry = operates && mateOperation?.standing.kind === "failed";
  const handingOver = mateHandOverOf(project);
  const deleteAction = () =>
    verbs.delete
      ? pressed("mate_deletion", {
          id: "delete",
          label: deleteMateVerb(row.name),
          variant: "destructive",
          intent: { kind: "delete", candidate },
        })
      : [];
  // A Mate still coming up holds Delete alone.
  if (menu === "setup") {
    return { setupOnly: true, entries: deleteAction() };
  }

  if (
    verbs.start ||
    (canRetry && mateOperation?.kind === "mate_start" && mateStartOwner(candidate) !== null)
  ) {
    entries.push(
      ...pressed("mate_start", {
        id: "start",
        label: "Start",
        intent: { kind: "start", candidate },
      }),
    );
  }
  if (verbs.restart) {
    entries.push(
      ...pressed("mate_restart", {
        id: "restart",
        label: "Restart",
        intent: { kind: "restart", candidate },
      }),
    );
  }
  if (verbs.stop || (canRetry && mateOperation?.kind === "mate_stop")) {
    entries.push(
      ...pressed("mate_stop", {
        id: "stop",
        label: "Stop",
        intent: { kind: "stop", candidate },
      }),
    );
  }
  if (entries.length > 0) entries.push({ id: "quick", separator: true });

  if (verbs.rename) {
    entries.push(
      ...pressed("mate_rename", {
        id: "rename-agent",
        label: "Rename Mate",
        intent: { kind: "rename", candidate },
      }),
    );
  }
  if (mateFaceOffered(verbs.face, busy)) {
    entries.push({
      id: "face",
      label: CHANGE_FACE_VERB,
      disabled: busy,
      intent: { kind: "face", candidate },
    });
  } else if (verbs.face === "held") {
    entries.push({ id: "face", label: CHANGE_FACE_VERB, disabled: true, intent: { kind: "none" } });
  }
  if (rings !== undefined) {
    entries.push({
      id: "bell",
      label: rings ? "Turn off notifications" : "Turn on notifications",
      disabled: busy,
      intent: { kind: "bell", key, projectId: project.id, rings: !rings },
    });
  }
  entries.push(
    ...stageMenuOffers(
      project.hq?.mate?.stage,
      verbs.stage,
      key,
      orgId,
      project.id,
      busy,
      mateServiceAsks(project.hq?.mate, row.name) !== undefined,
    ),
  );
  // HQ's offer of a new start after a failed hand-over is the verb, said as such beside its line.
  const handOverAgain = handingOver.kind === "failed" && handingOver.again === true;
  if (verbs.assign || handOverAgain) {
    entries.push(
      ...pressed("mate_handover", {
        id: handOverAgain ? "again-handover" : "assign",
        label: handOverAgain ? HAND_OVER_AGAIN : HAND_OVER_VERB,
        intent: { kind: "assign", candidate },
      }),
    );
  }
  if (verbs.access) {
    entries.push({
      id: "access",
      label: "Project access…",
      disabled: busy,
      intent: { kind: "access", candidate },
    });
  }
  offerOperation(moving, "project_move", "continue-move", "end-move");
  offerOperation(restarting, "mate_restart", "continue-restart", "end-restart");
  if (mateOperation !== undefined) {
    offerOperation(
      mateOperation.standing,
      mateOperation.kind,
      "continue-mate-change",
      "end-mate-change",
    );
  }
  offerOperation(handingOver, "mate_handover", "continue-handover", "end-handover");
  if (verbs.move !== "no") {
    entries.push(
      ...pressed("project_move", {
        id: "move",
        label: tags.groupId === undefined ? "Move to a project" : "Change project or role",
        intent: { kind: "move", candidate },
      }),
    );
  }
  if (verbs.leave !== "no") {
    entries.push(
      ...pressed("detach", {
        id: "leave",
        label: "Leave the project",
        intent: { kind: "leave", candidate },
      }),
    );
  }
  const deletePresses = deleteAction();
  if (deletePresses.length > 0)
    entries.push({ id: "delete-apart", separator: true }, ...deletePresses);
  if (row.version !== undefined) {
    entries.push(
      { id: "version", separator: true },
      {
        id: "server-version",
        label: `Server ${row.version}`,
        disabled: true,
        intent: { kind: "none" },
      },
    );
  }
  return { setupOnly: false, entries };
}

/** A press beside a stopped or failed operation's line: End, Continue, or a new hand-over. */
export type MateOperationWord = "End" | "Continue" | typeof HAND_OVER_AGAIN;

/**
 * The presses HQ offers for a Mate's stopped or failed operation (`offerOperation`, a failed
 * hand-over's `again`), out of its menu's entries: End, then Continue or Hand over again, a held one
 * left out. The Mate's page, its card and its menu row draw these
 * beside the stopped line, so every line that says an operation stopped carries what HQ offers for it.
 */
export function mateOperationPresses<
  Action extends { readonly id: string; readonly disabled?: boolean | undefined },
>(
  entries: ReadonlyArray<Action | ZeropsMenuSeparator>,
): ReadonlyArray<Action & { readonly word: MateOperationWord }> {
  return entries
    .filter(
      (entry): entry is Action =>
        !("separator" in entry) &&
        !entry.disabled &&
        (entry.id.startsWith("continue-") ||
          entry.id.startsWith("end-") ||
          entry.id.startsWith("again-")),
    )
    .map((entry): Action & { readonly word: MateOperationWord } => ({
      ...entry,
      word: entry.id.startsWith("continue-")
        ? ("Continue" as const)
        : entry.id.startsWith("again-")
          ? HAND_OVER_AGAIN
          : ("End" as const),
    }))
    .sort((left, right) => Number(left.word !== "End") - Number(right.word !== "End"));
}
