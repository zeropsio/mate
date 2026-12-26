/**
 * Tailwind's browser build, the script every page of a design carries in itself: a sandboxed frame
 * has no origin, so a file it loads is never kept for it, and each frame downloaded it anew; one
 * download that failed left that page without its built rules until the canvas was loaded again.
 * Its text comes once, as a chunk of its own, when the first page asks for it.
 */
import { useEffect, useState } from "react";

/** The script, as a page's Tailwind (`ComposeTailwind`). */
type Script = { readonly script: string };

let loaded: Script | null = null;
let loading: Promise<Script> | null = null;

/** Tailwind's script for a page, loaded once. */
export const designTailwind = (): Promise<Script> =>
  (loading ??= import("@tailwindcss/browser?raw").then(
    ({ default: script }) => (loaded = { script }),
  ));

/** Tailwind's script for a page once it is here, else null (and it is asked for). */
export function useDesignTailwind(): Script | null {
  const [tailwind, setTailwind] = useState(loaded);
  useEffect(() => {
    if (tailwind !== null) return;
    let left = false;
    void designTailwind().then((now) => {
      if (!left) setTailwind(now);
    });
    return () => {
      left = true;
    };
  }, [tailwind]);
  return tailwind;
}
