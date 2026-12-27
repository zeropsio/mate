import { createContext } from "react";

/**
 * When the message a link or a chip stands in was written. A change that landed after it wears a
 * dot, so the sentence's "waiting for review" and the chip's landed glyph read as history, not a
 * contradiction; and an address written after its change was over is no longer that change's.
 */
export const ChangeChipMomentContext = createContext<string | null>(null);
