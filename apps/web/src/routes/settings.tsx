import { Outlet, createFileRoute, redirect, useLocation } from "@tanstack/react-router";

import { GlobalSettingsFrame } from "../components/settings/GlobalSettingsFrame";
import { useNarrowSettings } from "../hooks/useMediaQuery";
import { resolveDoor } from "./-door";
import { loadDoorEnvironmentCount } from "./-doorEnvironments";

function SettingsRouteLayout() {
  const pathname = useLocation({ select: (location) => location.pathname });
  const narrow = useNarrowSettings();

  return (
    <GlobalSettingsFrame narrow={narrow} pathname={pathname}>
      <Outlet />
    </GlobalSettingsFrame>
  );
}

export const Route = createFileRoute("/settings")({
  beforeLoad: async ({ context, location }) => {
    const door = resolveDoor(context.authGateState, {
      pathname: location.pathname,
      environmentCount: await loadDoorEnvironmentCount(),
    });
    if (door.redirect !== null) {
      throw redirect({ to: door.redirect, replace: true });
    }
  },
  component: SettingsRouteLayout,
});
