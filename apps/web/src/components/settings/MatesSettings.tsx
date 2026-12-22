/**
 * How the organization's Mates work: when an accepted change is checked and a Mate's own copy is
 * brought up to date, the personas a Mate can start from, and what keeps Mates and HQ running.
 */

import { roleAtLeast } from "@t3tools/shared/zeropsRoles";
import { useAutoUpdatePolicy } from "~/zerops/useAutoUpdatePolicy";
import { useAccountOperations } from "~/zerops/accountOperations";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";

import { Button } from "../ui/button";
import { Switch } from "../ui/switch";
import { FollowSettingsBlock } from "../zerops/FollowSettings";
import { ZeropsHqCard } from "../zerops/ZeropsHqCard";
import { PersonaTemplatesSettings } from "./PersonaTemplatesSettings";
import { SettingsPageContainer, SettingsRow, SettingsSection } from "./settingsLayout";
import { searchableSetting } from "./settingsSearch";
import { TierTagsSetting } from "./TierTagsSetting";

export function MatesSettings() {
  const { activeOrganization } = useZeropsSession();
  const admin = roleAtLeast(activeOrganization?.roleCode, "ADMIN");
  const { policy, again } = useAutoUpdatePolicy(admin);
  const operations = useAccountOperations();

  return (
    <SettingsPageContainer>
      {activeOrganization ? <FollowSettingsBlock level={{ level: "organisation" }} /> : null}
      {/* Keyed by organization: a draft or a write's state never carries into another one. */}
      {activeOrganization ? <PersonaTemplatesSettings key={activeOrganization.id} /> : null}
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
        </SettingsSection>
      ) : null}
    </SettingsPageContainer>
  );
}
