/**
 * The *Add a Stage* sheet's reads and presses (`StageSheet`): HQ's answers as they stand now
 * (`stageSheetNow`), the press here from sent to set up or stopped, what HQ found where it refused,
 * and its steps as the `add-stage` process. One per open sheet.
 */
import { operationFailureWords, hqOperationOf } from "@t3tools/client-runtime/data";
import { problemSaid, problemsFix } from "@t3tools/client-runtime/zerops/hq";
import type { AddStageProcess } from "@t3tools/client-runtime/zerops/work/processSteps";
import { useAtomValue } from "@effect/atom-react";
import { useMemo, useState } from "react";

import { stageSheet, stageSheetNow } from "~/zerops/addStage.logic";
import { useFixMates } from "~/zerops/fixMates";
import { useAskMateToFix } from "~/zerops/fixRequest";
import { useCompactProjectFlows } from "~/zerops/projectFlows";
import { useProjectInventoryEntry } from "~/zerops/projectsInventory";
import { useEnvironmentOffers } from "~/zerops/useAddEnvironment";
import { useEnvironmentCreation } from "~/zerops/useEnvironmentCreation";
import { applicationOperationAtom } from "~/zerops/useEnvironmentOperation";
import { useNowMs } from "~/zerops/useNowMs";
import { useReleaseSheetReader } from "~/zerops/useReleaseSheet";
import { useZeropsGroupRecipe } from "~/zerops/useZeropsGroupRecipe";

import { useDraftPeople } from "./projects/ProjectPeople";
import type { StageSheet } from "./StageSheet";
import {
  PEOPLE_UNREADABLE,
  proposedEnvironmentName,
  READING_PEOPLE,
} from "./ZeropsEnvironmentCreationDialog.logic";

/**
 * What the Stage sheet and the project's own form read of the project: its inventory entry and
 * flow, what HQ offers to add, the people the Stage gets, its setup file, the operation HQ runs on
 * the application while it is under way, and the account's one creation every Stage starts through.
 */
export function useSheetProject(groupId: string) {
  const entry = useProjectInventoryEntry(groupId);
  const flow = useCompactProjectFlows(useMemo(() => [groupId], [groupId])).flows.get(groupId);
  const offers = useEnvironmentOffers()(groupId);
  // The Stage gets the project's people at their level there, as the project's own form gives it.
  const people = useDraftPeople(groupId, "stage");
  const recipe = useZeropsGroupRecipe({ appId: groupId, tier: "stage", enabled: true });
  const operation = useAtomValue(applicationOperationAtom(groupId));
  const running =
    operation !== undefined && hqOperationOf(operation, operation.kind).kind === "going"
      ? operation
      : undefined;
  const create = useEnvironmentCreation();
  return { entry, flow, offers, people, recipe, operation, running, create };
}

type StagePress =
  | { readonly kind: "idle" }
  | { readonly kind: "sending"; readonly at: number }
  /** HQ took it; the Stages the application held then, so a new one there is this one, set up. */
  | { readonly kind: "started"; readonly at: number; readonly stages: number }
  | {
      readonly kind: "refused";
      readonly reason: string;
      /** What HQ found where it refused on the setup files. */
      readonly problems?: Parameters<typeof StageSheet>[0]["findings"];
    };

export function useStageSheet(groupId: string) {
  const { entry, flow, offers, people, recipe, operation, running, create } =
    useSheetProject(groupId);
  const now = useNowMs();
  const { personOf, readerAt } = useReleaseSheetReader();
  const reader = readerAt(now);
  // Asked to fix what HQ found: the reader's own Mate in the project, the one they used last.
  const [asker] = useFixMates({ projectId: groupId, groupId });
  const askMateToFix = useAskMateToFix();
  const [press, setPress] = useState<StagePress>({ kind: "idle" });
  const stageOperation =
    operation?.kind === "environment" && operation.tier === "stage" ? operation : undefined;
  const going = running?.kind === "environment" && running.tier === "stage";
  // Stopped after the press here: why, on its step, and the press offered again.
  const stopped = press.kind === "started" ? stageOperation?.failure : undefined;
  const stages = flow?.environmentInputs.filter(({ tier }) => tier === "stage").length ?? 0;
  const done = press.kind === "started" && !going && stopped === undefined && stages > press.stages;
  const findings = press.kind === "refused" ? press.problems : undefined;
  const project = entry?.group.name ?? "the project";
  const model = stageSheet({ project, recipe: recipe.state, yaml: recipe.tier?.yaml });
  const sheet = stageSheetNow(model, {
    // Taken, and not yet shown by HQ's navigation either way: still under way.
    pressedHere: press.kind === "sending" || (press.kind === "started" && !done && !stopped),
    going,
    done,
    // Another operation HQ runs on the application refuses this start (`operation_in_flight`).
    otherSetup: running !== undefined && !going,
    zeropsStage: offers?.zerops?.stage,
    waits:
      entry === undefined || flow === undefined
        ? "Reading the project…"
        : people.kind === "failed"
          ? PEOPLE_UNREADABLE
          : people.kind === "reading"
            ? READING_PEOPLE
            : undefined,
    refused: press.kind === "refused" ? press.reason : undefined,
    blocked:
      findings === undefined || findings.length === 0
        ? undefined
        : findings.some((problem) => problemSaid(problem).asksMate)
          ? "mate"
          : "person",
    asker: asker?.name,
  });
  const add = async () => {
    if (press.kind === "sending" || entry === undefined || recipe.tier === undefined) return;
    if (people.kind !== "ready") return;
    const { group, environments } = entry;
    setPress({ kind: "sending", at: now });
    const run = await create({
      group,
      environments: environments.flatMap(({ item }) => (item === undefined ? [] : [{ item }])),
      role: "stage",
      choice: {
        name: proposedEnvironmentName({
          groupName: group.name,
          roleLabel: "stage",
          taken: environments.flatMap(({ item }) =>
            item === undefined ? [] : [item.project.name],
          ),
        }),
        withAgent: false,
        recipe: recipe.tier,
        userRoles: people.userRoles,
      },
    });
    setPress(
      run.kind !== "refused"
        ? { kind: "started", at: now, stages }
        : run.reason === null
          ? { kind: "idle" }
          : { kind: "refused", reason: run.reason, problems: run.problems },
    );
  };
  const askToFix = () => {
    const fix = findings === undefined ? undefined : problemsFix(findings);
    if (asker !== undefined && fix !== undefined) askMateToFix(asker.mateProjectId, fix.problem);
  };
  // Who started it: the reader, pressed here; else its maker where HQ names one, from any device.
  const started =
    press.kind === "sending" || press.kind === "started"
      ? { by: reader.person, at: new Date(press.at).toISOString() }
      : going && stageOperation !== undefined
        ? {
            by:
              (stageOperation.madeBy === undefined ? undefined : personOf(stageOperation.madeBy)) ??
              reader.person,
            at: stageOperation.acceptedAt,
          }
        : undefined;
  const process: AddStageProcess = {
    process: "add-stage",
    ...(started === undefined ? {} : { started }),
    mayPress: sheet.press !== undefined,
    setup:
      stopped !== undefined
        ? { state: "failed", cause: operationFailureWords(stopped) }
        : done
          ? { state: "done" }
          : started !== undefined
            ? { state: "now", since: Date.parse(started.at) }
            : { state: "next" },
    parts: sheet.stage.creates?.map(({ hostname }) => hostname) ?? [],
  };
  return { sheet, project, process, reader, findings, add, askToFix };
}
