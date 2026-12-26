/**
 * The organization choice, as a person in several organizations meets it after signing in: the
 * screen alone (`ZeropsOrganizationChoice`), the first organization focused.
 *
 * Served by the dev server at `/design-organizations.html` (`?theme=dark`); open it at 1786 × 1000.
 * `?count=0` an account in no organization; `?signout=fails` Sign out failing. A pick says which
 * organization it took under the card. `?switch=N` draws the menu's switch (`OrganizationSwitch`),
 * `&names=short` with short names, `&names=endless` with one longer than the list may be wide.
 * Fixtures only: no route imports this module.
 */
import type { ZeropsOrganization } from "@t3tools/client-runtime/zerops";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";

import { SidebarProvider } from "~/components/ui/sidebar";
import { OrganizationSwitch } from "~/components/zerops/OrganizationSwitch";
import { ZeropsOrganizationChoice } from "~/components/zerops/ZeropsOrganizationScope";
import type { AppRouter } from "~/router";
import { ZeropsSessionContext } from "~/zerops/sessionContext";
import type { ZeropsSessionValue } from "~/zerops/ZeropsSessionProvider";
import "../index.css";
import { PICTURED } from "./account-panel.fixtures";

const params = new URLSearchParams(location.search);

const ORGANIZATIONS: ReadonlyArray<ZeropsOrganization> = [
  { id: "c-north", name: "Northwind Studio", membershipId: "cu-north", roleCode: "OWNER" },
  {
    id: "c-acme",
    name: "Acme Retail",
    picture: PICTURED.organization.picture,
    membershipId: "cu-acme",
    roleCode: "ADMIN",
  },
  {
    id: "c-lab",
    name: "Open Source Lab with a rather long organization name",
    membershipId: "cu-lab",
    roleCode: "DEVELOPER",
  },
];

function HarnessPage() {
  const [picked, setPicked] = useState<string | null>(null);
  const organizations = params.get("count") === "0" ? [] : ORGANIZATIONS;
  return (
    <>
      <ZeropsOrganizationChoice
        email="marie.cerna@example.com"
        organizations={organizations}
        onSelect={(membershipId) =>
          setPicked(organizations.find((each) => each.membershipId === membershipId)?.name ?? null)
        }
        onSignOut={() =>
          new Promise((resolve, reject) =>
            setTimeout(
              () => (params.get("signout") === "fails" ? reject(new Error("refused")) : resolve()),
              600,
            ),
          )
        }
      />
      {picked === null ? null : (
        <p className="fixed inset-x-0 bottom-16 text-center text-caption text-muted-foreground">
          Picked {picked}
        </p>
      )}
    </>
  );
}

/** `?switch=N`: the menu's switch for a person in N organizations, beside one invitation. */
const SWITCHED = Number(params.get("switch") ?? 0);

const NAMES: Record<string, ReadonlyArray<string>> = {
  short: ["KGM", "Mate"],
  endless: [
    "KGM",
    "Northwind International Institute for Applied Research and Development of Sustainable Systems",
  ],
};

function SwitchPage() {
  const names = NAMES[params.get("names") ?? ""] ?? ORGANIZATIONS.map(({ name }) => name);
  const organizations = Array.from({ length: SWITCHED }, (_, index) => {
    const from = ORGANIZATIONS[index % ORGANIZATIONS.length]!;
    return {
      ...from,
      id: `${from.id}-${String(index)}`,
      membershipId: `${from.membershipId}-${String(index)}`,
      name:
        index < names.length
          ? names[index]!
          : `${names[index % names.length]!} ${String(index + 1)}`,
    };
  });
  const [shown, setShown] = useState(organizations[0]?.membershipId);
  const session = {
    status: "signed-in",
    user: {
      id: "u-harness",
      email: "marie.cerna@example.com",
      clientUserList: params.has("names")
        ? []
        : [
            {
              clientId: "c-invited",
              status: "WAITING_AUTHORIZATION",
              client: { id: "c-invited", accountName: "Fernhill Books" },
            },
          ],
    },
    organizations,
    activeOrganization: organizations.find((each) => each.membershipId === shown) ?? null,
    selectOrganization: async (membershipId: string) => setShown(membershipId),
  } as unknown as ZeropsSessionValue;
  return (
    <ZeropsSessionContext.Provider value={session}>
      <SidebarProvider>
        <div className="p-3">
          <OrganizationSwitch />
        </div>
      </SidebarProvider>
    </ZeropsSessionContext.Provider>
  );
}

const router = createRouter({
  routeTree: createRootRoute({ component: SWITCHED > 0 ? SwitchPage : HarnessPage }),
  history: createMemoryHistory({ initialEntries: ["/"] }),
}) as unknown as AppRouter;

createRoot(document.getElementById("design")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
