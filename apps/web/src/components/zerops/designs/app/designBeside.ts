/**
 * The design whose canvas stands beside the conversation now, by its folder; null where none does
 * (the panel is closed, shows something else, or the design has the whole row). Beside it the
 * conversation leaves the pictures of that design's pages to the canvas (`StepDrawn`).
 */
import { createContext } from "react";

export const DesignBesideContext = createContext<string | null>(null);
