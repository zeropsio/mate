/**
 * The canvas's properties column: what is selected, section by section, each only where it
 * applies. It holds nothing of the design: it reads the selection as plain values and answers
 * edits, and a value being dragged as a preview.
 */
import type { DesignPart, DesignToken, NodeId, ScreenEdit } from "@t3tools/shared/design/model";

import { Fragment, type ReactNode } from "react";

import type { FileChange } from "../designSession";
import { EmptyState } from "~/components/ui/empty";
import { List } from "~/components/ui/list";
import { ScrollArea } from "~/components/ui/scroll-area";

import { CornersSection, LayoutSection, PositionSection } from "./GeometrySections";
import {
  inspectorSections,
  partOf,
  targetsOf,
  type InspectorSectionId,
  type InspectorSelection,
} from "./inspector.logic";
import { barKindOf, barRowsOf } from "./bar.logic";
import { InspectorBarRows, InspectorLooksOnly, type InspectorHands } from "./InspectorParts";
import { LayerSection, PathSection, StrokeSection, TypeSection } from "./LookSections";
import { ComponentSection, DefinitionSection, ScreenSection } from "./ScreenSections";
import { UsesSection } from "./UsesSection";
import { propBindingsOf } from "@t3tools/shared/design/props";

/** The sections another part draws on the same hands: paint's fills, shaders and effects. */
export type InspectorSlot = (section: "fill" | "effects", hands: InspectorHands) => ReactNode;

export interface DesignInspectorProps {
  readonly selection: InspectorSelection;
  readonly parts: ReadonlyArray<DesignPart>;
  /** `theme.css`'s variables, and its themes by name (`dark`); the base one is not listed. */
  readonly tokens: ReadonlyArray<DesignToken>;
  readonly themes: ReadonlyArray<string>;
  /** Colours and font families the design's screens use, most used first. */
  readonly usedColors: ReadonlyArray<string>;
  readonly usedFonts: ReadonlyArray<string>;
  /** The design's pictures, `assets/hero.png`. */
  readonly assets: ReadonlyArray<string>;
  /** The design's files by name, as they stand: what a component's props are bound to. */
  readonly texts: ReadonlyMap<string, string>;
  /** False for a person who may only look: every control is held. */
  readonly mayEdit: boolean;
  /** Drawn as the selection's bar: the rows its table names, side by side. */
  readonly bar?: boolean;
  /** One edit, or several as one change (one undo). */
  readonly onEdit: (edit: ScreenEdit | ReadonlyArray<ScreenEdit>) => void;
  /** A value while it is dragged; null ends the preview, after `onEdit` when it set one. */
  readonly onPreview: (edit: ScreenEdit | null) => void;
  /** A press on an instance's slot selects what fills it. */
  readonly onSelect: (nodes: ReadonlyArray<NodeId>) => void;
  /** Shows the component's file on the canvas; null where the canvas cannot show it. */
  readonly onGoToComponent: ((file: string) => void) | null;
  /** Takes a component's card off the canvas. */
  readonly onCloseCard: (file: string) => void;
  /** A component's prop renamed, in its definition and every instance that sets it. */
  readonly onRenameProp: (part: DesignPart, from: string, to: string) => void;
  /** How many times the design's files use a variable. */
  readonly usesOf: (variable: string) => number;
  /** What a use says of a line becomes what its component says, for every use. */
  readonly onWordsEverywhere?: (
    instance: NodeId,
    line: { readonly prop: string } | { readonly name: string },
  ) => void;
  /** Several edits of the selected screen, and other files' changes, as one change. */
  readonly onChange: (edits: ReadonlyArray<ScreenEdit>, files?: ReadonlyArray<FileChange>) => void;
  /** Back from a component's card to where it was gone to from; null when there is no way back. */
  readonly onBackFromCard: ((file: string) => void) | null;
  /** The variant the selected card draws and edits; null for its default and every variant. */
  readonly shownVariant?: string | null;
  readonly onShowVariant?: (file: string, value: string | null) => void;
  /** The design's `theme.css`, whose names say which classes set what. */
  readonly themeText: string | null;
  /** The components that fit one of a component's places for content: an empty one offers them. */
  readonly slotSuggestions: (part: DesignPart, slot: string) => ReadonlyArray<DesignPart>;
  readonly onDetach: (nodes: ReadonlyArray<NodeId>) => void;
  /** Draws Fill and Effects: paint's sections. */
  readonly slot: InspectorSlot;
  /** The last sections, Prototype and Export: what a press does when played, what may leave the design. */
  readonly exportSection?: ReactNode;
  /** A component's link to the app's file, drawn in its card's head. */
  readonly partLink?: (part: DesignPart) => ReactNode;
  /** What the column says with nothing selected: the design itself (`DesignLevel`). */
  readonly design?: ReactNode;
}

export function DesignInspector(props: DesignInspectorProps) {
  const { selection, parts } = props;
  const sections = inspectorSections(selection, parts);
  const hands: InspectorHands = {
    elements: targetsOf(selection),
    tokens: props.tokens,
    usedColors: props.usedColors,
    themes: props.themes,
    mayEdit: props.mayEdit,
    edit: props.onEdit,
    change: (edits, files) => props.onChange(edits, files),
    preview: props.onPreview,
    usesOf: props.usesOf,
  };
  // A new selection starts every section afresh: a per-side toggle is the selection's own.
  const key = hands.elements.map((element) => element.node.id).join(" ");
  const section = (name: InspectorSectionId) => {
    switch (name) {
      case "definition":
        return selection.kind === "component" ? (
          <DefinitionSection
            key={name}
            mayEdit={props.mayEdit}
            onCloseCard={props.onCloseCard}
            onRenameProp={props.onRenameProp}
            onBack={
              props.onBackFromCard === null
                ? null
                : () => props.onBackFromCard?.(selection.part.file)
            }
            onEdit={props.onEdit}
            link={props.partLink?.(selection.part)}
            onShowVariant={(value) => props.onShowVariant?.(selection.part.file, value)}
            part={selection.part}
            shownVariant={props.shownVariant ?? null}
            template={selection.template}
            text={selection.text}
          />
        ) : null;
      case "screen":
        return selection.kind === "screen" ? (
          <ScreenSection
            body={selection.body}
            hands={hands}
            head={selection.head}
            key={name}
            themes={props.themes}
          />
        ) : null;
      case "uses":
        return selection.kind === "elements" && selection.card !== null ? (
          <UsesSection card={selection.card} hands={hands} key={name} />
        ) : null;
      case "component": {
        const first = hands.elements[0];
        const part = first === undefined ? undefined : partOf(first.node, parts);
        return part === undefined || selection.kind !== "elements" ? null : (
          <ComponentSection
            hands={hands}
            key={name}
            nodes={selection.nodes}
            onDetach={props.onDetach}
            onGoToComponent={props.onGoToComponent}
            onChange={props.onChange}
            onSelect={props.onSelect}
            suggest={props.slotSuggestions}
            theme={props.themeText}
            part={part}
            bindings={propBindingsOf(props.texts.get(part.file) ?? "")}
            assets={props.assets}
            onEverywhere={props.onWordsEverywhere ?? null}
          />
        );
      }
      case "position":
        return <PositionSection hands={hands} key={name} />;
      case "layout":
        return (
          <LayoutSection
            hands={hands}
            key={name}
            nodes={
              selection.kind === "elements" || selection.kind === "screen"
                ? selection.nodes
                : new Map()
            }
          />
        );
      case "type":
        return <TypeSection hands={hands} key={name} usedFonts={props.usedFonts} />;
      case "fill":
        return <Fragment key={name}>{props.slot("fill", hands)}</Fragment>;
      case "stroke":
        return <StrokeSection hands={hands} key={name} />;
      case "path":
        return <PathSection hands={hands} key={name} />;
      case "corners":
        return <CornersSection hands={hands} key={name} />;
      case "effects":
        return <Fragment key={name}>{props.slot("effects", hands)}</Fragment>;
      case "layer":
        return <LayerSection hands={hands} key={name} />;
    }
  };
  // As the selection's bar: the same sections, giving only the rows the bar's table names.
  if (props.bar) {
    const first = hands.elements[0];
    const rows = barRowsOf(
      barKindOf({
        selection: selection.kind,
        count: selection.kind === "elements" ? selection.elements.length : 0,
        use: sections.includes("component"),
        words: sections.includes("type"),
        picture: first?.node.tag === "img",
        stacks: /flex|grid/u.test(first?.computed.display ?? ""),
      }),
    );
    if (rows.length === 0) return null;
    return (
      <aside
        aria-label="Properties"
        className="flex min-w-0 items-center gap-2 text-foreground"
        data-zerops-surface="design-inspector"
        key={key}
      >
        <InspectorLooksOnly value={!props.mayEdit}>
          <InspectorBarRows value={rows}>{sections.map(section)}</InspectorBarRows>
        </InspectorLooksOnly>
      </aside>
    );
  }
  return (
    <aside
      aria-label="Properties"
      className="flex max-h-full min-h-0 w-full shrink-0 flex-col text-foreground"
      data-zerops-surface="design-inspector"
    >
      {sections.length === 0 ? (
        props.design === undefined ? (
          <div className="p-3">
            <EmptyState size="line">
              Select a screen or an element to see its properties.
            </EmptyState>
          </div>
        ) : (
          <ScrollArea className="min-h-0 flex-1">
            <InspectorLooksOnly value={!props.mayEdit}>
              <List>
                {props.design}
                {props.exportSection}
              </List>
            </InspectorLooksOnly>
          </ScrollArea>
        )
      ) : (
        <ScrollArea className="min-h-0 flex-1" key={key}>
          <InspectorLooksOnly value={!props.mayEdit}>
            <List>
              {sections.map(section)}
              {props.exportSection}
            </List>
          </InspectorLooksOnly>
        </ScrollArea>
      )}
    </aside>
  );
}
