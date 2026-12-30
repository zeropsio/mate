import { Button } from "../../ui/button";
import { Failure } from "../../ui/failure";
import { MateMark } from "../../MateMark";
import { Spinner } from "../../ui/spinner";
import { openTiming } from "@t3tools/client-runtime/zerops/openTiming";
import { useEffect, useSyncExternalStore } from "react";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import { zeropsHqLoginUrl, type ZeropsHqPrompt, type ZeropsHqPrompts } from "~/zerops/zeropsHq";
import { ZeropsProjectsPage } from "../ZeropsProjectsPage";
import { ZeropsDeviceLoginWait } from "./ZeropsDeviceLoginWait";
import {
  ZeropsFrameWait,
  ZeropsHqSignInFrame,
  ZeropsLandingShell,
  ZeropsSignInActions,
} from "./ZeropsLandingShell";
import { Text } from "~/components/ui/text";

/**
 * How tall HQ's login and sign-up stand in the landing's card, their heading included: the frame's
 * height until HQ's page says its own, so the card seldom moves when it does.
 */
const HQ_FIRST_HEIGHT = { login: 726, register: 936 } as const;

const TITLE = "Sign in to Mate";
const DESCRIPTION = "Mates are coding agents that build and ship your apps on Zerops.";

/** Registration and second factors belong to the Zerops account application. */
export function ZeropsHostedLanding() {
  const { status, signOut, signInMessage, verifyAgain, retrying, zeropsHq } = useZeropsSession();
  // A server render reads the prompt as the browser would: nothing differs before hydration.
  const prompt = useSyncExternalStore(zeropsHq.subscribe, zeropsHq.state, zeropsHq.state);
  const asksPerson = status === "signed-out";
  useEffect(() => {
    if (asksPerson) openTiming.mark({ kind: "sign-in" });
  }, [asksPerson]);
  if (status === "signed-in") return <ZeropsProjectsPage />;
  if (status === "loading")
    return <ZeropsFrameWait label="Checking your Zerops account…" signedIn={false} />;
  if (status === "host-silent")
    return <ZeropsHqSilent asking={retrying === true} onAsk={verifyAgain} />;
  if (status === "unavailable")
    return (
      <ZeropsLandingShell
        title="Could not verify your account"
        description="Account verification failed. Try again to check your access."
      >
        <div className="flex flex-wrap justify-center gap-3">
          <Button onClick={verifyAgain}>Verify again</Button>
          <Button
            variant="secondary"
            onClick={() => {
              void signOut();
            }}
          >
            Sign out
          </Button>
        </div>
        {/* A background retry speaks here, in room the line always holds: nothing moves. */}
        <Text className="min-h-4 text-center" render={<p />} variant="note" aria-live="polite">
          {retrying === true ? "Trying again…" : null}
        </Text>
      </ZeropsLandingShell>
    );
  // HQ's sign-in, out by itself where HQ's bridge serves Mate, or from a click in a device login.
  if (prompt.kind === "sign-in") {
    if (
      prompt.embedded &&
      (prompt.phase === "starting" || prompt.phase === "framed" || prompt.phase === "shown")
    )
      return (
        <ZeropsHqSignInFrame
          message={signInMessage}
          src={prompt.frame}
          shown={prompt.phase === "shown"}
          height={prompt.frameHeight ?? HQ_FIRST_HEIGHT[prompt.intent ?? "login"]}
        />
      );
    return (
      <ZeropsLandingShell title={TITLE} description={signInMessage ?? DESCRIPTION}>
        <ZeropsHqSignInState prompts={zeropsHq} prompt={prompt} />
      </ZeropsLandingShell>
    );
  }
  // Runs on the click: where HQ's bridge refuses this origin, its device login opens a window.
  const start = (intent?: "register") => zeropsHq.signIn(intent);
  return (
    <ZeropsLandingShell title={TITLE} description={signInMessage ?? DESCRIPTION}>
      <ZeropsSignInActions onContinue={() => start()} onCreateAccount={() => start("register")} />
    </ZeropsLandingShell>
  );
}

/**
 * Zerops HQ didn't say who is signed in. Mate asks again by itself, and what HQ answers opens: the
 * person's account, or the sign-in. Never a way to sign in here: the person may be signed in.
 */
export function ZeropsHqSilent({
  asking,
  onAsk,
}: {
  readonly asking: boolean;
  readonly onAsk: (() => void) | undefined;
}) {
  return (
    <div className="flex h-dvh bg-background" data-zerops-hq-silent="true">
      <Failure
        action={
          <Button className="min-w-24" disabled={asking} onClick={onAsk}>
            {asking ? "Trying…" : "Try now"}
          </Button>
        }
        cause="Can't reach the Zerops sign-in"
        mark={<MateMark className="size-12" />}
        size="page"
      >
        Mate keeps trying and opens by itself once it answers.
      </Failure>
    </div>
  );
}

/** HQ's sign-in where it isn't HQ's page in the card: a device login's wait, or why it didn't start. */
function ZeropsHqSignInState({
  prompts,
  prompt,
}: {
  readonly prompts: ZeropsHqPrompts;
  readonly prompt: Exclude<ZeropsHqPrompt, { kind: "closed" }>;
}) {
  switch (prompt.phase) {
    case "waiting":
      return prompt.progress === null ? (
        <Spinner size="lg" className="mx-auto" />
      ) : (
        <ZeropsDeviceLoginWait
          progress={prompt.progress}
          onReopen={prompts.reopen}
          onCancel={prompts.close}
        />
      );
    case "unreachable":
      return (
        <div className="space-y-4 text-center">
          <p className="text-body font-medium" role="alert">
            Can't reach the Zerops sign-in.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button onClick={prompts.retry}>Try again</Button>
            <Button
              variant="secondary"
              render={<a href={zeropsHqLoginUrl(window.location.href)} />}
            >
              Open the Zerops sign-in
            </Button>
          </div>
        </div>
      );
    case "failed":
      return (
        <div className="space-y-4 text-center">
          <p className="text-body" role="alert">
            {prompt.failure}
          </p>
          <Button onClick={prompts.retry}>Try again</Button>
        </div>
      );
    default:
      return <Spinner size="lg" className="mx-auto" />;
  }
}
