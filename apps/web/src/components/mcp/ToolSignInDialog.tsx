import { useState } from "react";

import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import { Text } from "../ui/text";
import { openSignInPage } from "./McpServers.logic";
import type { McpAction, McpActionResult, McpSignInResult } from "./useMcpServers";

type SignInFlow =
  | { readonly kind: "ready" | "starting" }
  | {
      readonly kind: "browser" | "paste" | "finishing";
      readonly flow: string;
      readonly url: string;
    };

/** The tool's OAuth handoff and callback share one dialog, tied to the agent it signs in. */
export function ToolSignInDialog(props: {
  readonly name: string;
  /** The agent it signs in, named where the Mate says each agent's sign-in; `null`: unnamed. */
  readonly agent: string | null;
  readonly disabled: boolean;
  readonly signIn: (name: string) => Promise<McpSignInResult>;
  readonly act: (action: McpAction) => Promise<McpActionResult>;
  /** Waits on a sign-in landing on the Mate's own page; `null` where the Mate can't tell. */
  readonly awaitSignIn: ((name: string, flow: string) => Promise<McpActionResult>) | null;
  readonly refresh: () => void;
  readonly close: () => void;
}) {
  const { name, refresh, close } = props;
  const [flow, setFlow] = useState<SignInFlow>({ kind: "ready" });
  const [landed, setLanded] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const busy = flow.kind === "starting" || flow.kind === "finishing";
  const paste = flow.kind === "paste" || flow.kind === "finishing";
  const browser = flow.kind === "browser";

  const start = async () => {
    const tab = window.open("", "_blank");
    if (tab !== null) tab.opener = null;
    setFailure(null);
    setFlow({ kind: "starting" });
    const answer = await props.signIn(name);
    if (!answer.ok || answer.signIn.kind === "signed-in") {
      tab?.close();
      if (answer.ok) {
        refresh();
        close();
      } else {
        setFailure(answer.message);
        setFlow({ kind: "ready" });
      }
      return;
    }
    const signIn = answer.signIn;
    const refusal = openSignInPage(tab, signIn.url);
    if (refusal !== null) {
      setFailure(refusal);
      setFlow({ kind: "ready" });
      return;
    }
    setFlow({
      kind: signIn.landing === "mate" ? "browser" : "paste",
      url: signIn.url,
      flow: signIn.flow,
    });
    if (signIn.landing !== "mate" || props.awaitSignIn === null) return;
    // The Mate answers once its page took the landing; the list is in place by then.
    const landed = await props.awaitSignIn(name, signIn.flow);
    if (landed.ok) close();
    else {
      setFailure(landed.message);
      setFlow({ kind: "ready" });
    }
  };

  const finish = async () => {
    if (flow.kind !== "paste" || landed.trim() === "") return;
    setFailure(null);
    setFlow({ ...flow, kind: "finishing" });
    const answer = await props.act({
      kind: "finishSignIn",
      name,
      flow: flow.flow,
      landed: landed.trim(),
    });
    if (answer.ok) close();
    else {
      setFailure(answer.message);
      setFlow(flow);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogPopup size="sm" showCloseButton={!busy}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (busy || props.disabled) return;
            if (flow.kind === "paste") void finish();
            else if (flow.kind === "ready") void start();
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {props.agent === null
                ? `Sign in to ${name}`
                : `Sign in to ${name} for ${props.agent}`}
            </DialogTitle>
            <DialogDescription>
              {paste
                ? "After you sign in, copy the address the browser lands on and paste it here."
                : browser
                  ? "Finish signing in on the page that opened."
                  : "Continue to the tool’s sign-in page."}
            </DialogDescription>
          </DialogHeader>
          {paste || failure !== null ? (
            <DialogPanel>
              {paste ? (
                <Input
                  aria-label="Address after sign-in"
                  autoComplete="off"
                  disabled={busy || props.disabled}
                  onChange={(event) => setLanded(event.target.value)}
                  spellCheck={false}
                  value={landed}
                />
              ) : null}
              {failure === null ? null : (
                <Text role="alert" variant="error">
                  {failure}
                </Text>
              )}
            </DialogPanel>
          ) : null}
          <DialogFooter>
            {flow.kind === "browser" ? (
              <Button onClick={() => openSignInPage(null, flow.url)} variant="secondary">
                Open it again
              </Button>
            ) : (
              <Button
                disabled={busy || props.disabled || (paste && landed.trim() === "")}
                type="submit"
              >
                {busy ? <Spinner size="xs" /> : null}
                {paste ? "Finish" : "Continue"}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
