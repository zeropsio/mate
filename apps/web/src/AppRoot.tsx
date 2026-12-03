import { useCallback, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { mateBirthReadOf } from "@t3tools/client-runtime/data";
import { ZeropsAccountData } from "./zerops/ZeropsAccountData";
import { ZeropsAccountEnvironmentProvider } from "./zerops/ZeropsAccountEnvironmentProvider";
import { ZeropsMenuPreview } from "./components/zerops/ZeropsMenuPreview";
import { ZeropsHqNavigation } from "./zerops/hqNavigation";
import { ZeropsHostedLanding } from "./components/zerops/landing/ZeropsHostedLanding";
import { ZeropsHqOverlay } from "./components/zerops/landing/ZeropsHqOverlay";
import { appBasePath } from "./basePath";
import { resolveZeropsAccountGate } from "./routes/-accountGate";
import { mateProjectIdFromPathname } from "./routes/-environmentRoute";
import { RouterProvider } from "@tanstack/react-router";

import { QuitHoldOverlay } from "./components/QuitHoldOverlay";
import { RenderErrorBoundary } from "./components/RenderErrorBoundary";
import { TooltipProvider } from "./components/ui/tooltip";
import { ZeropsAppFailed } from "./components/zerops/landing/ZeropsAppFailed";
import { ZeropsDataStartupFailure } from "./components/zerops/landing/ZeropsDataStartupFailure";
import { ZeropsFrameWait } from "./components/zerops/landing/ZeropsLandingShell";
import { AppAtomRegistryProvider } from "./rpc/atomRegistry";
import type { AppRouter } from "./router";
import { useMateScreenLease } from "./zerops/accountEnvironments";
import { sharedBirthPresentation, useSharedBirthState } from "./zerops/sharedBirths";
import {
  ZeropsSessionProvider,
  type ZeropsSessionStatus,
  useZeropsSession,
} from "./zerops/ZeropsSessionProvider";

export function ZeropsProductHosts({ status }: { readonly status: ZeropsSessionStatus }) {
  if (status !== "signed-in") return null;

  return <QuitHoldOverlay />;
}

function RoutedMateScreen({ projectId }: { readonly projectId: string | null }) {
  const births = useSharedBirthState();
  const birth = projectId === null ? null : mateBirthReadOf(births, projectId);
  const stopped = birth?.kind === "open" && sharedBirthPresentation(birth.birth).stopped;
  useMateScreenLease(stopped ? null : projectId);
  return null;
}

/**
 * The verified account's platform-data owner precedes every inventory consumer; beside the
 * product, the organization's structure from its HQ, which places the inventory's projects.
 */
export function ZeropsAccountDataBoundary({
  children,
  mateProjectId,
}: {
  readonly children: ReactNode;
  readonly mateProjectId: string | null;
}) {
  return (
    <>
      <RoutedMateScreen projectId={mateProjectId} />
      <ZeropsAccountEnvironmentProvider
        pending={<ZeropsMenuPreview />}
        starting={<ZeropsFrameWait label="Starting Zerops data…" signedIn />}
        failed={(failure) => <ZeropsDataStartupFailure {...failure} />}
      >
        <ZeropsHqNavigation />
        {children}
      </ZeropsAccountEnvironmentProvider>
    </>
  );
}

function AccountProductBoundary({ router }: { readonly router: AppRouter }) {
  const { status, user } = useZeropsSession();
  useEffect(() => {
    if (window.location.pathname.replace(/\/$/, "") === `${appBasePath()}/pair`) {
      window.history.replaceState(null, "", `${appBasePath()}/zerops`);
    }
  }, []);
  // The route the hand-over returned to, followed as it changes: a sign-in completes there and
  // opens the account in place once it routes on.
  const pathname = useSyncExternalStore(
    useCallback((changed: () => void) => router.history.subscribe(changed), [router]),
    () => router.history.location.pathname,
  );
  const productPath = pathname.slice(appBasePath().length);
  // The hand-over's callback and the component kit route with no account data beneath them.
  const preAccount = resolveZeropsAccountGate({ pathname: productPath, status }) === "pre-account";
  if (status !== "signed-in" && !preAccount) {
    return <ZeropsHostedLanding />;
  }
  return (
    <AppAtomRegistryProvider key={user?.id ?? "handover"}>
      {preAccount ? (
        <RouterProvider router={router} />
      ) : (
        <ZeropsAccountData>
          <ZeropsAccountDataBoundary mateProjectId={mateProjectIdFromPathname(productPath)}>
            <RouterProvider router={router} />
            <ZeropsProductHosts status={status} />
          </ZeropsAccountDataBoundary>
        </ZeropsAccountData>
      )}
    </AppAtomRegistryProvider>
  );
}

/** No route loader or connection runtime exists before account verification. */
export function AppRoot({ router }: { readonly router: AppRouter }) {
  // A throw above the router says so, rather than leaving the boot frame with nothing to say.
  return (
    <RenderErrorBoundary fallback={<ZeropsAppFailed onReload={() => window.location.reload()} />}>
      {/* One timing for every tooltip, so moving along a row of them opens each at once. */}
      <TooltipProvider>
        <ZeropsSessionProvider>
          <AccountProductBoundary router={router} />
          <ZeropsHqOverlay />
        </ZeropsSessionProvider>
      </TooltipProvider>
    </RenderErrorBoundary>
  );
}
