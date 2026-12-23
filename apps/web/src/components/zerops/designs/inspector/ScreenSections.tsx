/** A screen's own head (name, size, theme), and a component instance's props and slots. */
import { partWords } from "@t3tools/shared/design/parts";
import type {
  DesignPart,
  NodeId,
  ScreenEdit,
  ScreenHead,
  ScreenNode,
} from "@t3tools/shared/design/model";
import {
  ArrowLeftIcon,
  ArrowUpRightIcon,
  CornerDownRightIcon,
  EllipsisIcon,
  PlusIcon,
  Undo2Icon,
  UnlinkIcon,
  XIcon,
} from "lucide-react";
import { useState } from "react";

import type { FileChange } from "../designSession";
import {
  changeWords,
  instanceChanges,
  pushedIntoComponent,
  takeBackAllEdits,
  takeBackEdit,
} from "../system/instance.logic";

import { Button } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { Input } from "~/components/ui/input";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { ScrubField } from "~/components/ui/scrub-field";
import { SelectButton } from "~/components/ui/select";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import {
  attributeEdit,
  freePropName,
  propSpecOf,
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
  IconPress,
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
  asked,
}: {
  readonly name: string;
  readonly value: string | null;
  readonly disabled: boolean;
  readonly onCommit: (value: string) => void;
  /** Asked for now (a new name): it takes the caret with its words selected, and says when it is done. */
  readonly asked?: { readonly onDone: () => void };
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
      autoFocus={asked !== undefined}
      disabled={disabled}
      onBlur={() => {
        commit();
        asked?.onDone();
      }}
      onChange={(event) => setDraft(event.target.value)}
      onFocus={asked === undefined ? undefined : (event) => event.currentTarget.select()}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") {
          event.stopPropagation();
          setDraft(null);
          asked?.onDone();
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
  theme,
  onChange,
}: {
  readonly hands: InspectorHands;
  readonly part: DesignPart;
  readonly nodes: ReadonlyMap<NodeId, ScreenNode>;
  readonly onSelect: (nodes: ReadonlyArray<NodeId>) => void;
  readonly onGoToComponent: ((file: string) => void) | null;
  readonly onDetach: (nodes: ReadonlyArray<NodeId>) => void;
  /** The design's `theme.css`: which classes set what. */
  readonly theme: string | null;
  /** Several edits, and other files' changes, as one change: take back all, push into the component. */
  readonly onChange: (edits: ReadonlyArray<ScreenEdit>, files?: ReadonlyArray<FileChange>) => void;
}) {
  const { elements, mayEdit } = hands;
  const single = elements.length === 1 ? elements[0] : undefined;
  const changes = single === undefined ? [] : instanceChanges(single.node, part, theme);
  return (
    <InspectorSection title={partWords(part.name)}>
      {part.props.map((prop) => {
        const value = sharedOf(elements, (element) =>
          propValueOf(element.node, prop.name, prop.fallback),
        );
        const set = (next: string) =>
          hands.edit(propEdit(elements, prop.name, next, prop.fallback));
        return (
          <InspectorRow key={prop.name} label={partWords(prop.name)}>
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
            <InspectorRow key={slot} label={partWords(slot === "" ? "content" : slot)}>
              {children.length === 0 ? (
                <Text variant="meta">Empty</Text>
              ) : (
                <SelectButton
                  icon={null}
                  onClick={() => onSelect(children.map((child) => child.id))}
                  size="field"
                  variant="flat"
                >
                  <span className="truncate">
                    {children.map((child) => child.label).join(", ")}
                  </span>
                  <CornerDownRightIcon aria-hidden className="ms-auto text-muted-foreground" />
                </SelectButton>
              )}
            </InspectorRow>
          ))}
      {single === undefined || changes.length === 0 ? null : (
        <div className="flex flex-col gap-1 pt-1">
          <Text variant="label">Changed here</Text>
          {changes.map((change) => (
            <div className="flex min-h-7 items-center gap-1.5" key={changeWords(change)}>
              <Dot size="sm" tone="info" />
              <Text className="min-w-0 flex-1" truncate variant="meta">
                {changeWords(change)}
              </Text>
              <IconPress
                disabled={!mayEdit}
                icon={<Undo2Icon />}
                name={`Take back ${changeWords(change)}`}
                onPress={() => hands.edit(takeBackEdit(single.node, change))}
              />
            </div>
          ))}
          <div className="flex flex-wrap gap-1.5">
            <Button
              disabled={!mayEdit}
              onClick={() => onChange(takeBackAllEdits(single.node, changes))}
              size="xs"
              variant="ghost"
            >
              Take back all
            </Button>
            <Button
              disabled={!mayEdit}
              onClick={() => {
                const pushed = pushedIntoComponent({ node: single.node, part, changes, theme });
                onChange(pushed.edits, [pushed.file]);
              }}
              size="xs"
              variant="secondary"
            >
              Change the component
            </Button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap gap-1.5 pt-1">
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

/**
 * A component's own definition, while its card is selected: its props as its template writes them
 * (choices `solid | ghost`, the first the default, or a default word), its slots, and the press
 * that takes the card off the canvas.
 */
export function DefinitionSection({
  part,
  template,
  mayEdit,
  onEdit,
  onCloseCard,
  onRenameProp,
  onBack,
}: {
  readonly part: DesignPart;
  readonly template: ScreenNode;
  readonly mayEdit: boolean;
  readonly onEdit: (edit: ScreenEdit) => void;
  readonly onCloseCard: (file: string) => void;
  readonly onRenameProp: (part: DesignPart, from: string, to: string) => void;
  /** Back to the instance the card was gone to from; null when it was not. */
  readonly onBack: (() => void) | null;
}) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const setProp = (name: string, value: string | null) =>
    onEdit({ kind: "attribute", nodes: [template.id], name, value });
  return (
    <InspectorSection
      actions={
        mayEdit ? (
          <IconPress
            icon={<PlusIcon />}
            name="Add a prop"
            onPress={() => setProp(freePropName(part), "")}
          />
        ) : undefined
      }
      title={partWords(part.name)}
    >
      {part.props.length === 0 ? (
        <Text variant="meta">No props: every instance draws it alike.</Text>
      ) : null}
      {part.props.map((prop) => (
        <InspectorRow key={prop.name} label={partWords(prop.name)}>
          {renaming === prop.name ? (
            <WordsField
              asked={{ onDone: () => setRenaming(null) }}
              disabled={!mayEdit}
              name={`${partWords(prop.name)}'s new name`}
              onCommit={(name) => onRenameProp(part, prop.name, name)}
              value={partWords(prop.name)}
            />
          ) : (
            <WordsField
              disabled={!mayEdit}
              key={propSpecOf(prop)}
              name={`${partWords(prop.name)}: its choices, or its default`}
              onCommit={(spec) => setProp(prop.name, spec)}
              value={propSpecOf(prop)}
            />
          )}
          <Menu>
            <MenuTrigger
              disabled={!mayEdit}
              render={
                <Button
                  aria-label={`${partWords(prop.name)}: more`}
                  size="icon-xs"
                  variant="ghost"
                />
              }
            >
              <EllipsisIcon />
            </MenuTrigger>
            <MenuPopup align="end">
              <MenuItem onClick={() => setRenaming(prop.name)}>Rename</MenuItem>
              <MenuItem onClick={() => setProp(prop.name, null)} variant="destructive">
                Remove
              </MenuItem>
            </MenuPopup>
          </Menu>
        </InspectorRow>
      ))}
      <InspectorRow label="Content">
        <Text variant="meta">
          {part.slots.length === 0
            ? "None: an instance shows only what the component holds"
            : part.slots.map((slot) => partWords(slot === "" ? "content" : slot)).join(", ")}
        </Text>
      </InspectorRow>
      <div className="flex flex-wrap gap-1.5 pt-1">
        {onBack === null ? null : (
          <Button onClick={onBack} size="xs" variant="secondary">
            <ArrowLeftIcon />
            Back to where I was
          </Button>
        )}
        <Button onClick={() => onCloseCard(part.file)} size="xs" variant="secondary">
          <XIcon />
          Close card
        </Button>
      </div>
    </InspectorSection>
  );
}
