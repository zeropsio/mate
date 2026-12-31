/**
 * The hand that draws, as the canvas holds it: everything a person who changes a design reaches
 * for (its acts, the cards and sheets of properties and layers, notes, menus, pickers, the pages
 * the system draws, the asks) and nothing one who only looks needs. The app puts its hand in
 * (`hand.tsx`, `DesignCanvas`'s `hand`); a design handed on has `NO_HAND`, so its viewer's pack
 * never carries any of it. Fixed for a canvas's life: its hooks are called as the canvas's own.
 */
import {
  createContext,
  use,
  type ComponentType,
  type JSXElementConstructor,
  type ReactNode,
} from "react";

import type { ComposeTailwind } from "@t3tools/shared/design/compose";

import type { DesignSessionStore } from "../designSession";
import type { DesignSource } from "../source";
import type { CanvasAct } from "./canvasActs";
import type { DesignCanvasProps } from "./DesignCanvas";
import { actIn, VIEW_ACTS } from "./viewActs";

type Of<Module, Name extends keyof Module> = Module[Name];
/** A component of the hand, by what it takes: one that draws nothing stands for it as well. */
type Part<Component> = ComponentType<
  Component extends JSXElementConstructor<infer Props> ? Props : never
>;
type Acts = typeof import("./canvasActs");
type Pictures = typeof import("../pictures/MakePicture");
type Heads = typeof import("./HeadActs");
type Phone = typeof import("../versions/usePhonePage");
type Sheets = typeof import("./CanvasSheet");
type Layers = typeof import("../layers/LayersFloat");
type Names = typeof import("../layers/SelectionName");
type Where = typeof import("../layers/WhereIAm");
type Versions = typeof import("../versions/KeepVersion");

export interface CanvasHand {
  /** Every act a key, a menu or a bar runs; without a hand, the view's alone. */
  readonly acts: ReadonlyArray<CanvasAct>;
  readonly nudge: Of<Acts, "nudge">;
  readonly setOpacity: Of<Acts, "setOpacity">;
  /** ⌘F: the layers list, its search in hand. */
  readonly findLayer: (store: DesignSessionStore) => void;
  /** Each page's picture made while the canvas stands, where its host hands none. */
  readonly Stills: ComponentType<{
    readonly source: DesignSource;
    readonly tailwind: ComposeTailwind;
    readonly children: ReactNode;
  }>;
  /** Whether the properties stand with nothing chosen, as the person left them. */
  readonly usePropertiesShown: () => readonly [boolean, (shown: boolean) => void];
  /** Whether the left column stands, as the person left it; null until they chose. */
  readonly useLayersShown: () => readonly [boolean | null, (shown: boolean) => void];
  /** What follows the view and only writes: the system's pages, the text editor. */
  readonly OnStage: ComponentType<{ readonly onAsk: DesignCanvasProps["onAsk"] }>;
  /** The pages that arrived out of view, named in the corner bar. */
  readonly NewPages: ComponentType;
  /** The pages' guides and layout grids, over the pages and under the canvas's marks (⌃G). */
  readonly PageAids: ComponentType;
  /** The zoom menu's rows for the rulers and the layout guides. */
  readonly ViewItems: ComponentType;
  /** The rulers along the stage's top and left (⇧R), under the bars. */
  readonly Rulers: ComponentType;
  /** Over the canvas: Bring a page, the pen's and the picture's pickers. */
  readonly Pickers: ComponentType;
  readonly Notes: Part<Of<typeof import("./CanvasNotes"), "CanvasNotes">>;
  readonly Menus: Part<Of<typeof import("./CanvasMenus"), "CanvasMenus">>;
  readonly LayersFloat: Part<Of<Layers, "LayersFloat">>;
  readonly BringBackOffers: Part<Of<typeof import("../people/BringBackOffers"), "BringBackOffers">>;
  /** The fields a page may take, beside the text and picture tools. */
  readonly FieldPress: ComponentType;
  readonly AskPress: Part<Of<typeof import("./AskPress"), "AskPress">>;
  readonly MakePicture: Part<Of<Pictures, "MakePicture">>;
  /** Edit photo in words, beside the picture press. */
  readonly EditPhoto: ComponentType;
  readonly HeadActs: Part<Of<Heads, "HeadActs">>;
  readonly HeadBuild: Part<Of<Heads, "HeadBuild">>;
  readonly HeadMore: Part<Of<Heads, "HeadMore">>;
  readonly PhoneSign: Part<Of<Heads, "PhoneSign">>;
  readonly usePhonePage: Of<Phone, "usePhonePage">;
  readonly CanvasSheet: Part<Of<Sheets, "CanvasSheet">>;
  readonly SheetValues: Part<Of<Sheets, "SheetValues">>;
  readonly SystemColumn: Part<Of<typeof import("../system/SystemColumn"), "SystemColumn">>;
  readonly SelectionName: Part<Of<Names, "SelectionName">>;
  readonly WhereIAm: Part<Of<Where, "WhereIAm">>;
  readonly KeepVersion: Part<Of<Versions, "KeepVersion">>;
  readonly InspectorInSheet: Part<
    Of<typeof import("../inspector/InspectorParts"), "InspectorInSheet">
  >;
  /** Play's slides put in order. */
  readonly SlideSorter: Part<Of<typeof import("../io/SlideSorter"), "SlideSorter">>;
}

const nothing = () => null;

/** A design looked at and never written to: the view alone. */
export const NO_HAND: CanvasHand = {
  acts: VIEW_ACTS,
  nudge: () => Promise.resolve(),
  setOpacity: () => Promise.resolve(),
  findLayer: nothing,
  Stills: ({ children }) => children,
  usePropertiesShown: () => [false, nothing],
  useLayersShown: () => [null, nothing],
  OnStage: nothing,
  NewPages: nothing,
  PageAids: nothing,
  ViewItems: nothing,
  Rulers: nothing,
  Pickers: nothing,
  Notes: nothing,
  Menus: nothing,
  LayersFloat: nothing,
  BringBackOffers: nothing,
  FieldPress: nothing,
  AskPress: nothing,
  MakePicture: nothing,
  EditPhoto: nothing,
  HeadActs: nothing,
  HeadBuild: nothing,
  HeadMore: nothing,
  PhoneSign: nothing,
  usePhonePage: nothing,
  CanvasSheet: nothing,
  SheetValues: nothing,
  SystemColumn: nothing,
  SelectionName: nothing,
  WhereIAm: nothing,
  KeepVersion: nothing,
  InspectorInSheet: ({ children }) => children,
  SlideSorter: nothing,
};

export const CanvasHandContext = createContext<CanvasHand>(NO_HAND);

/** The canvas's acts by their ids: the hand's, or the view's alone. */
export function useActs(): (id: string) => CanvasAct | undefined {
  const { acts } = use(CanvasHandContext);
  return (id) => actIn(acts, id);
}
