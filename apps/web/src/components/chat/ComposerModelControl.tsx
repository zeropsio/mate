/**
 * The composer's one quiet control for what runs the next message (C4), and
 * what its menu holds beside the models: the model's effort and its other
 * choices, and the access. Three dropdowns at 14 px stood here — the model,
 * the traits and the access — and all three are reachable from this one.
 *
 * The access control stands in the toolbar on its own instead, but only while it
 * is not the person's usual setting (`showsAccessControl`): a setting that is
 * as usual says nothing.
 */
import type { RuntimeMode } from "@t3tools/contracts";
import { getProviderOptionCurrentLabel } from "@t3tools/shared/model";
import { Select as SelectPrimitive } from "@base-ui/react/select";
import {
  ChevronDownIcon,
  LockIcon,
  LockOpenIcon,
  PenLineIcon,
  SparklesIcon,
  ZapIcon,
  type LucideIcon,
} from "lucide-react";
import { memo, type ReactNode, useState } from "react";

import { Button } from "../ui/button";
import { cn } from "~/lib/utils";
import { Row } from "../ui/row";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { type EffortOption, EffortScale, ModeToggle } from "./EffortScale";
import { useTraitsControls } from "./TraitsPicker";
import { Text } from "~/components/ui/text";

/** What the traits are read from and written to: the model, the prompt, the draft. */
export type ComposerTraitsInput = Parameters<typeof useTraitsControls>[0];

const COMPOSER_ACCESS: Record<
  RuntimeMode,
  { readonly label: string; readonly description: string; readonly icon: LucideIcon }
> = {
  "approval-required": {
    label: "Supervised",
    description: "Ask before commands and file changes.",
    icon: LockIcon,
  },
  "auto-accept-edits": {
    label: "Auto-accept edits",
    description: "Auto-approve edits, ask before other actions.",
    icon: PenLineIcon,
  },
  auto: {
    label: "Auto",
    description: "Supported providers approve routine actions; others still ask.",
    icon: SparklesIcon,
  },
  "full-access": {
    label: "Full access",
    description: "Allow commands and edits without prompts.",
    icon: LockOpenIcon,
  },
};

const ACCESS_MODES = Object.keys(COMPOSER_ACCESS) as RuntimeMode[];

/** One of the menu's smaller choices, a quiet select at the menu's foot: what it is, then its value. */
function FootChoice<Value extends string>(props: {
  readonly label: string;
  readonly said: string;
  readonly value: Value;
  readonly onValueChange: (value: Value) => void;
  readonly children: ReactNode;
}) {
  return (
    <Select
      onValueChange={(value) => {
        if (value !== null) props.onValueChange(value);
      }}
      value={props.value}
    >
      <SelectTrigger aria-label={props.label} size="xs" variant="ghost">
        <SelectValue>{props.said}</SelectValue>
      </SelectTrigger>
      {props.children}
    </Select>
  );
}

/** The model's own choices as the person has them now, under the access's foot. */
function TraitsChoices({
  traits,
  access,
}: {
  readonly traits: ComposerTraitsInput;
  readonly access: ReactNode;
}) {
  const {
    descriptors,
    selectDescriptors,
    booleanDescriptors,
    modelIsUnavailable,
    selectedValue,
    isLocked,
    select,
    toggle,
  } = useTraitsControls(traits);

  if (modelIsUnavailable) {
    // The catalog no longer names this model: its saved choices are read,
    // not changed, until it does again.
    return (
      <>
        <div className="flex flex-col gap-1 px-2 pt-2.5">
          {descriptors.map((descriptor) => {
            const value = getProviderOptionCurrentLabel(descriptor);
            if (!value) return null;
            return <Row key={descriptor.id} meta={value} size="xs" title={descriptor.label} />;
          })}
        </div>
        {access === null ? <div className="h-2.5" /> : <Foot>{access}</Foot>}
      </>
    );
  }

  // The first choice a model offers is its effort.
  const [effort, ...rest] = selectDescriptors;
  // Codex spells Fast as a service tier of two: the same press as every agent's Fast.
  const tier = rest.find(
    (descriptor) => descriptor.id === "serviceTier" && descriptor.options.length === 2,
  );
  const [standard, faster] = [
    tier?.options.find((option) => option.isDefault) ?? tier?.options[0],
    tier?.options.find((option) => !option.isDefault),
  ];
  const fasterOn = tier !== undefined && selectedValue(tier) === faster?.id;
  const others = rest.filter((descriptor) => descriptor !== tier);
  const modes = [
    ...(tier === undefined || standard === undefined || faster === undefined
      ? []
      : [
          <ModeToggle
            description={fasterOn ? undefined : faster.description}
            icon={<ZapIcon aria-hidden />}
            key={tier.id}
            label={faster.label}
            on={fasterOn}
            onChange={(on) => select(tier, on ? faster.id : standard.id)}
          />,
        ]),
    ...booleanDescriptors.map((descriptor) => (
      <ModeToggle
        icon={descriptor.id === "fastMode" ? <ZapIcon aria-hidden /> : null}
        key={descriptor.id}
        label={descriptor.id === "fastMode" ? "Fast" : descriptor.label}
        on={descriptor.currentValue === true}
        onChange={(on) => toggle(descriptor, on)}
      />
    )),
  ];
  const bare = effort === undefined && modes.length === 0;
  return (
    <>
      {effort === undefined ? (
        modes.length === 0 ? null : (
          <div className="flex gap-1.5 px-4 pt-3">{modes}</div>
        )
      ) : (
        <div className="px-4 pt-3">
          <EffortScale
            label={effort.label}
            onValueChange={(id) => select(effort, id)}
            options={effort.options}
            value={selectedValue(effort)}
            {...(isLocked(effort)
              ? { locked: 'Your prompt says "ultrathink". Remove it to choose another.' }
              : {})}
          >
            {modes.length === 0 ? undefined : modes}
          </EffortScale>
        </div>
      )}
      {/* What Fast costs, while it is on. */}
      {fasterOn && faster?.description ? (
        <Text className="px-4 pt-2" render={<p />} variant="note">
          {faster.description}
        </Text>
      ) : null}
      {access === null && others.length === 0 ? (
        bare ? null : (
          <div className="h-3.5" />
        )
      ) : (
        <Foot alone={bare}>
          {others.map((descriptor) => (
            <FootChoice
              key={descriptor.id}
              label={descriptor.label}
              onValueChange={(id) => select(descriptor, id)}
              said={`${descriptor.label} ${descriptor.options.find((option) => option.id === selectedValue(descriptor))?.label ?? ""}`}
              value={selectedValue(descriptor)}
            >
              <SelectPopup alignItemWithTrigger={false}>
                {descriptor.options.map((option) => (
                  <SelectItem hideIndicator key={option.id} value={option.id}>
                    <span className="flex min-w-32 max-w-64 flex-col gap-0.5">
                      <span className="flex items-center justify-between gap-4">
                        {option.label}
                        {option.isDefault ? <Text variant="meta">Default</Text> : null}
                      </span>
                      {option.description ? <Text variant="note">{option.description}</Text> : null}
                    </span>
                  </SelectItem>
                ))}
              </SelectPopup>
            </FootChoice>
          ))}
          {access}
        </Foot>
      )}
    </>
  );
}

/** The menu's foot: what is set once and seldom changed, on one quiet line. */
function Foot({
  alone = false,
  children,
}: {
  /** The model has nothing else to choose: the rule over the choices is its own. */
  readonly alone?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-1 px-2 py-1.5 pointer-coarse:min-h-14",
        !alone && "mt-3 border-rule border-t",
      )}
    >
      {children}
    </div>
  );
}

/** What the next message runs with, under the models. */
const CHOICES = "flex shrink-0 flex-col border-rule border-t empty:hidden";

/**
 * The model's effort alone: what a crewmate keeps of a model's choices (its access is the crew's).
 * Nothing where the model offers no effort.
 */
export function ComposerEffortChoices(props: {
  readonly label: string;
  readonly options: ReadonlyArray<EffortOption>;
  readonly value: string | null;
  readonly onValueChange: (id: string) => void;
}) {
  if (props.options.length === 0) return null;
  return (
    <div className={CHOICES} data-composer-model-choices="true">
      <div className="px-4 pt-3 pb-3.5">
        <EffortScale {...props} />
      </div>
    </div>
  );
}

/** The model's effort and its other choices, then the access. */
export const ComposerModelChoices = memo(function ComposerModelChoices(props: {
  /** The model's traits; `null` where there is no draft to hold them. */
  readonly traits: ComposerTraitsInput | null;
  readonly runtimeMode: RuntimeMode;
  readonly onRuntimeModeChange: (mode: RuntimeMode) => void;
  /** The access stands in the toolbar (`ComposerAccessControl`): it is not said here too. */
  readonly accessInToolbar: boolean;
}) {
  // As it stood when the menu opened: picking one never takes its own control away.
  const [beside] = useState(props.accessInToolbar);
  const access = beside ? null : (
    <FootChoice
      label="Access"
      onValueChange={props.onRuntimeModeChange}
      said={COMPOSER_ACCESS[props.runtimeMode].label}
      value={props.runtimeMode}
    >
      <AccessPopup />
    </FootChoice>
  );
  return (
    <div className={CHOICES} data-composer-model-choices="true">
      {props.traits === null ? (
        access === null ? null : (
          <Foot alone>{access}</Foot>
        )
      ) : (
        <TraitsChoices access={access} traits={props.traits} />
      )}
    </div>
  );
});

/** What each access allows, as every control of it lists them. */
function AccessPopup() {
  return (
    <SelectPopup alignItemWithTrigger={false}>
      {ACCESS_MODES.map((mode) => {
        const option = COMPOSER_ACCESS[mode];
        const OptionIcon = option.icon;
        return (
          <SelectItem key={mode} value={mode} hideIndicator className="min-w-64">
            <div className="flex min-w-0 items-start gap-2">
              <span className="flex h-5 shrink-0 items-center">
                <OptionIcon className="size-3.5 text-muted-foreground" />
              </span>
              <div className="grid min-w-0 flex-1 gap-0.5">
                <span className="font-medium text-foreground">{option.label}</span>
                <Text variant="note">{option.description}</Text>
              </div>
            </div>
          </SelectItem>
        );
      })}
    </SelectPopup>
  );
}

/**
 * The access as a setting's row has it (`MateHowItWorks`): the same choices and words. `null` where
 * what it sets does not agree on one.
 */
export function AccessPick(props: {
  readonly name: string;
  readonly value: RuntimeMode | null;
  readonly onPick: (mode: RuntimeMode) => void;
}) {
  return (
    <Select
      onValueChange={(mode) => {
        if (mode !== null) props.onPick(mode);
      }}
      value={props.value}
    >
      <SelectTrigger aria-label={props.name} className="w-auto" size="sm">
        <SelectValue>
          {props.value === null ? "Mixed" : COMPOSER_ACCESS[props.value].label}
        </SelectValue>
      </SelectTrigger>
      <AccessPopup />
    </Select>
  );
}

/** The access, in the toolbar while it is not the usual setting. */
export const ComposerAccessControl = memo(function ComposerAccessControl(props: {
  readonly runtimeMode: RuntimeMode;
  readonly onRuntimeModeChange: (mode: RuntimeMode) => void;
}) {
  const access = COMPOSER_ACCESS[props.runtimeMode];
  const AccessIcon = access.icon;
  return (
    <Tooltip>
      <Select
        value={props.runtimeMode}
        onValueChange={(value) => {
          if (value !== null) props.onRuntimeModeChange(value);
        }}
      >
        <TooltipTrigger
          render={
            <SelectPrimitive.Trigger
              render={
                <Button
                  aria-label="Access"
                  className="min-w-0 shrink"
                  data-composer-shortcut="composer.mode"
                  size="sm"
                  variant="ghost-muted"
                />
              }
            />
          }
        >
          <AccessIcon aria-hidden="true" />
          <SelectValue className="min-w-0">{access.label}</SelectValue>
          <ChevronDownIcon aria-hidden="true" />
        </TooltipTrigger>
        <AccessPopup />
      </Select>
      <TooltipPopup side="top">Change access</TooltipPopup>
    </Tooltip>
  );
});
