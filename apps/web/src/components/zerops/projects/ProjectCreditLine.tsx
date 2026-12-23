/**
 * One line where Zerops stopped, or will soon stop, a project of a card or a project page for its
 * credit or its daily cost limit (`projectStop`): which project, when — in Zerops's own hours —
 * and the way out: for credit a top-up in HQ, or asking an owner; for a limit, raising it in
 * Zerops. Amber while away, red once stopped or within the Zerops GUI's own hours. Nothing while
 * all is well, and nothing to anyone but the organization's owners and admins (`mayReadBilling`).
 */
import { ArrowUpRightIcon } from "lucide-react";
import { useAtomValue } from "@effect/atom-react";
import { listedProjectAtom, projectsCreditAtom } from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import type { JSX } from "react";

import { cn } from "~/lib/utils";
import { useAccountDataOptional } from "~/zerops/accountData";
import { hqCreditUrl } from "~/zerops/hqCredit";
import { useCreditOffers } from "~/zerops/usePlatformCapabilities";

import { InlineButton } from "../../ui/button";
import { mayReadBilling } from "@t3tools/client-runtime/zerops/billingAccess";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";

const NO_PROJECT = Atom.make(null);

export function ProjectCreditLine({
  projectIds,
  className,
}: {
  readonly projectIds: ReadonlyArray<string>;
  /** The surface's own line layout (a card's header, a page's column). */
  readonly className?: string;
}): JSX.Element | null {
  const readsBilling = mayReadBilling(useZeropsSessionOptional()?.activeOrganization?.roleCode);
  const credit = useAtomValue(
    projectsCreditAtom(readsBilling ? [...projectIds].sort().join(",") : ""),
  );
  const project = useAtomValue(
    credit.stop === null ? NO_PROJECT : listedProjectAtom(credit.stop.projectId),
  );
  const { addCredit } = useCreditOffers();
  const orgId = useAccountDataOptional()?.orgId ?? null;
  const stop = credit.stop;
  if (stop === null) return null;
  return (
    <p
      className={cn(
        "text-body",
        credit.tone === "out" ? "text-status-failed-text" : "text-status-attention-text",
        className,
      )}
      data-tone={credit.tone}
      data-zerops-surface="project-credit"
    >
      {project?.name ?? "A project"} {stop.sentence}{" "}
      {!stop.topUp ? null : addCredit && orgId !== null ? (
        <InlineButton render={<a href={hqCreditUrl(orgId)} rel="noreferrer" target="_blank" />}>
          Top up in HQ
          <ArrowUpRightIcon aria-hidden="true" />
        </InlineButton>
      ) : (
        "Ask an owner to top up."
      )}
    </p>
  );
}
