/**
 * The projects HQ holds with no Mate, said where a person stands without asking: one quiet line and
 * the way to Git's Kept code, where each is and what may be done with it. Under the Overview's title
 * and on the first run's screen, which replaces it.
 */
import { Link } from "@tanstack/react-router";

import { useCodeStandings } from "~/zerops/useCodeStandings";
import { useHqStructure } from "~/zerops/useHqOffers";

import { InlineButton } from "../ui/button";
import { Text } from "../ui/text";
import { noMateLine, noMateProjects } from "./NoMateProjects.logic";

/** How many there are in the organization in view, as Git's page decides each one's standing. */
export function useNoMateProjects(): number {
  const structure = useHqStructure();
  const codeStandings = useCodeStandings();
  return noMateProjects(
    structure?.apps.map(({ id }) => id) ?? [],
    (appId) => codeStandings(appId).standing,
  );
}

export function NoMateProjects({ count }: { readonly count: number }) {
  const line = noMateLine(count);
  if (line === undefined) return null;
  return (
    <Text variant="description">
      {line}{" "}
      <InlineButton render={<Link search={{ tab: "kept" }} to="/git" />}>Kept code</InlineButton>
    </Text>
  );
}
