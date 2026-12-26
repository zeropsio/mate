/**
 * The free tier, at the foot of the menu at an account's first run: the room it holds (each Mate,
 * Stage and Production one project of its 2, `freeTier`) drawn as a meter, and what a first top-up
 * of $10 unlocks, in Zerops' own offer: the paid tier and $50 of promo credit. Top-ups are made in
 * HQ, by someone who may edit the organization's finances (`useCreditOffers`); anyone else is told
 * to ask an owner. Said only on a known free tier: on the paid tier, or while unread, nothing.
 */
import { useAtomValue } from "@effect/atom-react";
import { freeTierAtom, type FreeTier } from "@t3tools/client-runtime/data";
import { CheckIcon, ExternalLinkIcon } from "lucide-react";
import { Atom } from "effect/reactivity";

import { hqCreditUrl, TOP_UP } from "~/zerops/hqCredit";
import { useCreditOffers } from "~/zerops/usePlatformCapabilities";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";

import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Meter } from "../ui/meter";
import { Separator } from "../ui/separator";
import { SidebarGroup } from "../ui/sidebar";
import { Text } from "../ui/text";

/** What the first top-up unlocks, beside the paid tier itself (Zerops' billing: free and paid limits). */
const UNLOCKS = [
  "$50 of promo credit",
  "Room for 50 instead of 2",
  "Bigger servers and dedicated CPU",
] as const;

const NO_TIER = Atom.make<FreeTier | null>(null);

/** The organization on show's free tier, read while the menu shows it (`freeTierAtom`). */
export function SidebarFreeTier() {
  const { activeOrganization } = useZeropsSession();
  const organizationId = activeOrganization?.id ?? null;
  const tier = useAtomValue(organizationId === null ? NO_TIER : freeTierAtom(organizationId));
  const { addCredit } = useCreditOffers();
  // Before the first project there is nothing used to say.
  if (tier === null || organizationId === null || tier.projects === 0) return null;
  return (
    // On the menu list's own edges, so it lines up with the place above it.
    <SidebarGroup className="shrink-0" variant="list">
      <FreeTierCard tier={tier} topUp={addCredit ? hqCreditUrl(organizationId) : null} />
    </SidebarGroup>
  );
}

/** The card itself: `topUp` is HQ's billing page for one who may top up, else `null`. */
export function FreeTierCard({
  tier,
  topUp,
}: {
  readonly tier: FreeTier;
  readonly topUp: string | null;
}) {
  const full = tier.projects >= tier.limit;
  return (
    <Card data-zerops-surface="sidebar-free-tier" size="sm">
      <div className="flex items-baseline justify-between gap-3">
        <Text render={<p />} variant="heading">
          Free tier
        </Text>
        <Text variant="meta">
          {tier.projects} of {tier.limit} used
        </Text>
      </div>
      <Meter
        label="Free tier used"
        size="sm"
        tone={full ? "warning" : "neutral"}
        value={tier.projects / tier.limit}
      />
      <Text render={<p />} variant="note">
        Each Mate, Stage and Production takes one.
      </Text>
      <Separator className="my-1" />
      <Text render={<p />} variant="description">
        Top up $10 to unlock the paid tier:
      </Text>
      <ul className="flex flex-col gap-1">
        {UNLOCKS.map((unlock) => (
          <li className="flex items-center gap-2" key={unlock}>
            <CheckIcon aria-hidden="true" className="size-3.5 shrink-0 text-status-ok" />
            <Text variant="remark">{unlock}</Text>
          </li>
        ))}
      </ul>
      {topUp === null ? (
        <Text className="mt-1" render={<p />} variant="note">
          Owners and members who manage billing top up. Ask an owner.
        </Text>
      ) : (
        <Button
          className="mt-1 self-start"
          render={<a href={topUp} rel="noreferrer" target="_blank" />}
          size="sm"
          variant="secondary"
        >
          {TOP_UP}
          <ExternalLinkIcon aria-hidden="true" />
        </Button>
      )}
    </Card>
  );
}
