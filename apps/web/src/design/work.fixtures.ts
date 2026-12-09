/** The people, Mates and crew the work flows' states are about, and the moment they are read. */
import type {
  ProcessMate,
  ProcessPerson,
  ProcessReader,
  ProcessWorkStep,
} from "@t3tools/client-runtime/zerops/work/processSteps";

export const dana: ProcessPerson = { id: "dana", name: "Dana Novak" };
export const lark: ProcessMate = { id: "lark", name: "Lark", tint: "violet" };
const nell: ProcessMate = { id: "nell", name: "Nell", tint: "olive" };
const theo: ProcessMate = { id: "theo", name: "Theo", tint: "sky" };
export const pax: ProcessMate = { id: "pax", name: "Pax", tint: "coral" };
const eddaMate: ProcessMate = { id: "edda", name: "Edda", tint: "amber" };
export const crew = { name: "Feature crew", lead: nell, builders: [theo, pax, eddaMate] };

/** HQ's Work step of a state's change, for Dana, in the words `workStep` gives it. */
export const hqStep = (
  state: ProcessWorkStep["state"],
  word: string,
  more: Partial<Omit<ProcessWorkStep, "state" | "word">> = {},
): ProcessWorkStep => ({ state, word, tone: "quiet", waits: false, ...more });

/** Dana reads every state at a fixed moment, so waits read the same on every look. */
export const at = (time: string) => `2026-12-06T${time}:00Z`;
export const readerAt = (time: string): ProcessReader => ({
  person: dana,
  now: Date.parse(at(time)),
  clock: (iso) => iso.slice(11, 16),
});
