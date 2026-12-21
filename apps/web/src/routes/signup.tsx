import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * `/signup`, Mate's sign-up address (`zerops/signUpAddress.ts`): signed out, the landing opens
 * Zerops' sign-up here; signed in, there is nothing to sign up for, so it goes home.
 */
export const Route = createFileRoute("/signup")({
  beforeLoad: () => {
    throw redirect({ to: "/", replace: true });
  },
});
