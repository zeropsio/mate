/** A screen's own head (name, size, theme), and a component instance's props and slots. */
import type { DesignPart, NodeId, ScreenHead, ScreenNode } from "@t3tools/shared/design/model";
import { ArrowUpRightIcon, UnlinkIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { ScrubField } from "~/components/ui/scrub-field";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import {
  attributeEdit,
  screenPresetOf,
  propEdit,
  propValueOf,
  SCREEN_PRESETS,
  sharedOf,
  slotFillers,
  themeOf,
  type InspectedElement,
} from "./inspector.logic";
import {
  ChoiceSelect,
  Choices,
  InspectorRow,
  InspectorSection,
  type InspectorHands,
} from "./InspectorParts";

/** A text typed into a field: Enter or leaving sets it, Escape puts it back. */
function WordsField({
  name,
  value,
  disabled,
  onCommit,
}: {
  readonly name: string;
  readonly value: string | null;
  readonly disabled: boolean;
  readonly onCommit: (value: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    setDraft(null);
    if (draft !== value) onCommit(draft);
  };
  return (
    <Input
      aria-label={name}
      disabled={disabled}
      onBlur={commit}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") commit();
        if (event.key === "Escape") {
          event.stopPropagation();
          setDraft(null);
        }
      }}
      placeholder={value === null ? "Mixed" : undefined}
      size="field"
      value={draft ?? value ?? ""}
    />
  );
}

const CUSTOM = "custom";

export function ScreenSection({
  hands,
  head,
  body,
  themes,
}: {
  readonly hands: InspectorHands;
  readonly head: ScreenHead;
  readonly body: InspectedElement;
  readonly themes: ReadonlyArray<string>;
}) {
  const { mayEdit } = hands;
  const preset = screenPresetOf(head);
  const theme = themeOf(body);
  const size = (axis: "width" | "height") => (
    <ScrubField
      disabled={!mayEdit}
      keywords={axis === "height" ? ["auto"] : []}
      label={axis === "width" ? "W" : "H"}
      min={1}
      name={axis === "width" ? "Screen width" : "Screen height"}
      onCommit={(value) =>
        hands.edit({
          kind: "head",
          [axis]: value === "auto" ? null : Math.round(Number.parseFloat(value)),
        })
      }
      value={
        axis === "width" ? `${head.width}px` : head.height === null ? "auto" : `${head.height}px`
      }
      {...(axis === "height" ? { from: Math.round(body.box.height) } : {})}
    />
  );
  return (
    <InspectorSection title="Screen">
      <InspectorRow label="Name">
        <WordsField
          disabled={!mayEdit}
          name="Screen name"
          onCommit={(title) => hands.edit({ kind: "head", title })}
          value={head.title}
        />
      </InspectorRow>
      <InspectorRow label="Device">
        <ChoiceSelect
          choices={[
            ...SCREEN_PRESETS.map((each) => ({
              value: each.id as string,
              label: `${each.label} ${each.width} × ${each.height}`,
            })),
            { value: CUSTOM, label: "Its own size" },
          ]}
          disabled={!mayEdit}
          name="Device"
          onChoose={(id) => {
            const picked = SCREEN_PRESETS.find((each) => each.id === id);
            if (picked === undefined) return;
            // A screen as tall as its content stays so: only its width is the device's.
            hands.edit({
              kind: "head",
              width: picked.width,
              ...(head.height === null ? {} : { height: picked.height }),
            });
          }}
          value={preset?.id ?? CUSTOM}
        />
      </InspectorRow>
      <InspectorRow label="Size">
        {size("width")}
        {size("height")}
      </InspectorRow>
      <InspectorRow label="Theme">
        {themes.length === 0 ? (
          <Text variant="meta">The design has one theme</Text>
        ) : (
          <Choices
            choices={[
              { value: BASE_THEME, label: "Base" },
              ...themes.map((each) => ({
                value: each,
                label: each[0]!.toUpperCase() + each.slice(1),
              })),
            ]}
            disabled={!mayEdit}
            name="Theme"
            onChoose={(next) =>
              hands.edit(attributeEdit([body], "data-theme", next === BASE_THEME ? null : next))
            }
            value={theme ?? BASE_THEME}
          />
        )}
      </InspectorRow>
    </InspectorSection>
  );
}

/**
 * The base theme's choice: an empty value reads as none to the switch, so nothing stood pressed.
 * No theme of `theme.css` can be named with a space.
 */
const BASE_THEME = " base";

/** Choices short enough for the segmented track; longer lists open as a select. */
const fitsTrack = (choices: ReadonlyArray<string>) =>
  choices.length <= 3 && choices.every((choice) => choice.length <= 7);

export function ComponentSection({
  hands,
  part,
  nodes,
  onSelect,
  onGoToComponent,
  onDetach,
}: {
  readonly hands: InspectorHands;
  readonly part: DesignPart;
  readonly nodes: ReadonlyMap<NodeId, ScreenNode>;
  readonly onSelect: (nodes: ReadonlyArray<NodeId>) => void;
  readonly onGoToComponent: ((file: string) => void) | null;
  readonly onDetach: (nodes: ReadonlyArray<NodeId>) => void;
}) {
  const { elements, mayEdit } = hands;
  const single = elements.length === 1 ? elements[0] : undefined;
  return (
    <InspectorSection title={part.name[0]!.toUpperCase() + part.name.slice(1)}>
      {part.props.map((prop) => {
        const value = sharedOf(elements, (element) =>
          propValueOf(element.node, prop.name, prop.fallback),
        );
        const set = (next: string) =>
          hands.edit(propEdit(elements, prop.name, next, prop.fallback));
        return (
          <InspectorRow key={prop.name} label={prop.name}>
            {prop.choices === null ? (
              <WordsField
                disabled={!mayEdit}
                key={value ?? ""}
                name={prop.name}
                onCommit={set}
                value={value}
              />
            ) : fitsTrack(prop.choices) ? (
              <Choices
                choices={prop.choices.map((choice) => ({ value: choice, label: choice }))}
                disabled={!mayEdit}
                name={prop.name}
                onChoose={set}
                value={value}
              />
            ) : (
              <ChoiceSelect
                choices={prop.choices.map((choice) => ({ value: choice, label: choice }))}
                disabled={!mayEdit}
                name={prop.name}
                onChoose={set}
                value={value}
              />
            )}
          </InspectorRow>
        );
      })}
      {single === undefined
        ? null
        : slotFillers(single.node, nodes, part.slots).map(({ slot, children }) => (
            <InspectorRow key={slot} label={slot === "" ? "Content" : slot}>
              {children.length === 0 ? (
                <Text variant="meta">Empty</Text>
              ) : (
                <Button
                  className="min-w-0 flex-1 justify-start"
                  onClick={() => onSelect(children.map((child) => child.id))}
                  size="xs"
                  variant="secondary"
                >
                  <span className="truncate">
                    {children.map((child) => child.label).join(", ")}
                  </span>
                </Button>
              )}
            </InspectorRow>
          ))}
      <div className="flex gap-1.5 pt-1">
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-disabled={onGoToComponent === null || undefined}
                onClick={() => onGoToComponent?.(part.file)}
                size="xs"
                variant="secondary"
              />
            }
          >
            <ArrowUpRightIcon />
            Go to component
          </TooltipTrigger>
          <TooltipPopup>
            {onGoToComponent === null ? "Components are not drawn on the canvas yet" : part.file}
          </TooltipPopup>
        </Tooltip>
        <Button
          disabled={!mayEdit}
          onClick={() => onDetach(elements.map((element) => element.node.id))}
          size="xs"
          variant="ghost"
        >
          <UnlinkIcon />
          Detach
        </Button>
      </div>
    </InspectorSection>
  );
}
