import {
  mateSetupRetryCommand,
  mateActionCommand,
  mateAuthCheckCommand,
} from "@t3tools/client-runtime/data";
/**
 * The reviewed set of Zerops commands a client may issue.
 *
 * - `standUpHandOver` — server scope: `AuthOrchestrationOperateScope`; zcp's failed stand-up
 *   verdict handed to an agent turn (`zerops.standUp.retry`), offered in the Mate's main
 *   conversation to the person who runs it.
 * - `agentLoginStart` — server scope: `AuthTerminalOperateScope`.
 * - `agentLoginCancel` — server scope: `AuthTerminalOperateScope`.
 * - `agentLoginSubmitCode` — server scope: `AuthTerminalOperateScope`; types
 *   Claude's authorization code into its login terminal.
 * - `agentSignOut` — server scope: `AuthTerminalOperateScope`; offered only
 *   where the descriptor's `capabilities.agentSignOut` is true. Stops the
 *   agent's live provider sessions, runs the CLI's own logout and clears the
 *   platform flag — any client may end any agent's project sign-in.
 * - `loginAdd` / `loginRemove` — server scope: `AuthTerminalOperateScope`;
 *   offered only where the descriptor's `capabilities.mateLogins` is true.
 *   Adds a login beyond the agents' defaults (crew mode's *Runs on*) — an
 *   account signed in afterwards through `agentLoginStart` with its id, or a
 *   Claude API key, which crosses the wire only here — or signs one out and
 *   forgets it.
 * - `computerAct` — server scope: `AuthOrchestrationOperateScope`; what the person presses in the
 *   Your computers tab: a click or text for the open app, stopping a run, letting the Mate see and
 *   use apps, or ending the connection.
 * - `computerPicture` — server scope: `AuthOrchestrationReadScope`; one picture made on the
 *   computer, read when the person opens it.
 * - `gitProbeRemote` — server scope: `AuthOrchestrationReadScope`; a read, and
 *   the only party that can answer whether a checkout's remote actually
 *   answers (guide 4.5). The Git tab asks it on open and after each action,
 *   never on a timer.
 *
 * The resulting login state rides the read-only agent-auth feed; callers
 * await these commands only for the RPC result itself.
 */
import {
  makePersonComputerActCommand,
  makePersonComputerPictureCommand,
} from "@t3tools/client-runtime/data";
import type { EnvironmentRegistry } from "@t3tools/client-runtime/connection";
import { mateCommand } from "@t3tools/client-runtime/state/runtime";
import { Atom } from "effect/reactivity";

export function createZeropsCommandAtoms<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  const standUpRetry = mateCommand(mateSetupRetryCommand(runtime));
  // The same retry handing zcp's failed verdict to an agent: its outcome is the Mate's answer,
  // not the setup document's stand-up step, which stays failed.
  const standUpHandOver = mateCommand(mateActionCommand(runtime, "standUpRetry"));
  const agentAuthCheck = mateAuthCheckCommand(runtime);
  const agentLoginStart = mateCommand(mateActionCommand(runtime, "agentLoginStart"));

  const agentLoginCancel = mateCommand(mateActionCommand(runtime, "agentLoginCancel"));

  const agentLoginSubmitCode = mateCommand(mateActionCommand(runtime, "agentLoginSubmitCode"));

  const agentSignOut = mateActionCommand(runtime, "agentSignOut");

  const loginAdd = mateActionCommand(runtime, "loginAdd");

  const loginRemove = mateActionCommand(runtime, "loginRemove");

  const computerAct = makePersonComputerActCommand(runtime);
  const computerPicture = makePersonComputerPictureCommand(runtime);

  return {
    standUpRetry,
    standUpHandOver,
    agentAuthCheck,
    agentLoginStart,
    agentLoginCancel,
    agentLoginSubmitCode,
    agentSignOut,
    loginAdd,
    loginRemove,
    computerAct,
    computerPicture,
  };
}
