/**
 * The app's hand on the canvas (`canvasHand.ts`): what a person who changes a design has, put in
 * where the app opens one. Nothing imports it on the way to a design handed on.
 */
import { use } from "react";

import { HandedFrames } from "../frame/ScreenFrame";
import { useComposeInputs } from "../frame/composeFrame";
import { InspectorInSheet } from "../inspector/InspectorParts";
import { layersShownPreference, propertiesShownPreference } from "../designPreferences";
import { useDesignSessionStore } from "../designSession";
import { BringPage } from "../io/BringPage";
import { useBringIn } from "../io/bringIn";
import { StartFromFile } from "../io/fileIn";
import { PenPicker } from "../io/PenPicker";
import { SlideSorter } from "../io/SlideSorter";
import { findLayer } from "../layers/layersState";
import { LayersFloat } from "../layers/LayersFloat";
import { SelectionName } from "../layers/SelectionName";
import { WhereIAm } from "../layers/WhereIAm";
import { BringBackOffers } from "../people/BringBackOffers";
import { EditPhoto } from "../pictures/EditPhoto";
import { MakePicture } from "../pictures/MakePicture";
import { MakingBoxes } from "../pictures/MakingBoxes";
import { PhotoEdit } from "../pictures/PhotoEdit";
import { Vectorise } from "../pictures/Vectorise";
import { usePageStillsMaker } from "../stage/stills";
import { PageStillsContext } from "../stage/stillsContext";
import { CodeLinks } from "../code/CodeLinks";
import { StartFromApp } from "../code/StartFromApp";
import { AppThemeReader } from "../system/AppTheme";
import { SystemColumn } from "../system/SystemColumn";
import { SystemPages } from "../system/SystemPages";
import { SystemToCome } from "../system/SystemToCome";
import { KeepVersion } from "../versions/KeepVersion";
import { usePhonePage } from "../versions/usePhonePage";
import { PageAids } from "./aids/PageAids";
import { Rulers } from "./aids/Rulers";
import { ViewItems } from "./aids/ViewItems";
import { AskPress } from "./AskPress";
import { CANVAS_ACTS, nudge, setOpacity } from "./canvasActs";
import type { CanvasHand } from "./canvasHand";
import { CanvasMenus } from "./CanvasMenus";
import { CanvasNotes } from "./CanvasNotes";
import { CanvasSheet, SheetValues } from "./CanvasSheet";
import { FieldPress } from "./FieldPress";
import { HeadActs, HeadBuild, HeadMore, PhoneSign } from "./HeadActs";
import { NewScreens } from "./NewScreens";
import { TextEditor } from "./TextEditor";

const Stills: CanvasHand["Stills"] = ({ source, tailwind, children }) => {
  const store = useDesignSessionStore();
  const stills = usePageStillsMaker(store, {
    inputs: useComposeInputs(source),
    tailwind,
    built: use(HandedFrames)?.rules,
  });
  return <PageStillsContext value={stills}>{children}</PageStillsContext>;
};

const OnStage: CanvasHand["OnStage"] = ({ onAsk }) => {
  useBringIn({ ask: onAsk });
  return (
    <>
      <CodeLinks />
      <StartFromApp />
      <StartFromFile />
      <AppThemeReader />
      <SystemPages />
      <SystemToCome />
      <TextEditor />
      <MakingBoxes />
    </>
  );
};

const Pickers = () => (
  <>
    <BringPage />
    <PenPicker />
    <Vectorise />
    <PhotoEdit />
  </>
);

export const canvasHand: CanvasHand = {
  acts: CANVAS_ACTS,
  nudge,
  setOpacity,
  findLayer,
  Stills,
  usePropertiesShown: propertiesShownPreference.useValue,
  useLayersShown: layersShownPreference.useValue,
  OnStage,
  NewPages: NewScreens,
  PageAids,
  ViewItems,
  Rulers,
  Pickers,
  Notes: CanvasNotes,
  Menus: CanvasMenus,
  LayersFloat,
  BringBackOffers,
  FieldPress,
  AskPress,
  MakePicture,
  EditPhoto,
  HeadActs,
  HeadBuild,
  HeadMore,
  PhoneSign,
  usePhonePage,
  CanvasSheet,
  SheetValues,
  SystemColumn,
  SelectionName,
  WhereIAm,
  KeepVersion,
  InspectorInSheet,
  SlideSorter,
};
