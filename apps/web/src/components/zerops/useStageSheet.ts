/**
 * The *Add a Stage* sheet's reads and presses (`StageSheet`): HQ's answers as they stand now
 * (`stageSheetNow`), the press here from sent to set up or stopped, what HQ found where it refused,
 * and its steps as the `add-stage` process. One per open sheet.
 */
import {
  pressWhy,
  projectPress,
  operationFailureWords,
  type HqOperationStanding,
  PRESS_UNCONFIRMED,
  projectPressRefused,
} from "@t3tools/client-runtime/data";
import { problemSaid, problemsFix } from "@t3tools/client-runtime/zerops/hq";
import type { AddStageProcess } from "@t3tools/client-runtime/zerops/work/processSteps";
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { newMateTint } from "@t3tools/client-runtime/zerops";
import { MATE_SHAPE_OF_TINT } from "@t3tools/shared/brand";
import { Atom } from "effect/reactivity";
import { useMemo, useState } from "react";

import { useAccountOrgId } from "~/zerops/accountData";
import {
  movedAnswers,
  SETUP_MOVED,
  setupReread,
  stageReread,
  sheetOperation,
  stageMoved,
  stageFilesNow,
  stageSheet,
  stageSheetNow,
  stageStandingOf,
  type StageRecipeMoved,
} from "~/zerops/addStage.logic";
import {
  draftSource,
  NEW_STAGE_DRAFT,
  newStageName,
  stageDraftProblem,
  stageDraftSaid,
  stageStartOf,
  type StageDraft,
} from "~/zerops/stage.logic";
import { makerOf } from "~/zerops/putLive.logic";
import { useFixMates } from "~/zerops/fixMates";
import { useAskMateToFix } from "~/zerops/fixRequest";
import { useCompactProjectFlows } from "~/zerops/projectFlows";
import { useProjectInventoryEntry } from "~/zerops/projectsInventory";
import { useEnvironmentOffers } from "~/zerops/useAddEnvironment";
import {
  useEnvironmentCreation,
  useEnvironmentCreationActivity,
} from "~/zerops/useEnvironmentCreation";
import { applicationPlaceOperationsAtom } from "~/zerops/useEnvironmentOperation";
import { useNowMs } from "~/zerops/useNowMs";
import { useReleaseSheetReader } from "~/zerops/useReleaseSheet";
import { useStageFile } from "~/zerops/useStageFile";
import { useZeropsGroupRecipe } from "~/zerops/useZeropsGroupRecipe";

import type { StageSheet } from "./StageSheet";
import { endOperationIntent } from "./ZeropsOperationEnd.logic";
import { useOperationPresses } from "~/zerops/useOperationPresses";

/** A press on its way to HQ: no operation of HQ's is its yet. */
const NO_STANDING: HqOperationStanding = { kind: "none" };

/**
 * The choices of the last Stage pressed on this device, by organization and project: the dialog
 * closes as HQ takes the press, so a stopped run's *Start again* offers what was chosen, not the
 * form as it first opens. HQ's operation carries no plan to read them back from.
 */
const pressedStageAtom = Atom.family((_key: string) =>
  Atom.keepAlive(
    Atom.make<{ readonly draft: StageDraft; readonly chosen: AccessHeld["chosen"] } | undefined>(
      undefined,
    ),
  ),
);
import { proposedEnvironmentName } from "./ZeropsEnvironmentCreationDialog.logic";
import type { AccessHeld } from "./projects/ProjectAccessChips";

const NO_CHANGES: AccessHeld["chosen"] = [];

/**
 * What the Stage sheet reads of the project: its inventory entry and
 * flow, what HQ offers to add, its setup file, the operation HQ runs on
 * the application while it is under way, and the account's one creation every Stage starts through.
 */
export function useSheetProject(groupId: string) {
  const entry = useProjectInventoryEntry(groupId);
  const flow = useCompactProjectFlows(useMemo(() => [groupId], [groupId])).flows.get(groupId);
  const offers = useEnvironmentOffers()(groupId);
  const recipe = useZeropsGroupRecipe({ appId: groupId, tier: "stage", enabled: true });
  const places = useAtomValue(applicationPlaceOperationsAtom(groupId));
  const adding = projectPress(places, "add_stage");
  const create = useEnvironmentCreation();
  return { entry, flow, offers, recipe, places, running: pressWhy(adding), adding, create };
}

type SheetProject = ReturnType<typeof useSheetProject>;

/** The face of a Stage's own Mate: the tint its name gets among the account's, and that tint's shape. */
function stageMateFace(
  environments: NonNullable<SheetProject["entry"]>["environments"],
  name: string,
) {
  const tint = newMateTint(
    environments.flatMap(({ item }) => (item === undefined ? [] : [item])),
    name,
  );
  return { tint, shape: MATE_SHAPE_OF_TINT[tint] };
}

/** The Zerops project a Stage's press makes: its name from the project's and the Stage's. */
function stageProjectName(
  { group, environments }: Pick<NonNullable<SheetProject["entry"]>, "group" | "environments">,
  draft: StageDraft,
): string {
  return proposedEnvironmentName({
    groupName: group.name,
    roleLabel: draft.name.trim(),
    taken: environments.flatMap(({ item }) => (item === undefined ? [] : [item.project.name])),
  });
}

/** What a Stage's press asks of the account's creation: its project's name, its people, its start. */
function stageCreation(
  { group, environments }: NonNullable<SheetProject["entry"]>,
  tier: NonNullable<SheetProject["recipe"]["tier"]>,
  accessChanges: AccessHeld["chosen"],
  draft: StageDraft,
  stage: NonNullable<ReturnType<typeof stageStartOf>>,
): Parameters<SheetProject["create"]>[0] {
  return {
    group,
    role: "stage",
    choice: {
      name: stageProjectName({ group, environments }, draft),
      // Its own Mate: HQ births the Stage as a Mate (`devstage`), with the source and rule chosen.
      withAgent: draft.ownMate,
      ...(draft.ownMate ? { face: stageMateFace(environments, draft.name) } : {}),
      recipe: tier,
      accessChanges,
      stage,
    },
  };
}

/**
 * The press here: sent, or taken. `before` is the stopped set-up HQ showed as it was pressed, so
 * its stop is not read as this press's; `stages`, the Stages the application held once HQ took
 * it, so a new one there is this one, set up.
 */
type StagePress =
  | { readonly kind: "idle" }
  | {
      readonly kind: "sending";
      readonly at: number;
      readonly before: string | undefined;
      readonly model: ReturnType<typeof stageSheet>;
    }
  | {
      readonly kind: "started";
      readonly model: ReturnType<typeof stageSheet>;
      readonly at: number;
      readonly before: string | undefined;
      readonly stages: number;
      /** HQ's operation for it: the row shows the press once navigation carries this id. A Stage
       * born with its own Mate is HQ's birth, drawn where Mates are: nothing to wait for. */
      readonly id: string | undefined;
    }
  | {
      readonly kind: "refused";
      /** The source and setup files it was about: another branch or commit answers for itself. */
      readonly about: string;
      readonly reason: string;
      /** What HQ found where it refused on the setup files. */
      readonly problems?: Parameters<typeof StageSheet>[0]["findings"];
      /** The setup files moved: HQ answered with the ones the Stage gets now. */
      readonly moved?: true;
    };

/**
 * `follows`: opened from the row of a Stage being created, so the run under way is this sheet's
 * to show, whichever device pressed it; else such a run is another Stage's and holds the press.
 */
export function useStageSheet(groupId: string, follows: boolean | string = false) {
  const { entry, flow, offers, recipe, places, adding, create } = useSheetProject(groupId);
  const now = useNowMs();
  const { personOf, readerAt } = useReleaseSheetReader();
  const reader = readerAt(now);
  // Asked to fix what HQ found: the reader's own Mate in the project, the one they used last.
  const [asker] = useFixMates({ projectId: groupId, groupId });
  const askMateToFix = useAskMateToFix();
  const [press, setPress] = useState<StagePress>({ kind: "idle" });
  // Its name, source and rule as typed; what is wrong with them is said once Add was pressed.
  // Until typed, it is the next free `Stage` name from main on every push: a real name, kept as is.
  const [edited, setDraft] = useState<StageDraft | undefined>(undefined);
  const [tried, setTried] = useState(false);
  const [moved, setMoved] = useState<StageRecipeMoved | undefined>(undefined);
  // Whose access to it was changed in the sheet; `null` before anything was.
  const [chosen, choose] = useState<AccessHeld["chosen"] | null>(null);
  // Every environment's name, and those being created beside it (HQ: environment_name_taken).
  const { naming } = useEnvironmentCreationActivity();
  const taken = [
    ...(flow?.environmentInputs.map(({ environment }) => environment) ?? []),
    ...(naming.get(groupId) ?? []),
  ];
  const stages = flow?.environmentInputs.filter(({ tier }) => tier === "stage").length ?? 0;
  const orgId = useAccountOrgId();
  const pressedKey = `${orgId ?? ""}:${groupId}`;
  const lastPressed = useAtomValue(pressedStageAtom(pressedKey));
  const keepPressed = useAtomSet(pressedStageAtom(pressedKey));
  // The Stage's set-up as HQ shows it to every device, whoever pressed it.
  const pressed = press.kind === "sending" || press.kind === "started";
  // This sheet's own Stage's creation (`sheetOperation`); another Stage being created goes on
  // beside it and holds nothing (Karel #1372).
  const operation = sheetOperation({
    app: places,
    pressedId: press.kind === "started" ? press.id : undefined,
    follows: press.kind === "sending" ? false : follows,
  });
  const standing = press.kind === "sending" ? NO_STANDING : stageStandingOf(operation);
  // Its maker's Continue of a set-up that waits for them, and the End HQ offers the reader of it:
  // one press each, said and held from the account's state of it (`useOperationPresses`).
  const waiting = useOperationPresses(
    standing.kind === "waiting" && orgId !== null
      ? { kind: "continue-operation", orgId, id: standing.id, appId: groupId }
      : undefined,
    endOperationIntent(standing, orgId ?? undefined, groupId),
    standing.kind === "waiting" ? standing.press : undefined,
  );
  const stageOperation = standing.kind === "none" ? undefined : operation;
  const going = standing.kind === "going" || standing.kind === "needs";
  // Stopped, on any device: why, on its step, and the press offered again. One stopped before the
  // press here is not this press's.
  const stopped =
    standing.kind === "failed" && !(pressed && press.before === standing.id)
      ? standing.failure
      : undefined;
  // After a stop, what was pressed on this device; else the next free `Stage` from main.
  const again = stopped === undefined ? undefined : lastPressed;
  const draft = edited ?? again?.draft ?? { ...NEW_STAGE_DRAFT, name: newStageName(taken, stages) };
  // A Stage with its own Mate goes to HQ as a Mate's Create: a lost or late answer stands there.
  const asMate = draft.ownMate ? projectPress(places, "add_mate") : undefined;
  const lost = asMate !== undefined && pressWhy(asMate) === PRESS_UNCONFIRMED;
  const running = lost ? PRESS_UNCONFIRMED : pressWhy(adding);
  const lateRefusal = projectPressRefused(adding) ?? (asMate && projectPressRefused(asMate));
  const changes = chosen ?? again?.chosen ?? NO_CHANGES;
  const problem = stageDraftProblem(draft, taken);
  const done = press.kind === "started" && standing.kind === "none" && stages > press.stages;
  // The confirm holds its press until HQ's record shows the run, and no clock lets go of it: the
  // Stage's row is drawn from HQ's environment list, which can arrive seconds after the operation
  // itself (measured on production 12-20: the operation at 1.5 s, the row at 3.5 s), so the new
  // Stage in that list lets go, or the operation's outcome: its stop, or its wait on its maker.
  const held =
    press.kind === "started" &&
    press.id !== undefined &&
    stages <= press.stages &&
    stopped === undefined &&
    standing.kind !== "waiting";
  const project = entry?.group.name ?? "the project";
  const branchFile = useStageFile(groupId, draft);
  const read = { recipe, file: branchFile.file };
  const files = stageFilesNow(read, moved, draft);
  const { state, tier } = files.recipe;
  const about = JSON.stringify([draftSource(draft), files.recipeHead]);
  // One whose files moved stands by the files HQ answered with (`movedAnswers`).
  const refusal =
    press.kind === "refused" && (press.moved === true || press.about === about) ? press : undefined;
  const findings = refusal?.problems;
  const model =
    pressed && stopped === undefined
      ? press.model
      : stageSheet({ project, recipe: state, tierFacts: tier?.tierFacts, file: files.file });
  // Its maker as HQ's operation names them, on any device: "You" only for the reader. HQ names
  // every environment start's maker (`madeBy`, mate-hq ee3653be63), Stage and Production alike.
  const maker =
    stageOperation === undefined
      ? undefined
      : makerOf(stageOperation.madeBy, reader.person, personOf);
  const sheet = stageSheetNow(model, {
    // Taken, and not yet shown by HQ's navigation either way: still under way.
    pressedHere: pressed && !done && stopped === undefined && standing.kind !== "waiting",
    standing,
    maker: maker?.name,
    done,
    // The project's rename or deletion refuses this start (`operation_in_flight`).
    otherSetup: running !== undefined && !going ? running : false,
    zeropsStage: offers?.zerops?.stage,
    waits: entry === undefined || flow === undefined ? "Reading the project…" : undefined,
    refused:
      refusal !== undefined && (refusal.moved !== true || movedAnswers(moved, draft))
        ? refusal.reason
        : lateRefusal,
    blocked:
      findings === undefined || findings.length === 0
        ? undefined
        : findings.some((problem) => problemSaid(problem).asksMate)
          ? "mate"
          : "person",
    asker: asker?.name,
  });
  /** The press: `true` once HQ took it, so its dialog closes and the row carries the run. */
  const add = async (): Promise<boolean> => {
    const stage = stageStartOf(draft, files.recipeHead);
    if (entry === undefined || sheet.press?.act !== "add" || sheet.press.held || sheet.press.sent)
      return false;
    // What the draft lacks is said first: a Stage without its branch's name has no file to read yet.
    setTried(true);
    if (problem !== undefined || tier === undefined || stage === undefined) return false;
    const before = standing.kind === "failed" ? standing.id : undefined;
    // What was pressed is what stays: the next free name moves on as the Stage it names arrives.
    setDraft(draft);
    if (changes !== chosen) choose(changes);
    keepPressed({ draft, chosen: changes });
    setPress({ kind: "sending", at: now, before, model });
    const run = await create(stageCreation(entry, tier, changes, draft, stage));
    const answered = run.kind === "refused" ? run.recipe : undefined;
    if (answered !== undefined) setMoved(stageMoved(answered, draft, read));
    setPress(
      run.kind !== "refused"
        ? {
            kind: "started",
            model,
            at: now,
            before,
            stages,
            id: run.kind === "started" ? run.operationId : undefined,
          }
        : run.reason === null
          ? { kind: "idle" }
          : answered !== undefined
            ? { kind: "refused", about, reason: SETUP_MOVED, moved: true }
            : { kind: "refused", about, reason: run.reason, problems: run.problems },
    );
    return run.kind !== "refused";
  };
  const askToFix = () => {
    const fix = findings === undefined ? undefined : problemsFix(findings);
    if (asker !== undefined && fix !== undefined) askMateToFix(asker.mateProjectId, fix.problem);
  };
  // Who started it: the reader, pressed here; else its maker where HQ names one, from any device.
  // While its press stands sent (`sheet.press.sent`), the press is the step: no Started row yet.
  const sent = sheet.press?.sent === true && pressed;
  const started =
    pressed && standing.kind !== "waiting"
      ? sent
        ? undefined
        : { by: reader.person, at: new Date(press.at).toISOString() }
      : (going || standing.kind === "waiting") &&
          stageOperation !== undefined &&
          maker !== undefined
        ? { by: maker, at: stageOperation.acceptedAt }
        : undefined;
  const process: AddStageProcess = {
    process: "add-stage",
    ...(started === undefined ? {} : { started }),
    mayPress: sheet.press !== undefined || sheet.end === true,
    // Stopped for the reader: their step holds what moves it on, their Continue or HQ's End.
    waitsOnReader: sheet.press?.act === "continue" || sheet.end === true,
    setup:
      stopped !== undefined
        ? { state: "failed", cause: operationFailureWords(stopped, "environment") }
        : done
          ? { state: "done" }
          : standing.kind === "waiting"
            ? { state: "next" }
            : sent
              ? { state: "now", since: press.at }
              : started !== undefined
                ? { state: "now", since: Date.parse(started.at) }
                : { state: "next" },
    parts: sheet.stage.creates?.map(({ hostname }) => hostname) ?? [],
  };
  /** Its maker's Continue of a set-up that waits for them. */
  const proceed = () => waiting.continue?.press();
  /** The End HQ offers of a set-up that waits for its maker, where it offers it to the reader. */
  const end = waiting.end?.press;
  // Sent: what was asked stays as it was asked.
  const asked = pressed && stopped === undefined;
  const said = stageDraftSaid(draft, taken, { tried, sent: asked });
  const form = { draft, onDraft: setDraft, problem: said.problem, disabled: asked };
  return {
    sheet,
    /** Reads the setup files again, where they could not be read. */
    reread: setupReread(
      sheet.hold,
      stageReread(branchFile.file, draft.ownMate, branchFile.reread, recipe),
    ),
    /** The Zerops project the press makes, from the typed name; `undefined` while read. */
    zeropsName: entry === undefined ? undefined : stageProjectName(entry, draft),
    /** The typed name is another place's of the project. */
    nameTaken: said.nameTaken,
    /** Pressed here and on its way to HQ: the press says its working word. */
    sending: press.kind === "sending" || held,
    /** Taken, and its row shows it (or it waited long enough): its confirm closes. */
    onRow: press.kind === "started" && !held,
    project,
    process,
    reader,
    findings,
    add,
    askToFix,
    proceed,
    end,
    /** The Continue and End of a set-up that waits: their words, hold and what HQ said of them. */
    waiting,
    form,
    access: { chosen: changes, choose },
  };
}
