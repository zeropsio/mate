import { useId } from "react";

import { ConfirmDialog } from "~/components/ConfirmDialog";
import { Failure } from "~/components/ui/failure";
import { RadioGroup, RadioRow } from "~/components/ui/radio-group";
import { Spinner } from "~/components/ui/spinner";
import { Switch } from "~/components/ui/switch";
import { Text } from "~/components/ui/text";
import type { AppMergers } from "~/zerops/useAppMergers";

type Drafts = AppMergers["drafts"];

/** A project's draft settings under who merges, absent until HQ sends one: whether Previews follow main, what Drop does to the GitHub branch, and where new work starts. */
export function ProjectDraftSettings({ drafts }: { readonly drafts: Drafts }) {
  const startHeading = useId();
  const dropSwitch = useId();
  const previewsSwitch = useId();
  const { rows, controls } = drafts;
  if (rows === undefined) return null;
  const { dropBranch, newWorkStart, previews } = rows;
  const { blocked } = controls;
  return (
    <div className="flex flex-col gap-5">
      {previews === undefined ? null : (
        <section className="flex flex-col gap-2 border-t border-border pt-4">
          <label className="flex items-center justify-between gap-3" htmlFor={previewsSwitch}>
            <span className="flex min-w-0 flex-col gap-0.5">
              <Text render={<span />} variant="heading">
                Keep Previews on today’s main
              </Text>
              <Text variant="note">{previews.line}</Text>
            </span>
            <Switch
              checked={previews.follows}
              disabled={blocked || !previews.offered}
              id={previewsSwitch}
              onCheckedChange={(checked) => {
                if (checked !== previews.follows) controls.setPreviewsFollowMain(checked);
              }}
            />
          </label>
          <SettingLine controls={controls} setting="previews" />
          <ConfirmDialog
            cancel={controls.followAsk?.cancel}
            confirm={controls.followAsk?.confirm ?? "Update all"}
            description={controls.followAsk?.description}
            onConfirm={controls.updateBehind}
            onOpenChange={(open) => {
              if (!open) controls.leaveBehind();
            }}
            open={controls.followAsk !== undefined}
            title={controls.followAsk?.title}
            tone="primary"
          />
        </section>
      )}
      {dropBranch === undefined ? null : (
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
      {newWorkStart === undefined ? null : (
        <section className="flex flex-col gap-2 border-t border-border pt-4">
          <Text id={startHeading} render={<h3 />} variant="heading">
            New work while a change waits to be merged
          </Text>
          <RadioGroup
            aria-labelledby={startHeading}
            disabled={blocked}
            layout="list"
            onValueChange={(value) => {
              if (
                (value === "ask" || value === "newest" || value === "main") &&
                value !== newWorkStart
              )
                controls.setNewWorkStart(value);
            }}
            value={newWorkStart}
          >
            <RadioRow title="Ask me" value="ask" />
            <RadioRow title="Build on the newest" value="newest" />
            <RadioRow title="Start from main" value="main" />
          </RadioGroup>
          <SettingLine controls={controls} setting="new-work-start" />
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
  readonly controls: Drafts["controls"];
  readonly setting: "new-work-start" | "drop-branch" | "previews";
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
