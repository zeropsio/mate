/** A screen's own head (name, size, theme), and a component instance's props and slots. */
import { ownVersionName } from "@t3tools/shared/design/format";
import { partWords, SET_TAG } from "@t3tools/shared/design/parts";
import {
  HIDDEN,
  newLookEdits,
  propBindingsOf,
  type PropKind,
  SHOWN,
  unbindingEdits,
} from "@t3tools/shared/design/props";
import { aliasOf, baseThemeWords } from "@t3tools/shared/design/tokens";
import type {
  DesignPart,
  NodeId,
  ScreenEdit,
  ScreenHead,
  ScreenNode,
} from "@t3tools/shared/design/model";
import {
  CornerDownRightIcon,
  DiamondIcon,
  EllipsisIcon,
  MonitorIcon,
  PlusIcon,
  CopyCheckIcon,
  Undo2Icon,
  UnlinkIcon,
  XIcon,
} from "lucide-react";
import { type ReactNode, use, useRef, useState } from "react";

import { DesignSessionContext, type FileChange } from "../designSession";
import {
  instanceChangeWords,
  instanceChanges,
  pushedIntoComponent,
  takeBackAllEdits,
  takeBackEdit,
} from "../system/instance.logic";
import { wordsOfPicture } from "../pictures/pictures.logic";
import { variableWords } from "../system/variables.logic";

import { Button } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { Input } from "~/components/ui/input";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { ScrubField } from "~/components/ui/scrub-field";
import { SelectButton } from "~/components/ui/select";
import { ColorPicker, ColorSwatch } from "~/components/ui/color-picker";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { Switch } from "~/components/ui/switch";
import { Text } from "~/components/ui/text";

import {
  attributeEdit,
  propSpecOf,
  screenPresetOf,
  propEdit,
  propValueOf,
  SCREEN_PRESETS,
  sharedOf,
  slotFillers,
  themeOf,
  themeReaches,
  tokenLabel,
  type InspectedElement,
} from "./inspector.logic";
import {
  ChoiceSelect,
  Choices,
  IconPress,
  InspectorLooksOnly,
  InspectorRow,
  InspectorSection,
  PlainValue,
  type InspectorHands,
} from "./InspectorParts";

/** The longest side a screen takes, in px. */
const SCREEN_SIDE_MAX = 20_000;

/**
 * A text typed into a field: Enter or leaving sets it, Escape puts it back. Pressed into, it holds
 * its words selected, as a name to rename does; a second press puts the caret.
 */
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
  // Just come into: the press that brought the caret selects the words when it lifts, after the
  // browser put the caret where it landed.
  const entered = useRef(false);
  const looksOnly = use(InspectorLooksOnly);
  if (looksOnly) return <PlainValue>{value ?? ""}</PlainValue>;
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
      onClick={(event) => {
        if (!entered.current) return;
        entered.current = false;
        event.currentTarget.select();
      }}
      onFocus={(event) => event.currentTarget.select()}
      onPointerDown={(event) => {
        entered.current = document.activeElement !== event.currentTarget;
      }}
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
  versionOf,
  drawn = false,
}: {
  readonly hands: InspectorHands;
  readonly head: ScreenHead;
  readonly body: InspectedElement;
  readonly themes: ReadonlyArray<string>;
  /** The name of the screen this one is a version of; null for a screen of its own. */
  readonly versionOf: string | null;
  /** A page the canvas draws: only its theme, the one choice that keeps it drawn. */
  readonly drawn?: boolean;
}) {
  const { mayEdit } = hands;
  const preset = screenPresetOf(head);
  const theme = themeOf(body);
  const looksOnly = use(InspectorLooksOnly);
  const size = (axis: "width" | "height") =>
    looksOnly ? (
      <PlainValue label={axis === "width" ? "W" : "H"}>
        {axis === "width" ? head.width : (head.height ?? "auto")}
      </PlainValue>
    ) : (
      <ScrubField
        disabled={!mayEdit}
        keywords={axis === "height" ? ["auto"] : []}
        label={axis === "width" ? "W" : "H"}
        // A screen past this is no screen a person draws, and a frame that tall stops the page.
        max={SCREEN_SIDE_MAX}
        min={1}
        name={axis === "width" ? "Page width" : "Page height"}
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
  const themeChoices = [
    { value: BASE_THEME, label: baseThemeWords(themes) },
    ...themes.map((each) => ({ value: each, label: partWords(each) })),
  ];
  const setTheme = (next: string) =>
    hands.edit(attributeEdit([body], "data-theme", next === BASE_THEME ? null : next));
  // A page whose look no theme reaches (one brought in as it stood, light or dark) has no choice
  // of theme: choosing one would change nothing.
  const store = use(DesignSessionContext);
  const state = store?.getState();
  const text =
    state?.selection.kind === "screens"
      ? state.files.get(state.selection.screens[0]!)?.text
      : undefined;
  const themeRow =
    themes.length === 0 ||
    (text !== undefined && !themeReaches(text, hands.tokens)) ? null : themes.length < 3 ? (
      // Two or three themes are a choice seen whole; more are a list behind one field.
      <InspectorRow label="Theme" row="screen.theme">
        <Choices
          choices={themeChoices}
          disabled={!mayEdit}
          name="Theme"
          onChoose={setTheme}
          value={theme ?? BASE_THEME}
        />
      </InspectorRow>
    ) : (
      <InspectorRow row="screen.theme">
        <ChoiceSelect
          choices={themeChoices}
          disabled={!mayEdit}
          name="Theme"
          onChoose={setTheme}
          value={theme ?? BASE_THEME}
          word="Theme"
        />
      </InspectorRow>
    );
  if (drawn)
    return themeRow === null ? null : <InspectorSection title="Page">{themeRow}</InspectorSection>;
  return (
    <InspectorSection title="Page">
      <InspectorRow label="Name">
        <WordsField
          disabled={!mayEdit}
          name="Page name"
          // A version is called by its own name, as its line on the canvas and the head call it
          // (3.16): "Home · Farmers Market" reads and is written as Farmers Market.
          onCommit={(title) =>
            hands.edit({
              kind: "head",
              title:
                versionOf !== null && head.title.startsWith(`${versionOf} · `)
                  ? `${versionOf} · ${title}`
                  : title,
            })
          }
          value={versionOf === null ? head.title : ownVersionName(head.title, versionOf)}
        />
      </InspectorRow>
      <InspectorRow row="screen.device">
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
          sign={<MonitorIcon />}
          value={preset?.id ?? CUSTOM}
        />
      </InspectorRow>
      <InspectorRow>
        {size("width")}
        {size("height")}
      </InspectorRow>
      {themeRow}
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

/** An empty place for content: the components that fit it, each a press that puts one in. */
function EmptyPlace({
  suggestions,
  disabled,
  onPut,
}: {
  readonly suggestions: ReadonlyArray<DesignPart>;
  readonly disabled: boolean;
  readonly onPut: (part: DesignPart) => void;
}) {
  if (suggestions.length === 0) return <Text variant="meta">Empty</Text>;
  return (
    <span className="flex min-w-0 flex-wrap gap-1">
      {suggestions.map((fit) => (
        <Button
          disabled={disabled}
          key={fit.file}
          onClick={() => onPut(fit)}
          size="xs"
          variant="secondary"
        >
          <PlusIcon />
          {partWords(fit.name)}
        </Button>
      ))}
    </span>
  );
}

/** A use's colour for one of its component's props: its swatch opens the picker, its name or hex beside. */
function PropColour({
  hands,
  name,
  value,
  onChoose,
}: {
  readonly hands: InspectorHands;
  readonly name: string;
  readonly value: string | null;
  readonly onChoose: (value: string) => void;
}) {
  const followed = value === null ? null : (/^var\((--color-[\w-]+)\)$/u.exec(value)?.[1] ?? null);
  const drawn =
    followed === null
      ? (value ?? "transparent")
      : (hands.tokens.find((token) => token.name === followed)?.value ?? "transparent");
  return (
    <span className="flex min-w-0 flex-1 items-center gap-1.5">
      <Popover>
        <PopoverTrigger
          disabled={!hands.mayEdit}
          render={<Button aria-label={`${name}, pick a colour`} size="icon-xs" variant="ghost" />}
        >
          <ColorSwatch value={drawn} />
        </PopoverTrigger>
        <PopoverPopup align="end" side="left" sideOffset={12}>
          <ColorPicker
            onValueCommit={onChoose}
            swatches={[
              {
                label: "The design's colours",
                colors: hands.tokens
                  .filter((token) => token.kind === "color")
                  .map((token) => ({
                    value: `var(${token.name})`,
                    drawn: token.value,
                    name: tokenLabel(token.name),
                  })),
              },
              {
                label: "In this design",
                colors: hands.usedColors.map((used) => ({ value: used })),
              },
            ]}
            value={drawn}
          />
        </PopoverPopup>
      </Popover>
      <Text className="min-w-0 flex-1" truncate variant="meta">
        {followed === null ? (value ?? "Mixed") : tokenLabel(followed)}
      </Text>
    </span>
  );
}

/** The line of words a change of a use is, when it is one: a words prop, or words of its own set. */
const wordsLineOf = (
  change: ReturnType<typeof instanceChanges>[number],
): { readonly prop: string } | { readonly name: string } | null =>
  change.kind === "prop" && change.value !== ""
    ? { prop: change.name }
    : change.kind === "inside" && change.words !== null && change.words.trim() !== ""
      ? { name: change.name }
      : null;

const isWordsLine = (
  line: ReturnType<typeof wordsLineOf>,
  bindings: ReadonlyMap<string, { readonly kind: PropKind }>,
) => line !== null && ("name" in line || bindings.get(line.prop)?.kind === "words");

export function ComponentSection({
  hands,
  part,
  nodes,
  onSelect,
  onGoToComponent,
  onEveryState,
  onDetach,
  theme,
  onChange,
  suggest,
  bindings,
  assets,
  onEverywhere,
}: {
  readonly hands: InspectorHands;
  readonly part: DesignPart;
  /**
   * What this use says of a line becomes what the component says, for every use: the use and the
   * line by its prop or its name in the component. Null where it cannot be offered.
   */
  readonly onEverywhere:
    | ((instance: NodeId, line: { readonly prop: string } | { readonly name: string }) => void)
    | null;
  /** What each of its props is bound to in it: a words field, a picture, a colour, a switch. */
  readonly bindings: ReadonlyMap<string, { readonly kind: PropKind; readonly node: NodeId }>;
  /** The design's pictures, for a picture prop. */
  readonly assets: ReadonlyArray<string>;
  readonly nodes: ReadonlyMap<NodeId, ScreenNode>;
  readonly onSelect: (nodes: ReadonlyArray<NodeId>) => void;
  readonly onGoToComponent: ((file: string) => void) | null;
  /** Puts the component in its every state on a page of its own, and shows it. */
  readonly onEveryState: ((name: string) => void) | null;
  readonly onDetach: (nodes: ReadonlyArray<NodeId>) => void;
  /** The design's `theme.css`: which classes set what. */
  readonly theme: string | null;
  /** Several edits, and other files' changes, as one change: take back all, push into the component. */
  readonly onChange: (edits: ReadonlyArray<ScreenEdit>, files?: ReadonlyArray<FileChange>) => void;
  /** The components that fit one of the component's places for content. */
  readonly suggest: (part: DesignPart, slot: string) => ReadonlyArray<DesignPart>;
}) {
  const { elements, mayEdit } = hands;
  const single = elements.length === 1 ? elements[0] : undefined;
  // What it changes inside (its x-sets) is listed with the rest: the layers show only a mark.
  const sets =
    single === undefined
      ? []
      : single.node.children.flatMap((id) => {
          const child = nodes.get(id);
          return child?.tag === SET_TAG ? [child] : [];
        });
  const changes = single === undefined ? [] : instanceChanges(single.node, part, theme, sets);
  // The inspector's head names the component already: the section says what it is.
  return (
    <InspectorSection title="Component">
      {part.props.map((prop) => {
        const value = sharedOf(elements, (element) =>
          propValueOf(element.node, prop.name, prop.fallback),
        );
        const set = (next: string) =>
          hands.edit(propEdit(elements, prop.name, next, prop.fallback));
        const followed = value === null ? null : aliasOf(value);
        const words = hands.tokens.filter((token) => token.kind === "word");
        if (followed !== null) {
          // Bound to a variable: it follows the theme; a press gives it a choice of its own again.
          return (
            <InspectorRow row="use.choice" key={prop.name} label={partWords(prop.name)}>
              <Text className="min-w-0 flex-1" truncate variant="meta">
                Follows {variableWords(followed)}
              </Text>
              <IconPress
                disabled={!mayEdit}
                icon={<UnlinkIcon />}
                name="Detach the variable"
                onPress={() => set(prop.fallback)}
              />
            </InspectorRow>
          );
        }
        // A choice and a text alike can follow a word variable: the theme shown says which.
        const follow =
          words.length === 0 ? null : (
            <Menu>
              <MenuTrigger
                disabled={!mayEdit}
                render={
                  <Button
                    aria-label={`${partWords(prop.name)}: follow a variable`}
                    size="icon-xs"
                    variant="ghost"
                  />
                }
              >
                <DiamondIcon />
              </MenuTrigger>
              <MenuPopup align="end">
                {words.map((token) => (
                  <MenuItem key={token.name} onClick={() => set(`var(${token.name})`)}>
                    Follow {variableWords(token.name)}
                  </MenuItem>
                ))}
              </MenuPopup>
            </Menu>
          );
        const kind = bindings.get(prop.name)?.kind;
        if (kind === "shown") {
          return (
            <InspectorRow row="use.choice" key={prop.name} label={partWords(prop.name)}>
              <Text className="min-w-0 flex-1" variant="meta">
                {value === HIDDEN ? "Hidden in this use" : "Shown"}
              </Text>
              <Switch
                aria-label={partWords(prop.name)}
                checked={value !== HIDDEN}
                disabled={!mayEdit}
                onCheckedChange={(checked) => set(checked ? SHOWN : HIDDEN)}
              />
            </InspectorRow>
          );
        }
        if (kind === "picture") {
          return (
            <InspectorRow row="use.choice" key={prop.name} label={partWords(prop.name)}>
              <ChoiceSelect
                choices={[...new Set([prop.fallback, ...assets])].map((file) => ({
                  value: file,
                  label: wordsOfPicture(file),
                }))}
                disabled={!mayEdit}
                name={partWords(prop.name)}
                onChoose={set}
                value={value}
              />
            </InspectorRow>
          );
        }
        if (kind === "colour") {
          return (
            <InspectorRow row="use.choice" key={prop.name} label={partWords(prop.name)}>
              <PropColour hands={hands} name={partWords(prop.name)} onChoose={set} value={value} />
            </InspectorRow>
          );
        }
        return (
          <InspectorRow row="use.choice" key={prop.name} label={partWords(prop.name)}>
            {prop.choices === null ? (
              <WordsField
                disabled={!mayEdit}
                key={value ?? ""}
                name={partWords(prop.name)}
                onCommit={set}
                value={value}
              />
            ) : fitsTrack(prop.choices) ? (
              <Choices
                choices={prop.choices.map((choice) => ({ value: choice, label: choice }))}
                disabled={!mayEdit}
                name={partWords(prop.name)}
                onChoose={set}
                value={value}
              />
            ) : (
              <ChoiceSelect
                choices={prop.choices.map((choice) => ({ value: choice, label: choice }))}
                disabled={!mayEdit}
                name={partWords(prop.name)}
                onChoose={set}
                value={value}
              />
            )}
            {follow}
          </InspectorRow>
        );
      })}
      {single === undefined
        ? null
        : slotFillers(single.node, nodes, part.slots).map(({ slot, children }) => (
            <InspectorRow key={slot} label={partWords(slot === "" ? "content" : slot)}>
              {children.length === 0 ? (
                <EmptyPlace
                  disabled={!mayEdit}
                  onPut={(fit) =>
                    hands.edit({
                      kind: "insert",
                      parent: single.node.id,
                      index: single.node.children.length,
                      html:
                        slot === ""
                          ? `<x-${fit.name}></x-${fit.name}>`
                          : `<x-${fit.name} slot="${slot}"></x-${fit.name}>`,
                    })
                  }
                  suggestions={suggest(part, slot)}
                />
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
            <div className="flex min-h-7 items-center gap-1.5" key={instanceChangeWords(change)}>
              <Dot size="sm" tone="info" />
              <Text className="min-w-0 flex-1" truncate variant="meta">
                {instanceChangeWords(change)}
              </Text>
              {onEverywhere === null || !isWordsLine(wordsLineOf(change), bindings) ? null : (
                <IconPress
                  disabled={!mayEdit}
                  icon={<CopyCheckIcon />}
                  name={`Change ${instanceChangeWords(change)} everywhere`}
                  onPress={() => onEverywhere(single.node.id, wordsLineOf(change)!)}
                />
              )}
              <IconPress
                disabled={!mayEdit}
                icon={<Undo2Icon />}
                name={`Take back ${instanceChangeWords(change)}`}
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
        {onGoToComponent === null ? null : (
          <Button onClick={() => onGoToComponent(part.file)} size="xs" variant="secondary">
            Go to component
          </Button>
        )}
        {onEveryState === null ? null : (
          <Button onClick={() => onEveryState(part.name)} size="xs" variant="secondary">
            Every state
          </Button>
        )}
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
const EVERY_VARIANT = "";

export function DefinitionSection({
  part,
  template,
  text,
  mayEdit,
  link,
  onEdit,
  onCloseCard,
  onRenameProp,
  shownVariant,
  onShowVariant,
}: {
  readonly part: DesignPart;
  readonly template: ScreenNode;
  /** The card's file as it stands: what each prop is bound to. */
  readonly text: string;
  /** The variant the card draws and edits; null: its default drawn, every variant edited. */
  readonly shownVariant: string | null;
  readonly onShowVariant: (value: string | null) => void;
  /** Where it stands against the app's file it is linked to. */
  readonly link: ReactNode;
  readonly mayEdit: boolean;
  readonly onEdit: (edit: ScreenEdit | ReadonlyArray<ScreenEdit>) => void;
  readonly onCloseCard: (file: string) => void;
  readonly onRenameProp: (part: DesignPart, from: string, to: string) => void;
}) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const setProp = (name: string, value: string | null) =>
    onEdit({ kind: "attribute", nodes: [template.id], name, value });
  // The prop whose choices are its looks: the first with choices, as the card draws them.
  const varying = part.props.find((prop) => prop.choices !== null);
  const bindings = propBindingsOf(text);
  const others = part.props.filter((prop) => prop !== varying);
  const addLook = () => {
    const made = newLookEdits(
      text,
      varying?.choices == null ? null : { prop: varying.name, values: varying.choices },
    );
    if (made !== null) onEdit(made.edits);
  };
  return (
    <InspectorSection title={partWords(part.name)}>
      {link}
      {others.length === 0 ? (
        <Text variant="meta">
          Select its words, a picture or a colour in it to let each use change that.
        </Text>
      ) : null}
      <InspectorRow label="Look">
        {varying?.choices == null ? (
          <Text className="min-w-0 flex-1" variant="meta">
            One look
          </Text>
        ) : (
          <ChoiceSelect
            choices={[
              { value: EVERY_VARIANT, label: "Every look" },
              ...varying.choices.map((choice) => ({ value: choice, label: partWords(choice) })),
            ]}
            disabled={false}
            name="Which look changes go to"
            onChoose={(value) => onShowVariant(value === EVERY_VARIANT ? null : value)}
            value={shownVariant ?? EVERY_VARIANT}
          />
        )}
      </InspectorRow>
      {shownVariant === null ? null : (
        <Text variant="note">
          {`Changes go to ${partWords(shownVariant)} only; the other looks keep theirs.`}
        </Text>
      )}
      {mayEdit ? (
        <div className="flex">
          <Button onClick={addLook} size="xs" variant="secondary">
            <PlusIcon />
            Add a look
          </Button>
        </div>
      ) : null}
      {others.map((prop) => {
        const bound = bindings.get(prop.name);
        return (
          <InspectorRow key={prop.name} label={partWords(prop.name)}>
            {renaming === prop.name ? (
              <WordsField
                asked={{ onDone: () => setRenaming(null) }}
                disabled={!mayEdit}
                name={`${partWords(prop.name)}'s new name`}
                onCommit={(name) => onRenameProp(part, prop.name, name)}
                value={partWords(prop.name)}
              />
            ) : bound?.kind === "words" || bound === undefined ? (
              <WordsField
                disabled={!mayEdit}
                key={propSpecOf(prop)}
                name={`${partWords(prop.name)}: what a use shows unless it says its own`}
                onCommit={(spec) => setProp(prop.name, spec)}
                value={propSpecOf(prop)}
              />
            ) : (
              <Text className="min-w-0 flex-1" truncate variant="meta">
                {bound.kind === "shown"
                  ? "Shown, unless a use hides it"
                  : bound.kind === "picture"
                    ? wordsOfPicture(prop.fallback)
                    : prop.fallback.replace(/^var\(--color-([\w-]+)\)$/u, "$1") || "None"}
              </Text>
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
                <MenuItem
                  onClick={() => {
                    // Bound to an element, that element shows the default as its own again.
                    const unbound =
                      bound === undefined ? null : unbindingEdits(text, bound.node, bound.kind);
                    onEdit(
                      unbound ?? {
                        kind: "attribute",
                        nodes: [template.id],
                        name: prop.name,
                        value: null,
                      },
                    );
                  }}
                  variant="destructive"
                >
                  Every use the same
                </MenuItem>
              </MenuPopup>
            </Menu>
          </InspectorRow>
        );
      })}
      {part.slots.length === 0 ? null : (
        <InspectorRow label="Places">
          <Text variant="meta">
            {part.slots.map((slot) => partWords(slot === "" ? "content" : slot)).join(", ")}
          </Text>
        </InspectorRow>
      )}
      <div className="flex flex-wrap gap-1.5 pt-1">
        <Button onClick={() => onCloseCard(part.file)} size="xs" variant="secondary">
          <XIcon />
          Close card
        </Button>
      </div>
    </InspectorSection>
  );
}
