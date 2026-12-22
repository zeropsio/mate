/**
 * Where the empty link (`/`) opens: the overview, on Mine when HQ places a Mate of the reader's
 * own, else on All, where a first visit adds one. A Chief is the organization's, never a project's
 * card, so it never fills Mine. With the organization's last landing remembered it opens there at
 * once, so the overview's reads run beside HQ's sign-in and first answer instead of after them
 * (measured on production: three round trips after HQ's frame); once HQ answers, a landing it no
 * longer matches is replaced, unless the person already chose another filter.
 */
import { useAtomValue } from "@effect/atom-react";
import { shownHqPersonFactsAtom } from "@t3tools/client-runtime/data";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

import { readHomeShowMemory, writeHomeShowMemory } from "./mateIdentityMemory";
import { useHqMatesRead } from "./useHqMatesRead";

type HomeShow = "mine" | "all";

/** The overview's search the landing opens: Mine, or the whole list. */
export interface HomeSearch {
  readonly show?: "mine";
}

type PersonFacts = Readonly<
  Record<
    string,
    { readonly mine?: boolean | undefined; readonly chief?: "mine" | "another" | undefined }
  >
>;

function homeOverviewSearch(facts: PersonFacts): HomeSearch {
  return Object.values(facts).some((person) => person.mine === true && person.chief === undefined)
    ? { show: "mine" }
    : {};
}

const showOf = (search: HomeSearch): HomeShow => (search.show === "mine" ? "mine" : "all");
const searchOf = (show: HomeShow): HomeSearch => (show === "mine" ? { show: "mine" } : {});

/** The landing opened from memory before HQ answered, until HQ's answer confirms or replaces it. */
let opened: { readonly orgId: string; readonly show: HomeShow } | null = null;

/** The landing opened from memory, handed over once: `null` when none waits. */
function takeOpened(): { readonly orgId: string; readonly show: HomeShow } | null {
  const landed = opened;
  opened = null;
  return landed;
}

/**
 * Where the empty link opens now: HQ's choice once it answered, else the organization's remembered
 * one, else `undefined` (wait for HQ).
 */
export function homeLanding(input: {
  readonly organizationId: string | null;
  readonly settled: boolean;
  readonly facts: PersonFacts;
}): HomeSearch | undefined {
  const { organizationId, settled, facts } = input;
  if (settled) {
    const search = homeOverviewSearch(facts);
    if (organizationId !== null) writeHomeShowMemory(organizationId, showOf(search));
    return search;
  }
  const remembered = organizationId === null ? undefined : readHomeShowMemory(organizationId);
  if (organizationId === null || remembered === undefined) return undefined;
  opened = { orgId: organizationId, show: remembered };
  return searchOf(remembered);
}

/** Opens the empty link's landing (`homeLanding`) once, as soon as it is known. */
export function useHomeLanding(): void {
  const { organizationId, settled } = useHqMatesRead();
  const facts = useAtomValue(shownHqPersonFactsAtom);
  const navigate = useNavigate();
  const sentRef = useRef(false);
  useEffect(() => {
    if (sentRef.current) return;
    const search = homeLanding({ organizationId, settled, facts });
    if (search === undefined) return;
    sentRef.current = true;
    void navigate({ to: "/zerops", search, replace: true });
  }, [facts, navigate, organizationId, settled]);
}

/**
 * On the overview: once HQ answers, a landing opened from memory that HQ places elsewhere moves
 * there, while the filter is still the one it opened on. `shown` is the page's filter, `null` in a
 * panel, which has no landing.
 */
export function useHomeLandingSettles(shown: HomeShow | "waiting" | "working" | null): void {
  const { organizationId, settled } = useHqMatesRead();
  const facts = useAtomValue(shownHqPersonFactsAtom);
  const navigate = useNavigate();
  useEffect(() => {
    if (shown === null || opened === null || !settled) return;
    const landed = takeOpened();
    if (landed === null || organizationId !== landed.orgId) return;
    const search = homeOverviewSearch(facts);
    writeHomeShowMemory(landed.orgId, showOf(search));
    if (showOf(search) !== landed.show && shown === landed.show)
      void navigate({ to: "/zerops", search, replace: true });
  }, [facts, navigate, organizationId, settled, shown]);
}
