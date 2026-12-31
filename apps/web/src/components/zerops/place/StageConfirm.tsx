/**
 * *Add a Stage*, in `AddPlaceDialog`'s slots: its line says what the Stage shows; its name is the
 * one thing asked, a full-width field with what the press creates said under it; then what it costs
 * and who can open it (`Change…` opens the access list in place); where the way on is elsewhere a
 * notice (only as a Git branch, what HQ found, the project limit, no setup files); its source,
 * rule and own Mate under *More options*, which names on its trigger what differs from the
 * defaults. Why the press waits is said once (`stageSays`). Drawn the same by the app's sheet host
 * and by the design pages.
 */
import { TriangleAlertIcon } from "lucide-react";
import { useId, useState, type ReactNode, type Ref } from "react";

import {
  ADD_STAGE_WORDS,
  placeCreates,
  stageDialogLine,
  stageOpenedBy,
  stageOptionsChanged,
  stageSays,
} from "~/zerops/addPlace.logic";
import { stageSetupMissing, type SetupReread, type StageSheetModel } from "~/zerops/addStage.logic";
import type { StageDraft } from "~/zerops/stage.logic";

import { Alert, AlertDescription, AlertTitle } from "../../ui/alert";
import { InlineButton } from "../../ui/button";
import { Fact, Facts } from "../../ui/facts";
import { Input } from "../../ui/input";
import { HqProblems } from "../review/HqProblems";
import { StageFormBare } from "../stage/StageForm";
import { AddPlaceDialog } from "./AddPlaceDialog";
import { PlaceField } from "./PlaceField";

type Problems = Parameters<typeof HqProblems>[0]["problems"];

export function StageConfirm({
  project,
  model,
  draft,
  name,
  zeropsName,
  sending,
  form,
  access,
  ownMate,
  onGit,
  findings,
  limit,
  optionsOpen,
  branchProblem = false,
  reread,
  onDetails,
  onPress,
  onCancel,
  headingRef,
}: {
  readonly project: string;
  /** The sheet as HQ's answers stand (`stageSheetNow`): its press, why it waits or was refused. */
  readonly model: StageSheetModel;
  /** What the person chose so far: its line and *More options*' trigger follow it. */
  readonly draft: StageDraft;
  readonly name: {
    readonly onChange: (value: string) => void;
    /** Why the typed name cannot be sent (`stageNameProblem`), said under the field. */
    readonly problem: string | undefined;
    /** The name is another place's of the project (`stageNameTaken`). */
    readonly taken: boolean;
    readonly disabled?: boolean | undefined;
  };
  /** The Zerops project the press makes (`stageProjectName`); `undefined` while read. */
  readonly zeropsName: string | undefined;
  readonly sending: boolean;
  /** Under *More options*: its source and rule (`StageDraftForm`) and its own Mate. */
  readonly form: ReactNode;
  readonly ownMate: ReactNode;
  /** *Who can open it*: how many and the first few by name (`draftNames`), the access list
   * `Change…` opens, and whether it was changed. */
  readonly access: {
    readonly names: ReactNode;
    readonly list: ReactNode;
    readonly changed: boolean;
    /** Drawn open, as a design state shows it. */
    readonly opened?: boolean | undefined;
  };
  /** The Git form, where only a Git branch can be a Stage here (`model.gitOnly`). */
  readonly onGit?: (() => void) | undefined;
  readonly findings?: Problems;
  /** Zerops' project limit (`CreditForecastLine`): while it stands the press waits. */
  readonly limit?: ReactNode;
  readonly optionsOpen?: boolean | undefined;
  /** The branch typed under *More options* cannot be sent: the fold opens on it and the press waits. */
  readonly branchProblem?: boolean | undefined;
  /** Reads the setup files again, where they could not be read (`setupReread`). */
  readonly reread?: SetupReread | undefined;
  /** A stopped set-up's steps, where the last one stopped. */
  readonly onDetails?: (() => void) | undefined;
  readonly onPress: () => void;
  readonly onCancel: () => void;
  readonly headingRef?: Ref<HTMLHeadingElement> | undefined;
}) {
  const id = useId();
  const [listOpen, setListOpen] = useState(access.opened === true);
  const { press } = model;
  const limited = limit !== undefined && limit !== null;
  const gitOnly = model.gitOnly === true && onGit !== undefined;
  const missing = stageSetupMissing(model);
  const says = stageSays({
    sending,
    refused: model.refused,
    gitOnly,
    findings: findings !== undefined && findings.length > 0,
    limit: limited,
    setupMissing: missing,
    field:
      name.problem !== undefined
        ? name.taken
          ? "name-taken"
          : "name"
        : branchProblem
          ? "branch"
          : undefined,
    hold: missing ? undefined : model.hold,
    again: reread,
    stopped: onDetails !== undefined,
  });
  const creates = placeCreates(zeropsName, model.stage.creates);
  const notice =
    says.notice === "git-only" ? (
      <Alert surface="tint">
        <AlertDescription>{ADD_STAGE_WORDS.gitOnly}</AlertDescription>
      </Alert>
    ) : says.notice === "findings" ? (
      <HqProblems asked={press?.act === "ask-to-fix"} problems={findings} />
    ) : says.notice === "limit" ? (
      limit
    ) : says.notice === "setup-missing" ? (
      <Alert icon={<TriangleAlertIcon aria-hidden="true" />} surface="tint" variant="warning">
        <AlertTitle>{ADD_STAGE_WORDS.setupMissing.title}</AlertTitle>
        <AlertDescription>{ADD_STAGE_WORDS.setupMissing.line}</AlertDescription>
      </Alert>
    ) : undefined;
  const fieldsOff = sending || name.disabled === true;
  return (
    <AddPlaceDialog
      ask={
        gitOnly ? undefined : (
          <PlaceField
            error={name.problem}
            hint={creates === undefined ? undefined : `Creates ${creates}.`}
            id={id}
            label="Name"
          >
            <Input
              aria-describedby={`${id}-line`}
              aria-invalid={name.problem === undefined ? undefined : true}
              autoComplete="off"
              disabled={fieldsOff}
              id={id}
              onChange={(event) => name.onChange(event.currentTarget.value)}
              onKeyDown={(event) => {
                // Enter keeps the name, never sends the dialog around it.
                if (event.key === "Enter") event.preventDefault();
              }}
              spellCheck={false}
              value={draft.name}
            />
          </PlaceField>
        )
      }
      foot={says.foot}
      headingRef={headingRef}
      line={stageDialogLine(project, draft)}
      makes={
        gitOnly ? undefined : (
          <div className="grid min-w-0 gap-3">
            <Facts size="body">
              {model.stage.costs === undefined || model.stage.costs === "" ? null : (
                <Fact label="Costs">{model.stage.costs}</Fact>
              )}
              <Fact label="Who can open it">
                {stageOpenedBy(project, access.changed)}
                <span className="block text-muted-foreground">
                  {access.names}
                  {"  "}
                  {/* The list folds again from where it opened, at every width. */}
                  <InlineButton
                    aria-expanded={listOpen}
                    disabled={fieldsOff}
                    onClick={() => setListOpen(!listOpen)}
                  >
                    {listOpen ? "Done" : "Change…"}
                  </InlineButton>
                </span>
              </Fact>
            </Facts>
            {/* A long list scrolls in its own room, so the press stays in reach (Fable §4's list). */}
            {listOpen ? (
              <div className="max-h-80 min-w-0 overflow-y-auto">{access.list}</div>
            ) : null}
          </div>
        )
      }
      more={
        gitOnly
          ? undefined
          : {
              said: stageOptionsChanged(draft),
              open: optionsOpen === true || branchProblem,
              children: (
                <StageFormBare>
                  {form}
                  {ownMate}
                </StageFormBare>
              ),
            }
      }
      notice={notice}
      onCancel={onCancel}
      onDetails={onDetails}
      onPress={gitOnly ? onGit : onPress}
      press={
        gitOnly
          ? {
              label: ADD_STAGE_WORDS.git,
              working: ADD_STAGE_WORDS.git,
              sending: false,
              held: false,
            }
          : {
              label: press?.label ?? ADD_STAGE_WORDS.press,
              working: press?.act === "add" ? ADD_STAGE_WORDS.working : (press?.label ?? ""),
              sending,
              // A name or branch the field says no to holds the press with it.
              held:
                press === undefined ||
                press.held ||
                limited ||
                name.problem !== undefined ||
                branchProblem,
            }
      }
      title={ADD_STAGE_WORDS.title(project)}
    />
  );
}
