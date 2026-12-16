/**
 * The step between a new Mate coming up and its first sign-in: "Your project workspace is ready!",
 * until its person presses on. Kept for the tab, by the Mate's project, so the Mate's own view and
 * the conversation that takes its route say the same; a reload says it once more.
 */
import { create } from "zustand";

const useReadyPressed = create<{ readonly mates: ReadonlySet<string> }>(() => ({
  mates: new Set(),
}));

/**
 * Whether a Mate has the ready step: its first sign-in is its person's to give, whether it stands up
 * development after it (`sign-in`, a Mate added to a project) or not (`sign-in-plain`, a new
 * project's). Never one under way or lapsed, a colleague's Mate, nor the Chief, which has no
 * project of its own.
 */
export function mateHasReadyStep(
  mate: { readonly chief?: boolean | undefined },
  kind: string,
  standing: { readonly kind: string; readonly need?: string | undefined } | null,
): boolean {
  return (
    mate.chief !== true &&
    (kind === "sign-in" || kind === "sign-in-plain") &&
    standing?.kind === "needs-sign-in" &&
    standing.need === "first-sign-in"
  );
}

/** Whether the step stands, its person yet to press on, and the press. */
export function useMateReadyStep(
  mate: {
    readonly chief?: boolean | undefined;
    readonly name: string;
    readonly projectId?: string | undefined;
  },
  kind: Parameters<typeof mateHasReadyStep>[1],
  standing: Parameters<typeof mateHasReadyStep>[2],
): readonly [boolean, () => void] {
  const key = mate.projectId ?? mate.name;
  const pressed = useReadyPressed((state) => state.mates.has(key));
  return [
    !pressed && mateHasReadyStep(mate, kind, standing),
    () => useReadyPressed.setState((state) => ({ mates: new Set([...state.mates, key]) })),
  ];
}
