import type { RepoState } from "~/components/zerops/gitMirror.logic";

type CodePress =
  | { readonly kind: "connect" | "reconnect" }
  | { readonly kind: "open"; readonly href: string };

/** The Code tab has one action for the repository's existing state and remote write offer. */
export function codePress(state: RepoState, canConnect: boolean): CodePress | null {
  if (canConnect && state.fix === "connect") return { kind: "connect" };

  const href = state.destination?.href;
  if (!href?.startsWith("https://github.com/")) return null;

  if (
    canConnect &&
    (state.fix === "reconnect" ||
      state.fix === "set-up-github" ||
      (state.fix === "replace-token" && state.tone === "bad"))
  ) {
    return { kind: "reconnect" };
  }
  return { kind: "open", href };
}
