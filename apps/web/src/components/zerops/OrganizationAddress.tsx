import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

import { pressedMergeWork, usePressedAsk } from "~/zerops/usePressedAsk";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";

import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { StatusPage } from "../ui/status-page";
import { organizationAddressVerdict } from "./organizationAddress.logic";

/** What an address naming an organization opens there: home, what waits for the person, a conversation, a release request, a change to merge or the person's computers in a Mate. */
export type OrganizationAddressTarget =
  | { readonly kind: "home" }
  | { readonly kind: "needs-you" }
  | { readonly kind: "conversation"; readonly environmentId: string; readonly threadId: string }
  | { readonly kind: "release-ask"; readonly appId: string }
  | { readonly kind: "merge-ask"; readonly appId: string; readonly number: number }
  | { readonly kind: "computers"; readonly projectId: string };

/**
 * Opens an address that names its organization from outside the app (HQ's link to one it just
 * made, what a notification speaks of): that organization is selected first, then the target's own
 * address takes this one's place, so Back and a reload never pass here again.
 */
export function OrganizationAddress({
  orgId,
  target,
}: {
  readonly orgId: string;
  readonly target: OrganizationAddressTarget;
}) {
  const {
    activeOrganization,
    organizations,
    organizationStatus,
    selectOrganization,
    status,
    user,
  } = useZeropsSession();
  const navigate = useNavigate();
  const verdict = organizationAddressVerdict({
    orgId,
    status,
    organizationStatus,
    organizationIds: organizations.map((organization) => organization.id),
    activeOrganizationId: activeOrganization?.id ?? null,
  });
  const membershipId = organizations.find(
    (organization) => organization.id === orgId,
  )?.membershipId;
  const environmentId = target.kind === "conversation" ? target.environmentId : null;
  const threadId = target.kind === "conversation" ? target.threadId : null;
  const appId = target.kind === "release-ask" ? target.appId : null;
  const mergeAppId = target.kind === "merge-ask" ? target.appId : null;
  const mergeNumber = target.kind === "merge-ask" ? target.number : null;
  const computersOf = target.kind === "computers" ? target.projectId : null;
  const needsYou = target.kind === "needs-you";
  const askPlace = usePressedAsk(verdict === "open" ? appId : null);

  useEffect(() => {
    if (verdict === "open") {
      // The change's own sheet says how it stands, merged since or still waiting.
      if (mergeAppId !== null && mergeNumber !== null) {
        void navigate({
          to: "/group/$groupId/board",
          params: { groupId: mergeAppId },
          search: { work: pressedMergeWork(mergeNumber) },
          replace: true,
        });
        return;
      }
      if (appId !== null) {
        if (askPlace === "board")
          void navigate({ to: "/group/$groupId/board", params: { groupId: appId }, replace: true });
        if (askPlace === "needs-you")
          void navigate({
            to: "/zerops",
            search: { show: "waiting", group: appId },
            replace: true,
          });
        return;
      }
      if (computersOf !== null) {
        void navigate({
          to: "/mate/$projectId",
          params: { projectId: computersOf },
          search: { see: "computers" },
          replace: true,
        });
        return;
      }
      if (needsYou) {
        void navigate({ to: "/zerops", search: { show: "waiting" }, replace: true });
        return;
      }
      void (environmentId === null || threadId === null
        ? navigate({ to: "/", replace: true })
        : navigate({
            to: "/$environmentId/$threadId",
            params: { environmentId, threadId },
            replace: true,
          }));
      return;
    }
    // An address followed inside the app, where the session has chosen already, selects it here.
    if (verdict === "opening" && membershipId !== undefined) void selectOrganization(membershipId);
  }, [
    appId,
    askPlace,
    computersOf,
    environmentId,
    membershipId,
    mergeAppId,
    mergeNumber,
    navigate,
    needsYou,
    selectOrganization,
    threadId,
    verdict,
  ]);

  return (
    <OrganizationAddressView
      email={user?.email ?? null}
      member={verdict !== "not-a-member"}
      subject={target.kind}
    />
  );
}

const WORDS = {
  home: {
    opening: "Opening the organization…",
    refused: "You can't open this organization",
    because: (email: string | null) =>
      email === null ? "You are not a member of it." : `${email} is not a member of it.`,
  },
  "needs-you": {
    opening: "Opening what waits for you…",
    refused: "You can't open this",
    because: () => "It is in an organization you are not a member of.",
  },
  conversation: {
    opening: "Opening the conversation…",
    refused: "You can't open this conversation",
    because: () => "It is in an organization you are not a member of.",
  },
  computers: {
    opening: "Opening your computers…",
    refused: "You can't open this",
    because: () => "It is in an organization you are not a member of.",
  },
  "merge-ask": {
    opening: "Opening the change…",
    refused: "You can't open this change",
    because: () => "It is in an organization you are not a member of.",
  },
  "release-ask": {
    opening: "Opening the release request…",
    refused: "You can't open this release request",
    because: () => "It is in an organization you are not a member of.",
  },
} as const;

export function OrganizationAddressView({
  subject,
  member,
  email,
}: {
  readonly subject: OrganizationAddressTarget["kind"];
  readonly member: boolean;
  /** Who is signed in, which says why an organization made with another account is not theirs. */
  readonly email: string | null;
}) {
  const words = WORDS[subject];
  if (!member)
    return (
      <StatusPage
        actions={<Button render={<Link to="/" replace />}>Go home</Button>}
        title={words.refused}
      >
        <p>{words.because(email)}</p>
      </StatusPage>
    );
  return <StatusPage mark={<Spinner size="md" />} title={words.opening} />;
}
