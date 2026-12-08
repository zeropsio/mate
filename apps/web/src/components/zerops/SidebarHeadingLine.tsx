/**
 * What a project's places are doing as this tab watches them (D′): what landed stands for
 * `LANDING_MS`, for the environment tag on the project's row (`SidebarProjectSites.tsx`). What it
 * says is `SidebarHeadingLine.logic.ts`'s.
 */
import { useEffect, useState } from "react";

import type { SitesLine } from "@t3tools/client-runtime/data/projections/project";

import { headingLanding, LANDING_MS, type HeadingLanding } from "./SidebarHeadingLine.logic";

/**
 * What this tab watched land in `input`, while it stands ({@link LANDING_MS}): its pill wears ok.
 * Read whether the project's row is open or folded, so a release that lands while folded is
 * still watched.
 */
export function useHeadingLine(input: SitesLine | undefined): {
  readonly landing: HeadingLanding | undefined;
} {
  const [landing, setLanding] = useState<HeadingLanding | undefined>(undefined);
  const [before, setBefore] = useState<SitesLine | undefined>(input);
  if (before !== input) {
    setBefore(input);
    const landed = input === undefined ? undefined : headingLanding(before, input);
    if (landed !== undefined) setLanding(landed);
  }
  useEffect(() => {
    if (landing === undefined) return;
    const timer = setTimeout(() => {
      setLanding(undefined);
    }, LANDING_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [landing]);
  return { landing };
}
