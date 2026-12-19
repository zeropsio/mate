/**
 * Settings → Zerops: which Zerops account this browser holds, the orgs it can
 * see, and the way out — and the organization's inner workings the overview
 * does not carry: its HQ. Signing in happens
 * on the Zerops landing, not here.
 *
 * The page's breadcrumb already says "Zerops"; the rows say what they are
 * about — the account, the organization — without repeating it.
 */

import { Failure } from "~/components/ui/failure";
import { roleAtLeast } from "@t3tools/shared/zeropsRoles";
import { useAutoUpdatePolicy } from "~/zerops/useAutoUpdatePolicy";
import { useAccountOperations } from "~/zerops/accountOperations";
import { Switch } from "../ui/switch";
import { Link } from "@tanstack/react-router";
import { useState } from "react";

import { zeropsOrganizationRoleLabel, zeropsAccountDisplay } from "@t3tools/client-runtime/zerops";
import { zeropsErrorMessage } from "@t3tools/client-runtime/zerops/errors";

import { Button, InlineButton } from "../ui/button";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { PersonAvatar } from "../zerops/primitives";
import { ZeropsHqCard } from "../zerops/ZeropsHqCard";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import { useViewerCalled } from "~/zerops/useZeropsMateOwners";

import { SettingsPageContainer, SettingsRow, SettingsSection } from "./settingsLayout";
import { searchableSetting } from "./settingsSearch";
import { TierTagsSetting } from "./TierTagsSetting";
import { FollowSettingsBlock } from "../zerops/FollowSettings";
import { Text } from "~/components/ui/text";

export function ZeropsSettings() {
  const {
    activeOrganization,
    organizationStatus,
    organizations,
    selectOrganization,
    signOut,
    status,
    user,
  } = useZeropsSession();
  const admin = roleAtLeast(activeOrganization?.roleCode, "ADMIN");
  const { policy, again } = useAutoUpdatePolicy(admin);
  const operations = useAccountOperations();
  const [error, setError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const called = useViewerCalled();
  const account = status === "signed-in" ? zeropsAccountDisplay(user, called) : null;

  return (
    <SettingsPageContainer>
      <SettingsSection title="Zerops" id="zerops">
        <SettingsRow
          {...searchableSetting("zerops-account")}
          title="Account"
          description={
            account === null
              ? "No Zerops account is signed in on this browser."
              : "Signed in on this browser."
          }
          status={
            account === null ? null : (
              <span className="flex items-center gap-2" data-zerops-account-line="true">
                <PersonAvatar
                  name={account.fullName ?? account.name}
                  picture={account.avatarUrl}
                  size={24}
                />
                <span className="truncate text-foreground">{account.fullName ?? account.name}</span>
                {account.email === null ? null : <span className="truncate">{account.email}</span>}
              </span>
            )
          }
          control={
            account === null ? (
              <Button size="sm" variant="secondary" render={<Link to="/zerops" />}>
                Open Zerops
              </Button>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                disabled={signingOut}
                onClick={() => {
                  setSigningOut(true);
                  setError(null);
                  void signOut()
                    .catch((cause: unknown) => {
                      setError(zeropsErrorMessage(cause));
                    })
                    .finally(() => {
                      setSigningOut(false);
                    });
                }}
              >
                Sign out
              </Button>
            )
          }
        />
        {error ? <Failure cause={error} className="mx-3 sm:mx-4" role="alert" size="line" /> : null}
        {organizations.length > 0 ? (
          <SettingsRow
            {...searchableSetting("zerops-organizations")}
            title="Organization"
            description="Environments and permissions come from the organization you pick."
            status={
              activeOrganization
                ? zeropsOrganizationRoleLabel(activeOrganization)
                : "Choose an organization to continue"
            }
            control={
              <Select
                value={activeOrganization?.membershipId ?? null}
                onValueChange={(membershipId) => {
                  if (membershipId) void selectOrganization(membershipId);
                }}
              >
                <SelectTrigger
                  aria-label="Active organization"
                  className="min-w-56"
                  disabled={organizationStatus === "loading"}
                  size="sm"
                >
                  <SelectValue placeholder="Choose organization">
                    {activeOrganization?.name}
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup align="end" alignItemWithTrigger={false}>
                  {organizations.map((organization) => (
                    <SelectItem key={organization.membershipId} value={organization.membershipId}>
                      <span className="flex min-w-0 items-baseline justify-between gap-4">
                        <span className="truncate">{organization.name}</span>
                        <Text className="shrink-0" variant="meta">
                          {zeropsOrganizationRoleLabel(organization)}
                        </Text>
                      </span>
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            }
          />
        ) : null}
      </SettingsSection>
      {activeOrganization ? <FollowSettingsBlock level={{ level: "organisation" }} /> : null}
      {activeOrganization ? (
        <SettingsSection title="Mate versions">
          <SettingsRow
            {...searchableSetting("zerops-auto-update")}
            title="Update Mates automatically"
            description="Updates only when a Mate is idle; rolls back if the new version fails."
            status={
              <>
                <span>{policy.words}</span>
                {!admin ? <span> · Organization admins and the owner can change this.</span> : null}
                {policy.error ? <span role="alert"> · {policy.error}</span> : null}
              </>
            }
            control={
              admin ? (
                <div className="flex items-center gap-2">
                  {policy.retryRead ? (
                    <Button size="sm" variant="secondary" onClick={again}>
                      Retry read
                    </Button>
                  ) : null}
                  {policy.recoverable && policy.policy.kind === "known" ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        if (policy.policy.kind !== "known") return;
                        void operations.submit(
                          {
                            kind: "set-auto-update-policy",
                            orgId: activeOrganization.id,
                            enabled: !policy.policy.enabled,
                          },
                          policy.requestId,
                        );
                      }}
                    >
                      Send new change: {policy.policy.enabled ? "Off" : "On"}
                    </Button>
                  ) : null}
                  {policy.policy.kind !== "known" ? null : (
                    <Switch
                      aria-label="Update Mates automatically"
                      checked={policy.policy.enabled}
                      disabled={!policy.editable}
                      onCheckedChange={(enabled) => {
                        if (!policy.editable) return;
                        void operations.submit(
                          { kind: "set-auto-update-policy", orgId: activeOrganization.id, enabled },
                          policy.requestId,
                        );
                      }}
                    />
                  )}
                </div>
              ) : policy.retryRead ? (
                <Button size="sm" variant="secondary" onClick={again}>
                  Retry read
                </Button>
              ) : null
            }
          />
        </SettingsSection>
      ) : null}
      {activeOrganization ? (
        <SettingsSection title="Tags on Platform projects">
          <TierTagsSetting admin={admin} />
        </SettingsSection>
      ) : null}
      {activeOrganization ? (
        <SettingsSection {...searchableSetting("zerops-hq")} title="HQ">
          <div className="px-3 sm:px-4">
            <ZeropsHqCard />
          </div>
          <Text className="px-3 sm:px-4" render={<p />} variant="note">
            Automated Mates:{" "}
            <InlineButton render={<Link to="/settings/automation" />}>
              Settings › Automation
            </InlineButton>
          </Text>
        </SettingsSection>
      ) : null}
    </SettingsPageContainer>
  );
}
