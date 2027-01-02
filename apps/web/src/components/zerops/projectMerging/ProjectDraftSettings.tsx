import { Failure } from "~/components/ui/failure";
import { DroppedHelp, NewWorkHelp } from "../project/projectHelp";
import { RadioCard, RadioGroup } from "~/components/ui/radio-group";
import { Section } from "~/components/ui/section";
import { Spinner } from "~/components/ui/spinner";
import { Switch } from "~/components/ui/switch";
import { Text } from "~/components/ui/text";
import { RadioMark } from "~/components/settings/settingsParts";
import { PageRow, PageRows } from "~/components/settingsNext/pageRows";
import type { AppMergers } from "~/zerops/useAppMergers";

type Drafts = AppMergers["drafts"];

const NEW_WORK_TITLE = "New work while a change waits";
const NEW_WORK_CHOICES = [
  { value: "ask", label: "Ask me", effect: "Each time." },
  { value: "newest", label: "Build on the newest", effect: "On top of the change that waits." },
  { value: "main", label: "Start from the merged code", effect: "Beside the change that waits." },
] as const;

/**
 * A project's draft settings, each a section of its settings page, absent until HQ sends one: where
 * new work starts while a change waits, as choice cards, and whether dropping a change deletes its
 * GitHub branch. Each saves on choice.
 */
export function ProjectDraftSettings({ drafts }: { readonly drafts: Drafts }) {
  const { rows, controls } = drafts;
  if (rows === undefined) return null;
  const { dropBranch, newWorkStart } = rows;
  const { blocked } = controls;
  return (
    <>
      {newWorkStart === undefined ? null : (
        <Section help={<NewWorkHelp />} title={NEW_WORK_TITLE}>
          <RadioGroup
            aria-label={NEW_WORK_TITLE}
            className="sm:grid-cols-3"
            disabled={blocked}
            layout="columns"
            onValueChange={(value) => {
              if (
                (value === "ask" || value === "newest" || value === "main") &&
                value !== newWorkStart
              )
                controls.setNewWorkStart(value);
            }}
            value={newWorkStart}
          >
            {NEW_WORK_CHOICES.map((choice) => (
              <RadioCard
                key={choice.value}
                title={
                  <>
                    <RadioMark on={choice.value === newWorkStart} />
                    <span className="min-w-0 truncate">{choice.label}</span>
                  </>
                }
                value={choice.value}
              >
                <span className="ps-5.5">{choice.effect}</span>
              </RadioCard>
            ))}
          </RadioGroup>
          <SettingLine controls={controls} setting="new-work-start" />
        </Section>
      )}
      {dropBranch === undefined ? null : (
        <Section help={<DroppedHelp />} title="When a change is dropped">
          <PageRows>
            <PageRow
              end={
                <Switch
                  aria-label="Delete its GitHub branch too"
                  checked={dropBranch.deletes}
                  disabled={blocked || !dropBranch.offered}
                  onCheckedChange={(checked) => {
                    if (checked !== dropBranch.deletes) controls.setDropDeletesBranch(checked);
                  }}
                />
              }
              // Who may not change it is told who does.
              line={dropBranch.offered ? undefined : dropBranch.line}
              title="Delete its GitHub branch too"
            />
          </PageRows>
          <SettingLine controls={controls} setting="drop-branch" />
        </Section>
      )}
    </>
  );
}

/** Under a setting saved on choice: its working word while HQ answers, or HQ's refusal (§9 Answered). */
function SettingLine({
  controls,
  setting,
}: {
  readonly controls: Drafts["controls"];
  readonly setting: "new-work-start" | "drop-branch";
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
