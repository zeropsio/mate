import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_chat/group/")({
  beforeLoad: () => {
    throw redirect({ to: "/zerops", replace: true });
  },
});
