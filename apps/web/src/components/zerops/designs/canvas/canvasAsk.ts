/**
 * The canvas's way to the composer for presses deep inside it (the Components page): puts words
 * after the canvas's chip for the person to read and send. Absent where no composer stands beside.
 */
import { createContext, use } from "react";

export const CanvasAskContext = createContext<((words: string) => void) | undefined>(undefined);

export const useCanvasAsk = () => use(CanvasAskContext);
