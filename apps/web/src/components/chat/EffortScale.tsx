/**
 * How hard the model thinks, as the scale it is: from Low to Max on one track, so a person sees
 * where they stand and slides to more or less. What a model offers beside the scale (Ultracode,
 * Ultrathink) is a press of its own under it, on or off. A model whose choices are no such scale
 * offers them as segments.
 */
import { type ReactElement, type ReactNode, useRef, useState } from "react";

import { Slider } from "../ui/slider";
import { Text } from "../ui/text";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

export interface EffortOption {
  readonly id: string;
  readonly label: string;
  readonly description?: string | undefined;
  readonly isDefault?: boolean | undefined;
}

/** The efforts that are steps of one scale, whichever agent names them. */
const SCALE = new Set(["none", "minimal", "low", "medium", "high", "xhigh", "max"]);

/** Fewer steps than this read as a choice, not a scale. */
const SCALE_FROM = 3;

/** One press of the menu that stays on or off, with what it does as its tooltip. */
export function ModeToggle(props: {
  readonly label: string;
  readonly description?: string | undefined;
  readonly icon?: ReactNode;
  readonly on: boolean;
  readonly disabled?: boolean;
  readonly onChange: (on: boolean) => void;
}) {
  const toggle = (
    <Toggle
      disabled={props.disabled}
      onPressedChange={props.onChange}
      pressed={props.on}
      size="compact"
      variant="outline"
    >
      <span className="flex items-center gap-1 px-1">
        {props.icon}
        {props.label}
      </span>
    </Toggle>
  );
  return <Described description={props.description}>{toggle}</Described>;
}

/** A choice with what it does as its tooltip, where its option says it. */
function Described(props: {
  readonly description: string | undefined;
  readonly children: ReactElement;
}) {
  if (props.description === undefined) return props.children;
  return (
    <Tooltip>
      <TooltipTrigger render={props.children} />
      <TooltipPopup side="top" variant="rich">
        {props.description}
      </TooltipPopup>
    </Tooltip>
  );
}

export function EffortScale(props: {
  readonly label: string;
  readonly options: ReadonlyArray<EffortOption>;
  readonly value: string | null;
  /** Held by the prompt's own words: shown, not changed. */
  readonly locked?: ReactNode;
  readonly onValueChange: (id: string) => void;
  /** The model's other presses, on the line of the ones beside the scale. */
  readonly children?: ReactNode;
}) {
  const steps = props.options.filter((option) => SCALE.has(option.id));
  const scaled = steps.length >= SCALE_FROM;
  const beside = scaled ? props.options.filter((option) => !SCALE.has(option.id)) : [];
  const chosen = props.options.find((option) => option.id === props.value);
  const byDefault = props.options.find((option) => option.isDefault);
  // What the heading names: the choice, else what runs without one.
  const shown = chosen ?? byDefault;
  const at = steps.findIndex((option) => option.id === props.value);
  // A press beside the scale sets the effort itself. Turned off, it gives back the step it took;
  // the scale moved meanwhile leaves it for the step picked.
  const [step, setStep] = useState(at === -1 ? null : (props.value ?? null));
  if (at !== -1 && step !== props.value) setStep(props.value);
  // While nothing on the scale is chosen (a press beside it is on, or the model names no default
  // and none was picked) the thumb stands where a press beside it gives back: the step it took,
  // else the default's, else the middle of the scale.
  const took = steps.findIndex((option) => option.id === step);
  const defaultAt = steps.findIndex((option) => option.isDefault);
  const stands =
    at !== -1
      ? at
      : took !== -1
        ? took
        : defaultAt !== -1
          ? defaultAt
          : Math.floor((steps.length - 1) / 2);
  /** The step a slide or a key moved to in this press, so its end does not choose it twice. */
  const moved = useRef<string | null>(null);
  return (
    <div className="flex flex-col gap-1.5" data-effort-scale="">
      <div className="flex items-baseline justify-between gap-2">
        <Text variant="label">{props.label}</Text>
        <span className="flex items-baseline gap-1.5">
          <Described description={shown?.description}>
            <Text variant="heading">{shown?.label ?? "Model's default"}</Text>
          </Described>
          {byDefault === undefined ? null : (
            <Text variant="meta">
              {shown?.isDefault ? "default" : `${byDefault.label} by default`}
            </Text>
          )}
        </span>
      </div>
      {scaled ? (
        <>
          <Slider
            aria-label={props.label}
            disabled={props.locked !== undefined}
            getAriaValueText={(index) => steps[index]?.label ?? ""}
            max={steps.length - 1}
            min={0}
            onValueChange={(index) => {
              const next = steps[index];
              if (next === undefined || next.id === props.value) return;
              moved.current = next.id;
              props.onValueChange(next.id);
            }}
            // A press on the step the thumb already stands on changes no value, so the slider says
            // nothing of it: while nothing on the scale is chosen, its end chooses that step.
            onValueCommitted={(index) => {
              const next = steps[index];
              const slid = moved.current;
              moved.current = null;
              if (slid === null && at === -1 && next !== undefined) props.onValueChange(next.id);
            }}
            step={1}
            stops={steps.length}
            value={stands}
          />
          <div aria-hidden className="-mt-1 flex justify-between">
            <Text variant="meta">Faster</Text>
            <Text variant="meta">Thinks longer</Text>
          </div>
        </>
      ) : (
        <ToggleGroup
          aria-label={props.label}
          onValueChange={([id]) => {
            if (typeof id === "string") props.onValueChange(id);
          }}
          value={props.value === null ? [] : [props.value]}
        >
          {props.options.map((option) => (
            <Described description={option.description} key={option.id}>
              <Toggle value={option.id}>{option.label}</Toggle>
            </Described>
          ))}
        </ToggleGroup>
      )}
      {props.locked === undefined ? null : <Text variant="note">{props.locked}</Text>}
      {beside.length === 0 && props.children === undefined ? null : (
        <div className="flex flex-wrap gap-1.5 pt-1.5">
          {props.children}
          {beside.map((option) => (
            <ModeToggle
              description={option.description}
              disabled={props.locked !== undefined}
              key={option.id}
              label={option.label}
              on={props.value === option.id}
              onChange={(on) => {
                const next = on ? option.id : steps[stands]?.id;
                if (next !== undefined) props.onValueChange(next);
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
