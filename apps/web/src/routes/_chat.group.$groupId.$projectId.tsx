import { createFileRoute, redirect } from "@tanstack/react-router";

import { placePageLocation } from "../components/settingsNext/settingsNext.logic";

/** A place's old address: its page is the project settings' place page. */
export const Route = createFileRoute("/_chat/group/$groupId/$projectId")({
  beforeLoad: ({ params }) => {
    throw redirect({ ...placePageLocation(params.groupId, params.projectId), replace: true });
  },
});
