import { roleAtLeast } from "@t3tools/shared/zeropsRoles";

import { Button } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/empty";
import { Switch } from "~/components/ui/switch";
import { useAccountOperations } from "~/zerops/accountOperations";
import { useAutoUpdatePolicy } from "~/zerops/useAutoUpdatePolicy";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";

import { ZeropsHqCard } from "../zerops/ZeropsHqCard";
import { SettingsPageContainer, SettingsRow, useSettingsSearchTarget } from "./settingsLayout";
import { searchableSetting } from "./settingsSearch";

const autoUpdate = searchableSetting("hq-auto-update");
const hqCard = searchableSetting("hq");

export function HqSettings() {
  return (
    <SettingsPageContainer>
      <HqSettingsContent />
    </SettingsPageContainer>
  );
}

function HqSettingsContent() {
  const { activeOrganization } = useZeropsSession();
  const admin = roleAtLeast(activeOrganization?.roleCode, "ADMIN");
  const { policy, again } = useAutoUpdatePolicy(admin);
  const operations = useAccountOperations();
  const hqTarget = useSettingsSearchTarget<HTMLDivElement>(hqCard.id);
  const enabled = policy.policy.kind === "known" ? policy.policy.enabled : null;
  const canSwitch = admin && enabled !== null;

  if (activeOrganization === null) {
    return (
      <EmptyState title="No organization chosen">
        Choose an organization in the account menu to view its HQ.
      </EmptyState>
    );
  }

  const setEnabled = (nextEnabled: boolean) => {
    void operations.submit(
      { kind: "set-auto-update-policy", orgId: activeOrganization.id, enabled: nextEnabled },
      policy.requestId,
    );
  };

  return (
    <>
      <SettingsRow
        {...autoUpdate}
        description="Updates only when a Mate is idle. Rolls back if the new version fails."
        status={
          <>
            <span>{policy.words}</span>
            {!admin ? <span> · Organization admins and the owner can change this.</span> : null}
            {policy.error ? <span role="alert"> · {policy.error}</span> : null}
          </>
        }
        control={
          policy.retryRead || canSwitch ? (
            <>
              {policy.retryRead ? (
                <Button size="sm" variant="secondary" onClick={again}>
                  Retry read
                </Button>
              ) : null}
              {canSwitch ? (
                <>
                  {policy.recoverable ? (
                    <Button size="sm" variant="secondary" onClick={() => setEnabled(!enabled)}>
                      Send new change: {enabled ? "Off" : "On"}
                    </Button>
                  ) : null}
                  <Switch
                    aria-label={autoUpdate.title}
                    checked={enabled}
                    disabled={!policy.editable}
                    onCheckedChange={(nextEnabled) => {
                      if (policy.editable) setEnabled(nextEnabled);
                    }}
                  />
                </>
              ) : null}
            </>
          ) : null
        }
      />
      <div id={hqCard.id} ref={hqTarget} tabIndex={-1} className="rounded-control px-3">
        <ZeropsHqCard />
      </div>
    </>
  );
}
