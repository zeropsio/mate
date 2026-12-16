/**
 * A Mate's sign-in as the harnesses' Mates answer it (`AgentSignInView`): a login's page ready in
 * `?pageMs=`, a pasted code taken. Fixtures only: nothing here ships.
 */
import { AGENT_SIGN_IN_CARDS } from "@t3tools/client-runtime/zerops/agentSignIn";
import type { ZeropsAgentId, ZeropsAgentLoginState } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { useCallback, useEffect, useRef, useState } from "react";

const params = new URLSearchParams(location.search);

/** How long a login takes to print its page's address: `?pageMs=`, else as a Mate takes, ~3 s. */
const PAGE_MS = Number(params.get("pageMs") ?? 3000);

const CLAUDE_URL = "https://claude.example/oauth/authorize?code=true";
const OPENAI_URL = "https://openai.example/codex/device";
const DEVICE_CODE = "K7QF-2M9D";
const GOOGLE_URL = "https://google.example/o/oauth2/auth?response_type=code";
const GROK_BUILD_URL = "https://cursor.example/api/auth/login?redirect_uri=%2FloginDeepControl";

/** What each agent's login has printed once its page is ready. */
const PRINTED: Record<ZeropsAgentId, Partial<ZeropsAgentLoginState>> = {
  "claude-code": { url: CLAUDE_URL },
  codex: { url: OPENAI_URL, code: DEVICE_CODE },
  antigravity: { url: GOOGLE_URL },
  grok: { url: GROK_BUILD_URL },
};

export type Logins = Partial<Record<ZeropsAgentId, ZeropsAgentLoginState>>;

export const login = (
  agentId: ZeropsAgentId,
  phase: ZeropsAgentLoginState["phase"],
  extra: Partial<ZeropsAgentLoginState> = {},
): ZeropsAgentLoginState => ({
  phase,
  ...(phase === "starting"
    ? {}
    : { terminal: { threadId: `agent-login:${agentId}`, terminalId: "sign-in" } }),
  startedAt: DateTime.makeUnsafe(Date.now() - 20_000),
  ...(phase === "starting" || phase === "menu" ? {} : PRINTED[agentId]),
  ...extra,
});

export const TERMINAL: Record<ZeropsAgentId, string> = {
  "claude-code": `$ claude /login\nBrowser didn't open? Use the url below to sign in\n${CLAUDE_URL}&state=…\nPaste code here if prompted >`,
  codex: `$ codex login --device-auth\nOpen this link in your browser and sign in to your account\n${OPENAI_URL}\nThen enter this one-time code: ${DEVICE_CODE}\nWaiting for you to finish…`,
  antigravity: `$ agy acp --login\nOpen this link in a browser to log in with Google:\n  ${GOOGLE_URL}\nThen paste the authorization code, or the full URL of the page you land on, and press Enter:`,
  grok: `$ grok login --device-auth\nOpen this URL in a browser to sign in:\n\n  ${GROK_BUILD_URL}\n\nWaiting for the sign-in to finish...`,
};

/** An attempt's own start, carried to its next phase. */
const startedOf = (attempt: ZeropsAgentLoginState | undefined) =>
  attempt === undefined ? {} : { startedAt: attempt.startedAt };

/** The sign-in as a Mate answers it: a login's page ready in `PAGE_MS`, a pasted code in 1.2 s. */
export function useFixtureSignIn(initial: Logins, onSignedIn: () => void, fail: boolean) {
  const [logins, setLogins] = useState<Logins>(initial);
  // Mounted, rather than timers cleared on unmount: development mounts twice, and a dialog starts
  // its login once, on the first mount, whose timers a clearing unmount would drop for good.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const later = (ms: number, run: () => void) => {
    window.setTimeout(() => {
      if (mounted.current) run();
    }, ms);
  };
  const onStart = useCallback(
    (agentId: ZeropsAgentId) => {
      const startedAt = DateTime.makeUnsafe(Date.now());
      setLogins((current) => ({
        ...current,
        [agentId]: login(agentId, "starting", { startedAt }),
      }));
      later(PAGE_MS, () =>
        setLogins((current) => ({
          ...current,
          [agentId]: login(agentId, "awaiting-browser", { startedAt }),
        })),
      );
      // A code to confirm or an approval finishes by itself, on the provider's page.
      if (AGENT_SIGN_IN_CARDS[agentId].flow !== "paste") {
        later(fail ? 2600 : 6000, () =>
          setLogins((current) => ({
            ...current,
            [agentId]: fail
              ? login(agentId, "failed", { startedAt, message: "the one-time code expired" })
              : login(agentId, "succeeded", { startedAt }),
          })),
        );
        if (!fail) later(6600, onSignedIn);
      }
    },
    [fail, onSignedIn],
  );
  const onSubmitCode = useCallback(
    async (agentId: ZeropsAgentId) => {
      setLogins((current) => ({
        ...current,
        [agentId]: login(agentId, "verifying-code", startedOf(current[agentId])),
      }));
      later(1200, () => {
        setLogins((current) => ({
          ...current,
          [agentId]: login(agentId, "succeeded", startedOf(current[agentId])),
        }));
        later(500, onSignedIn);
      });
      return true;
    },
    [onSignedIn],
  );
  const onCancel = useCallback((agentId: ZeropsAgentId) => {
    setLogins((current) => ({ ...current, [agentId]: undefined }));
  }, []);
  return { logins, onStart, onSubmitCode, onCancel };
}
