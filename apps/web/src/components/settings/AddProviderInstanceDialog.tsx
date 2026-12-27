"use client";

import { useMemo, useState } from "react";
import {
  ProviderInstanceId,
  ProviderDriverKind,
  type EnvironmentId,
  type ProviderInstanceConfig,
} from "@t3tools/contracts";

import { useEnvironmentSettings } from "../../hooks/useSettings";
import { useSettingsEdit } from "../../hooks/useSettingsEdit";
import { cn } from "../../lib/utils";
import { normalizeProviderAccentColor } from "../../providerInstances";
import { Button } from "../ui/button";
import { ACPRegistryIcon, Gemini, GithubCopilotIcon, PiAgentIcon, type Icon } from "../Icons";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Badge } from "../ui/badge";
import { Input } from "../ui/input";
import { RadioCard, RadioGroup } from "../ui/radio-group";
import { ProviderAccentColorPicker } from "./ProviderAccentColorPicker";
import { DRIVER_OPTION_BY_VALUE, DRIVER_OPTIONS } from "./providerDriverMeta";
import { ProviderSettingsForm, deriveProviderSettingsFields } from "./ProviderSettingsForm";
import { AnimatedHeight } from "../AnimatedHeight";
import {
  ADD_PROVIDER_WIZARD_STEPS,
  resolveWizardNavigation,
  type WizardNavigation,
} from "./AddProviderInstanceDialog.logic";
import { AddProviderInstanceWizardSteps } from "./AddProviderInstanceWizardSteps";
import { Text } from "~/components/ui/text";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { failureWords } from "@t3tools/shared/failureWords";
import { isOtherDriversDefaultId } from "@t3tools/shared/serverSettingsEdits";
import { noticeDoor } from "~/lib/notices";

/**
 * Normalize a user-provided label into a slug suffix for the instance id.
 * The full id is formed by prefixing the driver slug — e.g. label "Work" on
 * driver "codex" becomes `codex_work`. Output is trimmed to 48 chars so the
 * final composed id stays under the 64-char slug cap enforced by
 * `ProviderInstanceId` in `@t3tools/contracts`.
 */
function slugifyLabel(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
}

function deriveInstanceId(driver: ProviderDriverKind, label: string): string {
  const slug = slugifyLabel(label);
  return slug ? `${driver}_${slug}` : "";
}

const INSTANCE_ID_PATTERN = /^[a-zA-Z][a-zA-Z0-9_-]*$/;
const DEFAULT_DRIVER_KIND = ProviderDriverKind.make("codex");
const DEFAULT_DRIVER_OPTION = DRIVER_OPTIONS[0]!;
const EMPTY_CONFIG_DRAFT: Record<string, unknown> = {};
interface ComingSoonDriverOption {
  readonly value: ProviderDriverKind;
  readonly label: string;
  readonly icon: Icon;
}

const COMING_SOON_DRIVER_OPTIONS: readonly ComingSoonDriverOption[] = [
  {
    value: ProviderDriverKind.make("githubCopilot"),
    label: "Github Copilot",
    icon: GithubCopilotIcon,
  },
  {
    value: ProviderDriverKind.make("gemini"),
    label: "Gemini",
    icon: Gemini,
  },
  {
    value: ProviderDriverKind.make("acpRegistry"),
    label: "ACP Registry",
    icon: ACPRegistryIcon,
  },
  {
    value: ProviderDriverKind.make("piAgent"),
    label: "Pi Agent",
    icon: PiAgentIcon,
  },
];

/**
 * Validate an instance id against the same slug rules the server applies in
 * `ProviderInstanceId` (see `packages/contracts/src/providerInstance.ts`).
 * Returns a user-facing error string, or `null` if valid.
 */
function validateInstanceId(
  id: string,
  driver: ProviderDriverKind,
  existing: ReadonlySet<string>,
): string | null {
  if (id.length === 0) return "Give it an ID.";
  if (id.length > 64) return "The ID can have at most 64 characters.";
  if (!INSTANCE_ID_PATTERN.test(id)) {
    return "The ID starts with a letter and holds only letters, digits, '-' or '_'.";
  }
  if (existing.has(id)) return `A coding agent with the ID '${id}' already exists.`;
  if (isOtherDriversDefaultId(id, driver)) return `The ID '${id}' belongs to another coding agent.`;
  return null;
}

interface AddProviderInstanceDialogProps {
  readonly open: boolean;
  readonly environmentId: EnvironmentId;
  readonly environmentLabel: string;
  readonly onOpenChange: (open: boolean) => void;
}

export function AddProviderInstanceDialog({
  open,
  environmentId,
  environmentLabel,
  onOpenChange,
}: AddProviderInstanceDialogProps) {
  const settings = useEnvironmentSettings(environmentId);
  const editSettings = useSettingsEdit(environmentId);
  const [saving, setSaving] = useState(false);

  const [wizardStep, setWizardStep] = useState(0);
  const [driver, setDriver] = useState<ProviderDriverKind>(DEFAULT_DRIVER_KIND);
  const [label, setLabel] = useState("");
  const [accentColor, setAccentColor] = useState<string>("");
  const [instanceIdOverride, setInstanceIdOverride] = useState<string | null>(null);
  // Driver-specific config drafts keyed by driver so toggling between drivers
  // during the same dialog session does not lose in-progress input.
  const [configByDriver, setConfigByDriver] = useState<Record<string, Record<string, unknown>>>({});
  // Errors are suppressed until the user has tried to submit once. After that
  // they update live so fixing the problem clears the message in place.
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);

  const existingIds = useMemo(
    () => new Set(Object.keys(settings.providerInstances ?? {})),
    [settings.providerInstances],
  );

  const driverOption = DRIVER_OPTION_BY_VALUE[driver] ?? DEFAULT_DRIVER_OPTION;
  const instanceId = instanceIdOverride ?? deriveInstanceId(driver, label);
  const driverSettingsFields = useMemo(
    () => deriveProviderSettingsFields(driverOption),
    [driverOption],
  );
  const instanceIdError = validateInstanceId(instanceId, driver, existingIds);
  const showInstanceIdError = hasAttemptedSubmit && instanceIdError !== null;
  const previewLabel = label.trim() || `${driverOption.label} Workspace`;
  const wizardStepSummaries = [driverOption.label, previewLabel, null] as const;

  const configDraft = configByDriver[driver] ?? EMPTY_CONFIG_DRAFT;
  const setConfigDraft = (config: Record<string, unknown> | undefined) => {
    setConfigByDriver((existing) => {
      const next = { ...existing };
      if (config === undefined || Object.keys(config).length === 0) {
        delete next[driver];
      } else {
        next[driver] = config;
      }
      return next;
    });
  };

  const applyWizardNavigation = (navigation: WizardNavigation) => {
    if (navigation.kind === "blocked") {
      setHasAttemptedSubmit(true);
    }
    setWizardStep(navigation.step);
  };

  const navigateToStep = (requestedStep: number) => {
    applyWizardNavigation(
      resolveWizardNavigation(wizardStep, requestedStep, ADD_PROVIDER_WIZARD_STEPS.length, {
        instanceIdError,
      }),
    );
  };

  const handleSave = async () => {
    setHasAttemptedSubmit(true);
    if (instanceIdError !== null) return;

    const config = configByDriver[driver] ?? {};
    const hasConfig = Object.keys(config).length > 0;
    const normalizedAccentColor = normalizeProviderAccentColor(accentColor);

    const nextInstance: ProviderInstanceConfig = {
      driver,
      enabled: true,
      ...(label.trim().length > 0 ? { displayName: label.trim() } : {}),
      ...(normalizedAccentColor ? { accentColor: normalizedAccentColor } : {}),
      ...(hasConfig ? { config } : {}),
    };
    // `ProviderInstanceId.make` revalidates the slug; we've already checked
    // it via `validateInstanceId`, but going through the brand constructor
    // keeps the type boundary honest and guards against any future drift in
    // the slug rules.
    const brandedId = ProviderInstanceId.make(instanceId);
    setSaving(true);
    const result = await editSettings({
      providerInstance: { kind: "add", instanceId: brandedId, instance: nextInstance },
    });
    setSaving(false);
    if (result._tag === "Failure") {
      if (isAtomCommandInterrupted(result)) return;
      noticeDoor.add({
        type: "error",
        title: "Could not add the coding agent",
        description: failureWords(squashAtomCommandFailure(result), "Update failed."),
      });
      return;
    }
    noticeDoor.add({
      type: "success",
      title: "Coding agent added",
      description: `${previewLabel} was added.`,
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-xl overflow-hidden">
        <DialogHeader className="shrink-0">
          <DialogTitle>Add coding agent</DialogTitle>
          <DialogDescription>
            Add another coding agent on {environmentLabel}, for example a second Codex signed in
            with a different account.
          </DialogDescription>
          <AddProviderInstanceWizardSteps
            currentStep={wizardStep}
            summaries={wizardStepSummaries}
            instanceIdError={instanceIdError}
            onNavigation={applyWizardNavigation}
          />
        </DialogHeader>

        <DialogPanel>
          <AnimatedHeight>
            <div className={cn("grid gap-2", wizardStep !== 0 && "hidden")}>
              <Text render={<div />} variant="heading" id="add-instance-driver-label">
                Coding agent
              </Text>
              <RadioGroup
                value={driver}
                onValueChange={(value) => setDriver(ProviderDriverKind.make(value))}
                aria-labelledby="add-instance-driver-label"
                layout="columns"
              >
                {DRIVER_OPTIONS.map((option) => {
                  const IconComponent = option.icon;
                  return (
                    <RadioCard
                      key={option.value}
                      value={option.value}
                      title={
                        <>
                          <IconComponent className="size-4 shrink-0" aria-hidden />
                          <span className="min-w-0 flex-1 truncate">{option.label}</span>
                          {option.badgeLabel ? (
                            <Badge tone="warning" size="sm">
                              {option.badgeLabel}
                            </Badge>
                          ) : null}
                        </>
                      }
                    />
                  );
                })}
                {COMING_SOON_DRIVER_OPTIONS.map((option) => {
                  const IconComponent = option.icon;
                  return (
                    <RadioCard
                      key={option.value}
                      value={option.value}
                      disabled
                      title={
                        <>
                          <IconComponent className="size-4 shrink-0" aria-hidden />
                          <span className="min-w-0 flex-1 truncate">{option.label}</span>
                          <Badge tone="warning" size="sm">
                            Coming Soon
                          </Badge>
                        </>
                      }
                    />
                  );
                })}
              </RadioGroup>
            </div>

            <label className={cn("grid gap-2", wizardStep !== 1 && "hidden")}>
              <span className="text-caption font-medium text-foreground">Name</span>
              <Input
                placeholder="e.g. Work"
                value={label}
                onChange={(event) => setLabel(event.target.value)}
              />
              <span className="text-2xs text-muted-foreground">
                Shown in the coding agent list. Optional.
              </span>
            </label>

            <label className={cn("grid gap-2", wizardStep !== 1 && "hidden")}>
              <span className="text-caption font-medium text-foreground">ID</span>
              <Input
                placeholder={`${driver}_work`}
                value={instanceId}
                onChange={(event) => {
                  setInstanceIdOverride(event.target.value);
                }}
                aria-invalid={showInstanceIdError}
              />
              {showInstanceIdError ? (
                <Text role="alert" variant="error">
                  {instanceIdError}
                </Text>
              ) : (
                <span className="text-2xs text-muted-foreground">
                  Its conversations are kept under this ID. Letters, digits, '-' or '_'.
                </span>
              )}
            </label>

            <div className={cn(wizardStep !== 1 && "hidden")}>
              <ProviderAccentColorPicker
                description="Marks it where you choose a model. Optional."
                displayName={previewLabel}
                onCommit={setAccentColor}
                value={accentColor === "" ? undefined : accentColor}
              />
            </div>

            {driverSettingsFields.length > 0 ? (
              <div className={cn("grid gap-4", wizardStep !== 2 && "hidden")}>
                <ProviderSettingsForm
                  definition={driverOption}
                  value={configDraft}
                  idPrefix={`add-provider-${driver}`}
                  variant="dialog"
                  onChange={setConfigDraft}
                />
              </div>
            ) : wizardStep === 2 ? (
              <div className="grid gap-2">
                <Text render={<p />} variant="description">
                  Nothing more to set. You can add it now.
                </Text>
              </div>
            ) : null}
          </AnimatedHeight>
        </DialogPanel>

        <DialogFooter className="shrink-0">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              if (wizardStep === 0) {
                onOpenChange(false);
                return;
              }
              setWizardStep((step) => Math.max(0, step - 1));
            }}
          >
            {wizardStep === 0 ? "Cancel" : "Back"}
          </Button>
          {wizardStep < ADD_PROVIDER_WIZARD_STEPS.length - 1 ? (
            <Button size="sm" onClick={() => navigateToStep(wizardStep + 1)}>
              Next
            </Button>
          ) : (
            <Button size="sm" disabled={saving} onClick={() => void handleSave()}>
              Add coding agent
            </Button>
          )}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
