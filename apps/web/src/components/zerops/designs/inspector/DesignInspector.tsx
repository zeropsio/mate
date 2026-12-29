/**
 * The canvas's properties column: what is selected, section by section, each only where it
 * applies. It holds nothing of the design: it reads the selection as plain values and answers
 * edits, and a value being dragged as a preview.
 */
import { PortalMarks } from "~/components/ui/portal-gate";
import type {
  DesignPart,
  DesignToken,
  NodeId,
  Point,
  ScreenEdit,
} from "@t3tools/shared/design/model";

import { Fragment, type ReactNode, use } from "react";

import type { FileChange } from "../designSession";
import { EmptyState } from "~/components/ui/empty";
import { ScrollArea } from "~/components/ui/scroll-area";

import { LayoutSection, PositionSection } from "./GeometrySections";
import {
  inspectorSections,
  partOf,
  targetsOf,
  type InspectorSectionId,
  type InspectorSelection,
  type LayoutGap,
} from "./inspector.logic";
import {
  InspectorDrawnIn,
  InspectorInSheet,
  InspectorLooksOnly,
  type InspectorHands,
} from "./InspectorParts";
import {
  LayerSection,
  PathSection,
  ShapeSection,
  StrokeSection,
  TypeSection,
} from "./LookSections";
import { ComponentSection, DefinitionSection, ScreenSection } from "./ScreenSections";
import { UsesSection } from "./UsesSection";
import { GridSection } from "../canvas/aids/GridSection";
import { propBindingsOf } from "@t3tools/shared/design/props";

/** The panel's mark: a text open for writing stays open while the keys are here. */
const PANEL_MARKS = { "data-keeps-field": "" } as const;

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
  /** One edit, or several as one change (one undo); `run` as `InspectorHands.edit` names it. */
  readonly onEdit: (edit: ScreenEdit | ReadonlyArray<ScreenEdit>, run?: string) => void;
  /** A value while it is dragged; null ends the preview, after `onEdit` when it set one. */
  readonly onPreview: (edit: ScreenEdit | null) => void;
  /** A press on an instance's slot selects what fills it. */
  readonly onSelect: (nodes: ReadonlyArray<NodeId>) => void;
  /** Shows the component's file on the canvas; null where the canvas cannot show it. */
  readonly onGoToComponent: ((file: string) => void) | null;
  readonly onEveryState: ((name: string) => void) | null;
  /**
   * The screen is a page the canvas draws from the theme: it offers only what keeps it drawn (its
   * theme), as a change by hand would make it a page of the person's that no longer follows.
   */
  readonly drawn?: boolean;
  /** Takes a component's card off the canvas. */
  readonly onCloseCard: (file: string) => void;
  /** A component's prop renamed, in its definition and every instance that sets it. */
  readonly onRenameProp: (part: DesignPart, from: string, to: string) => void;
  /** How many times the design's files use a variable. */
  readonly usesOf: (variable: string) => number;
  /** The name of the screen the one shown is a version of; null or absent for a screen of its own. */
  readonly versionOf?: string | null;
  /** The gap of their parent's layout where the chosen elements stand now. */
  readonly gapWhereTheyStand?: () => Promise<LayoutGap | null>;
  /** Where the chosen stand in the window, for what opens beside the panel to stand clear. */
  readonly seenAt?: () => DOMRect | null;
  /** The choice by ids that a change of the page leaves alone; absent: by its elements' names. */
  readonly choice?: string | null;
  /** What a use says of a line becomes what its component says, for every use. */
  readonly onWordsEverywhere?: (
    instance: NodeId,
    line: { readonly prop: string } | { readonly name: string },
  ) => void;
  /** Several edits of the selected screen, and other files' changes, as one change. */
  readonly onChange: (edits: ReadonlyArray<ScreenEdit>, files?: ReadonlyArray<FileChange>) => void;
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
  /** Joining the selected shapes, or how a joined shape joins; the canvas gives it. */
  readonly joinSection?: ReactNode;
  /** The last sections, Prototype and Export: what a press does when played, what may leave the design. */
  readonly exportSection?: ReactNode;
  /** A component's link to the app's file, drawn in its card's head. */
  readonly partLink?: (part: DesignPart) => ReactNode;
  /** What the column says with nothing selected: the design itself (`DesignLevel`). */
  readonly design?: ReactNode;
  /** Where the page of a loose thing chosen stands on the canvas: the thing's X and Y. */
  readonly looseAt?: Point | null;
  /** What the chosen thing is drawn in (`chosenAround`): its lists of variables draw them so. */
  readonly drawnIn?: Readonly<Record<string, string | null>>;
}

export function DesignInspector(props: DesignInspectorProps) {
  const { selection, parts } = props;
  const sections = inspectorSections(selection, parts, {
    wordsFirst: use(InspectorInSheet),
    drawn: props.drawn === true,
  });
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
    ...(props.gapWhereTheyStand ? { gapWhereTheyStand: props.gapWhereTheyStand } : {}),
    ...(props.seenAt ? { seenAt: props.seenAt } : {}),
    ...(selection.kind === "elements"
      ? { nodeOf: (node: NodeId) => selection.nodes.get(node) }
      : {}),
  };
  // A new selection starts every section afresh: a per-side toggle is the selection's own. The
  // same one named anew by somebody's change keeps them, and a value being pulled in them.
  const key = props.choice ?? hands.elements.map((element) => element.node.id).join(" ");
  const section = (name: InspectorSectionId) => {
    switch (name) {
      case "definition":
        return selection.kind === "component" ? (
          <DefinitionSection
            key={name}
            mayEdit={props.mayEdit}
            onCloseCard={props.onCloseCard}
            onRenameProp={props.onRenameProp}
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
            versionOf={props.versionOf ?? null}
            {...(props.drawn === true ? { drawn: true } : {})}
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
            onEveryState={props.onEveryState}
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
        return (
          <Fragment key={name}>
            <PositionSection
              corners={!sections.includes("path") && !sections.includes("shape")}
              drawnPart={sections.includes("shape")}
              hands={hands}
              looseAt={props.looseAt ?? null}
            />
            {/* Shapes taken together join here, where their place was just read. */}
            {props.joinSection}
          </Fragment>
        );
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
      case "shape":
        return <ShapeSection hands={hands} key={name} />;
      case "effects":
        return <Fragment key={name}>{props.slot("effects", hands)}</Fragment>;
      case "layer":
        return <LayerSection hands={hands} key={name} />;
      case "grid":
        return <GridSection hands={hands} key={name} />;
    }
  };
  return (
    <InspectorDrawnIn value={props.drawnIn ?? BASE}>
      {/* What it opens (a colour's picker, a weight's list) is the panel's too (`FIELD_HOLDER`). */}
      <PortalMarks marks={PANEL_MARKS}>
        <aside
          aria-label="Properties"
          className="flex max-h-full min-h-0 w-full flex-col text-foreground"
          // A text open for writing stays open while she works here (`FIELD_HOLDER`).
          data-keeps-field=""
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
                  <div className="flex flex-col">
                    {props.design}
                    {props.exportSection}
                  </div>
                </InspectorLooksOnly>
              </ScrollArea>
            )
          ) : (
            <ScrollArea className="min-h-0 flex-1" key={key}>
              <InspectorLooksOnly value={!props.mayEdit}>
                <div className="flex flex-col">
                  {sections.map(section)}
                  {props.exportSection}
                </div>
              </InspectorLooksOnly>
            </ScrollArea>
          )}
        </aside>
      </PortalMarks>
    </InspectorDrawnIn>
  );
}

/** Nothing chosen in any theme: the base. */
const BASE: Readonly<Record<string, string | null>> = {};
