/**
 * The canvas's way to the composer for presses deep inside it (the Components page): a prepared
 * ask, its words in the box and the rest behind the canvas's chip, for the person to read and send;
 * `send` sends it as their message, for a press that said it asks. Absent where no composer stands
 * beside. The Mate's name beside it, for those presses' words.
 */
import { createContext, use } from "react";

import type { PreparedAsk } from "../asks";

export const CanvasAskContext = createContext<
  ((ask: PreparedAsk, how?: { readonly send: true }) => void) | undefined
>(undefined);

export const useCanvasAsk = () => use(CanvasAskContext);

export const CanvasMateContext = createContext<string | undefined>(undefined);

/** The Mate the canvas asks, by name; "the Mate" where none is named. */
export const useCanvasMate = () => use(CanvasMateContext) ?? "the Mate";
