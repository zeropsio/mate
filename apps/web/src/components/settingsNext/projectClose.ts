/**
 * The way off a project's page: back to the page it was opened from, past every tab and sheet the
 * reader opened on it since. Opened from a link, with no page of the app before it, it goes to the
 * projects.
 */
import { useRouter, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

/** An address of the project's page in this tab's history, and where the page before it lies. */
export interface ProjectVisit {
  readonly index: number;
  /** The history index of the page it was opened from; below 0: none of the app's. */
  readonly from: number;
}

/**
 * Where the page the project was opened from lies, as the address at `index` opens: what that
 * address was given before (Back to it), else the last address's own while the page stays open
 * and goes on, else the address before it.
 */
export function openedFrom(
  index: number,
  given: number | undefined,
  last: ProjectVisit | null,
): number {
  if (given !== undefined) return given;
  return last !== null && index >= last.index ? last.from : index - 1;
}

/** Each address's answer by its history key, so Back to a tab from another page still knows it. */
const FROM_BY_KEY = new Map<string, number>();

export function useCloseProject(): () => void {
  const router = useRouter();
  const at = useRouterState({ select: ({ location }) => location.state });
  const index = at.__TSR_index;
  const key = at.__TSR_key;
  const last = useRef<ProjectVisit | null>(null);
  useEffect(() => {
    const from = openedFrom(
      index,
      key === undefined ? undefined : FROM_BY_KEY.get(key),
      last.current,
    );
    last.current = { index, from };
    if (key !== undefined) FROM_BY_KEY.set(key, from);
  }, [index, key]);
  return () => {
    const from = last.current?.from ?? -1;
    if (from >= 0) router.history.go(from - router.history.location.state.__TSR_index);
    else void router.navigate({ to: "/" });
  };
}
