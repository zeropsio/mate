import { zeropsAccountDisplay, zeropsOrganizationRoleLabel } from "@t3tools/client-runtime/zerops";
import { zeropsErrorMessage } from "@t3tools/client-runtime/zerops/errors";
import { Link } from "@tanstack/react-router";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Failure } from "~/components/ui/failure";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import { useViewerCalled } from "~/zerops/useZeropsMateOwners";

import { PersonAvatar } from "../zerops/primitives";
import { SettingsPageContainer, SettingsRow } from "./settingsLayout";
import { searchableSetting } from "./settingsSearch";

export function AccountSettings() {
  const { activeOrganization, signOut, status, user } = useZeropsSession();
  const [error, setError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const called = useViewerCalled();
  const account = status === "signed-in" ? zeropsAccountDisplay(user, called) : null;

  return (
    <SettingsPageContainer>
      <SettingsRow
        {...searchableSetting("account")}
        description={
          account === null
            ? "No Zerops account is signed in on this browser."
            : "Signed in on this browser."
        }
        status={
          account === null ? null : (
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1" data-zerops-account-line>
              <span className="flex min-w-0 items-center gap-2 text-foreground">
                <PersonAvatar
                  name={account.fullName ?? account.name}
                  picture={account.avatarUrl}
                  size={24}
                />
                <span className="wrap-anywhere">{account.fullName ?? account.name}</span>
              </span>
              {account.email === null ? null : (
                <span className="wrap-anywhere">{account.email}</span>
              )}
              {activeOrganization === null ? null : (
                <span className="wrap-anywhere">
                  {zeropsOrganizationRoleLabel(activeOrganization)} in {activeOrganization.name}
                </span>
              )}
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
      {error ? <Failure cause={error} className="mx-3" role="alert" size="line" /> : null}
    </SettingsPageContainer>
  );
}
