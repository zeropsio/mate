/**
 * The canvas's way to the composer for presses deep inside it (the Components page): a prepared
 * ask, its words in the box and the rest behind the canvas's chip, for the person to read and send. Absent where no composer stands beside.
 */
import { createContext, use } from "react";

import type { PreparedAsk } from "../asks";

export const CanvasAskContext = createContext<((ask: PreparedAsk) => void) | undefined>(undefined);

export const useCanvasAsk = () => use(CanvasAskContext);
