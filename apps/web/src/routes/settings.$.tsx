import { createFileRoute, redirect } from "@tanstack/react-router";

// An address under Settings that names no page, such as a removed one ("/settings/connections"),
// opens General instead of falling through to a conversation address.
export const Route = createFileRoute("/settings/$")({
  beforeLoad: () => {
    throw redirect({ to: "/settings/general", replace: true });
  },
});
