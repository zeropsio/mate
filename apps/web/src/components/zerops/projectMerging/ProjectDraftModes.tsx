import { changePressWords, type ApplicationLadder } from "@t3tools/client-runtime/zerops";
import type { DraftModeRows } from "@t3tools/client-runtime/zerops/draftModes";
import type { HqDraftModeValue } from "@t3tools/shared/hqModes";
import { useId, useState } from "react";

import { Alert, AlertAction, AlertDescription } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import { Failure } from "~/components/ui/failure";
import { RadioGroup, RadioRow } from "~/components/ui/radio-group";
import { Spinner } from "~/components/ui/spinner";
import { Switch } from "~/components/ui/switch";
import { Text } from "~/components/ui/text";
import type { AppDraftModeControls } from "~/zerops/useAppDraftModes";
import { draftModeReason, DRAFT_MODE_HASH } from "./projectMerging.logic";

export function ProjectDraftModes({
  modes,
  controls,
  ladder,
  mergers,
  nameOf,
  initialConfirmation,
  show = "all",
}: {
  readonly modes: DraftModeRows;
  readonly controls: AppDraftModeControls;
  readonly ladder?: ApplicationLadder | undefined;
  readonly mergers: ReadonlyArray<string> | null;
  readonly nameOf: (id: string) => string | undefined;
  readonly initialConfirmation?: HqDraftModeValue | undefined;
  readonly show?: "all" | "drafts" | "automatic";
}) {
  const modeHeading = useId();
  const automaticHeading = useId();
  const startHeading = useId();
  const dropSwitch = useId();
  const [pending, setPending] = useState(initialConfirmation);
  const confirmation = modes.rows.find(
    (row) => row.mode === pending && row.lowering && !row.chosen,
  );
  if (pending !== undefined && confirmation === undefined) setPending(undefined);
  const automatic = modes.switch;
  const dropBranch = modes.dropBranch;
  const setBy = automatic?.setBy === undefined ? undefined : nameOf(automatic.setBy);
  const { blocked } = controls;
  return (
    <div className="flex flex-col gap-5">
      {show === "drafts" || automatic === undefined ? null : (
        <section className="flex flex-col gap-2 border-t border-border pt-4">
          <Text id={automaticHeading} render={<h3 />} variant="heading">
            Automatic steps
          </Text>
          <RadioGroup
            aria-labelledby={automaticHeading}
            disabled={blocked || !automatic.offered || confirmation !== undefined}
            layout="list"
            onValueChange={(value) => {
              if ((value === "allowed" || value === "off") && value !== automatic.value)
                controls.setAutomatic(value);
            }}
            value={automatic.value}
          >
            <RadioRow title="Allowed" value="allowed" />
            <RadioRow title="Off" value="off" line="Everyone accepts and merges by hand." />
          </RadioGroup>
          <SettingLine controls={controls} setting="switch" />
        </section>
      )}
      {show === "drafts" || dropBranch === undefined ? null : (
        <section className="flex flex-col gap-2 border-t border-border pt-4">
          <label className="flex items-center justify-between gap-3" htmlFor={dropSwitch}>
            <span className="flex min-w-0 flex-col gap-0.5">
              <Text render={<span />} variant="heading">
                Drop also deletes the GitHub branch
              </Text>
              <Text variant="note">{dropBranch.line}</Text>
            </span>
            <Switch
              checked={dropBranch.deletes}
              disabled={blocked || !dropBranch.offered}
              id={dropSwitch}
              onCheckedChange={(checked) => {
                if (checked !== dropBranch.deletes) controls.setDropDeletesBranch(checked);
              }}
            />
          </label>
          <SettingLine controls={controls} setting="drop-branch" />
        </section>
      )}
      {show === "automatic" ? null : (
        <section
          className="flex flex-col gap-2 border-t border-border pt-4 outline-none"
          id={DRAFT_MODE_HASH}
          tabIndex={-1}
        >
          <Text id={modeHeading} render={<h3 />} variant="heading">
            How your drafts move
          </Text>
          <RadioGroup
            aria-labelledby={modeHeading}
            disabled={blocked || confirmation !== undefined}
            layout="list"
            onValueChange={(value) => {
              const choice = modes.rows.find(
                (row) => row.mode === value && row.offered && !row.chosen,
              );
              if (choice === undefined) return;
              if (choice.lowering) setPending(choice.mode);
              else controls.choose(choice);
            }}
            value={modes.rows.find(({ chosen }) => chosen)?.mode}
          >
            {modes.rows.map((row) => {
              const words = changePressWords(row.mode, ladder);
              const reason = draftModeReason(row.reasonKey, mergers, nameOf, setBy);
              return (
                <RadioRow
                  key={row.mode}
                  disabled={!row.offered}
                  line={
                    <>
                      {words.sentence}
                      {reason === undefined ? null : <span className="block">{reason}</span>}
                    </>
                  }
                  lineWraps
                  title={words.label}
                  value={row.mode}
                />
              );
            })}
          </RadioGroup>
          <Text render={<p />} variant="note">
            A first version is always yours to accept. Production always needs your release.
          </Text>
          {confirmation === undefined ? null : (
            <Alert surface="tint" variant="warning">
              <AlertDescription>
                Changes waiting to merge by themselves will wait for a Merge.
              </AlertDescription>
              <AlertAction>
                <Button
                  disabled={blocked}
                  onClick={() => {
                    controls.choose(confirmation, "confirm");
                    setPending(undefined);
                  }}
                  size="sm"
                >
                  Confirm
                </Button>
                <Button
                  onClick={() => {
                    controls.choose(confirmation, "cancel");
                    setPending(undefined);
                  }}
                  size="sm"
                  variant="ghost"
                >
                  Cancel
                </Button>
              </AlertAction>
            </Alert>
          )}
          <SettingLine controls={controls} setting="mode" />
          {modes.newWorkStart === undefined ? null : (
            <div className="mt-2 flex flex-col gap-2">
              <Text id={startHeading} render={<h4 />} variant="heading">
                New work while a change waits to be merged
              </Text>
              <RadioGroup
                aria-labelledby={startHeading}
                disabled={blocked || confirmation !== undefined}
                layout="list"
                onValueChange={(value) => {
                  if (
                    (value === "ask" || value === "newest" || value === "main") &&
                    value !== modes.newWorkStart
                  )
                    controls.setNewWorkStart(value);
                }}
                value={modes.newWorkStart}
              >
                <RadioRow title="Ask me" value="ask" />
                <RadioRow title="Build on the newest" value="newest" />
                <RadioRow title="Start from main" value="main" />
              </RadioGroup>
              <SettingLine controls={controls} setting="new-work-start" />
            </div>
          )}
        </section>
      )}
    </div>
  );
}

/** Under a setting saved on choice: its working word while HQ answers, or HQ's refusal (§9 Answered). */
function SettingLine({
  controls,
  setting,
}: {
  readonly controls: Parameters<typeof ProjectDraftModes>[0]["controls"];
  readonly setting: "mode" | "switch" | "new-work-start" | "drop-branch";
}) {
  const { refusal, working } = controls;
  if (working?.setting === setting)
    return (
      <Text
        className="inline-flex items-center gap-1.5"
        render={<p />}
        role="status"
        variant="note"
      >
        {working.cue ? <Spinner size="xs" /> : null}
        {working.word}
      </Text>
    );
  return refusal?.setting === setting ? (
    <Failure cause={refusal.words} role="alert" size="line" />
  ) : null;
}
