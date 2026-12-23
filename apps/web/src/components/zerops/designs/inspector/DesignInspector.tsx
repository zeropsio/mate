/**
 * The canvas's properties column: what is selected, section by section, each only where it
 * applies. It holds nothing of the design: it reads the selection as plain values and answers
 * edits, and a value being dragged as a preview.
 */
import type { DesignPart, DesignToken, NodeId, ScreenEdit } from "@t3tools/shared/design/model";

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
import type { InspectorHands } from "./InspectorParts";
import {
  EffectsSection,
  FillSection,
  LayerSection,
  StrokeSection,
  TypeSection,
} from "./LookSections";
import { ComponentSection, ScreenSection } from "./ScreenSections";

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
  /** False for a person who may only look: every control is held. */
  readonly mayEdit: boolean;
  readonly onEdit: (edit: ScreenEdit) => void;
  /** A value while it is dragged; null ends the preview, after `onEdit` when it set one. */
  readonly onPreview: (edit: ScreenEdit | null) => void;
  /** A press on an instance's slot selects what fills it. */
  readonly onSelect: (nodes: ReadonlyArray<NodeId>) => void;
  /** Shows the component's file on the canvas; null where the canvas cannot show it. */
  readonly onGoToComponent: ((file: string) => void) | null;
  readonly onDetach: (nodes: ReadonlyArray<NodeId>) => void;
}

export function DesignInspector(props: DesignInspectorProps) {
  const { selection, parts } = props;
  const sections = inspectorSections(selection, parts);
  const hands: InspectorHands = {
    elements: targetsOf(selection),
    tokens: props.tokens,
    usedColors: props.usedColors,
    mayEdit: props.mayEdit,
    edit: props.onEdit,
    preview: props.onPreview,
  };
  // A new selection starts every section afresh: a per-side toggle is the selection's own.
  const key = hands.elements.map((element) => element.node.id).join(" ");
  const section = (name: InspectorSectionId) => {
    switch (name) {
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
            onSelect={props.onSelect}
            part={part}
          />
        );
      }
      case "position":
        return <PositionSection hands={hands} key={name} />;
      case "layout":
        return <LayoutSection hands={hands} key={name} />;
      case "type":
        return <TypeSection hands={hands} key={name} usedFonts={props.usedFonts} />;
      case "fill":
        return <FillSection assets={props.assets} hands={hands} key={name} />;
      case "stroke":
        return <StrokeSection hands={hands} key={name} />;
      case "corners":
        return <CornersSection hands={hands} key={name} />;
      case "effects":
        return <EffectsSection hands={hands} key={name} />;
      case "layer":
        return <LayerSection hands={hands} key={name} />;
    }
  };
  return (
    <aside
      aria-label="Properties"
      className="flex h-full w-[260px] shrink-0 flex-col border-border border-s bg-background text-foreground"
      data-zerops-surface="design-inspector"
    >
      {sections.length === 0 ? (
        <EmptyState size="line">Select a screen or an element to see its properties.</EmptyState>
      ) : (
        <ScrollArea className="min-h-0 flex-1" key={key}>
          <List>{sections.map(section)}</List>
        </ScrollArea>
      )}
    </aside>
  );
}
