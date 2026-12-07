/**
 * A project card's ···: the project's own verbs (the page's), and production's rarer ones the card
 * no longer carries (P2) — Roll back to the release before, its history on the Production page, and
 * its addresses: *Put it on your domain* while it has none of its own, *Manage addresses* after.
 */
import { lacksOwnDomain } from "@t3tools/client-runtime/data";
import type { CanonicalGroup } from "@t3tools/client-runtime/zerops";
import { useNavigate } from "@tanstack/react-router";
import { useRef } from "react";

import { useAddressesSheet } from "~/zerops/addressesSheet";
import { useOpenReview } from "~/zerops/review";
import { useProjectRoleOffers } from "~/zerops/usePlatformCapabilities";
import { useAccountOrgId } from "~/zerops/ZeropsAccountData";
import { usePlaceAddresses } from "~/zerops/usePlaceAddresses";

import type { ZeropsMenuEntry } from "../ZeropsProjectMenu";
import { ZeropsProjectRenameMenu } from "../ZeropsProjectRenameMenu";

/** What production's verbs on a card's ··· need (`productionVerbs`). */
export interface CardProductionVerbs {
  readonly projectId: string;
  /** The release a roll back goes to, while production runs well. */
  readonly rollBack: string | undefined;
  /** It has run a release: its history is worth opening. */
  readonly history: boolean;
  /** Something runs there at an address: its addresses can be managed. */
  readonly runs: boolean;
}

export function CardGroupMenu({
  group,
  actions,
  production,
}: {
  readonly group: Pick<CanonicalGroup, "groupId" | "name" | "nameSource">;
  /** The project's own verbs, as the page offers them. */
  readonly actions: ReadonlyArray<ZeropsMenuEntry>;
  readonly production: CardProductionVerbs | undefined;
}) {
  const orgId = useAccountOrgId();
  const openReview = useOpenReview();
  const navigate = useNavigate();
  const anchor = useRef<HTMLSpanElement>(null);
  const projectId = production?.projectId;
  const place = usePlaceAddresses(projectId);
  // None where the viewer's role there changes no address (`projectRoleOffers`).
  const { manageAddresses } = useProjectRoleOffers(projectId);
  const groupId = group.groupId;
  const entries: Array<ZeropsMenuEntry> =
    production === undefined
      ? []
      : [
          ...(production.rollBack === undefined
            ? []
            : [
                {
                  id: "roll-back",
                  label: `Roll back to ${production.rollBack}`,
                  onSelect: () => {
                    // The review returns focus to the menu's trigger when it closes.
                    const from = anchor.current?.querySelector<HTMLElement>("button");
                    openReview(
                      { kind: "rollback", groupId, tag: production.rollBack ?? "" },
                      from === null || from === undefined ? undefined : { from },
                    );
                  },
                },
              ]),
          ...(production.history
            ? [
                {
                  id: "production-history",
                  label: "Production history",
                  onSelect: () => {
                    void navigate({
                      to: "/group/$groupId/$projectId",
                      params: { groupId, projectId: production.projectId },
                    });
                  },
                },
              ]
            : []),
          ...(orgId === null || !manageAddresses || !production.runs
            ? []
            : [
                lacksOwnDomain(place)
                  ? {
                      id: "add-domain",
                      label: "Put it on your domain",
                      onSelect: () => {
                        useAddressesSheet.getState().open({
                          orgId,
                          projectId: production.projectId,
                          groupId,
                          intent: "add-domain",
                        });
                      },
                    }
                  : {
                      id: "manage-addresses",
                      label: "Manage addresses",
                      onSelect: () => {
                        useAddressesSheet
                          .getState()
                          .open({ orgId, projectId: production.projectId, groupId });
                      },
                    },
              ]),
        ];
  return (
    <span className="contents" ref={anchor}>
      <ZeropsProjectRenameMenu
        actions={[
          ...entries,
          ...(entries.length === 0 || actions.length === 0
            ? []
            : [{ id: "production-end", separator: true as const }]),
          ...actions,
        ]}
        group={group}
      />
    </span>
  );
}
