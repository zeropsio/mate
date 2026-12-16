/**
 * The step between a new Mate coming up and its sign-in: "Your project workspace is ready!", until
 * its person presses on. Kept for the tab, by the Mate's name (one per account), so the Mate's own
 * view and the conversation that takes its route say the same; a reload says it once more.
 */
import { create } from "zustand";

const useReadyPressed = create<{ readonly names: ReadonlySet<string> }>(() => ({
  names: new Set(),
}));

/** Whether its person has pressed on, and the press. */
export function useMateReadyStep(name: string): readonly [boolean, () => void] {
  const pressed = useReadyPressed((state) => state.names.has(name));
  return [
    pressed,
    () => useReadyPressed.setState((state) => ({ names: new Set([...state.names, name]) })),
  ];
}
