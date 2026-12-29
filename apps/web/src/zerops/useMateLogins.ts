/**
 * The coding-agents card's actions on the logins beyond the agents' defaults
 * (crew mode's *Runs on*, PRD §2.3): add one, sign one out, remove one.
 *
 * Adding an account returns its id, and the card then signs it in through the
 * same dialog a default login uses. An API key is signed in the moment the key
 * is stored, by whoever stored it: the Mate's server records that person.
 *
 * Offered only where the environment advertises `capabilities.mateLogins`;
 * the caller checks.
 */
import { useAtomValue } from "@effect/atom-react";
import { mateActionsForEnvironmentAtom } from "@t3tools/client-runtime/data";
import { oneOrMany } from "@t3tools/shared/listWords";
import {
  EnvironmentAuthorizationError,
  ZeropsAgentLoginError,
  type EnvironmentId,
  type ZeropsAgentAuthSnapshot,
  type ZeropsLoginAddInput,
} from "@t3tools/contracts";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { CrewRunsOn } from "@t3tools/client-runtime/zerops/crew/phrases";
import {
  mateLoginRows,
  type MateLoginRow,
  type MateRunsOn,
  runsOnLogin,
} from "@t3tools/client-runtime/zerops/logins";
import * as Schema from "effect/Schema";
import { useCallback, useState } from "react";

import { askConfirm, type ConfirmAsk } from "../confirmDialog";
import { zeropsCommands } from "../state/zeropsCommands";
import { useAtomCommand } from "../state/use-atom-command";
import { useCrewsOfMate } from "./crew/useCrew";
import { lastLoginAct, type LoginActStatus } from "./loginAct.logic";

const isZeropsAgentLoginError = Schema.is(ZeropsAgentLoginError);
const isEnvironmentAuthorizationError = Schema.is(EnvironmentAuthorizationError);

function failureMessage(cause: unknown): string {
  if (isZeropsAgentLoginError(cause)) return cause.message;
  if (isEnvironmentAuthorizationError(cause)) return cause.message;
  return "Something went wrong.";
}

interface UseMateLogins {
  /** The logins the feed lists, each with who runs on it, the Mate and its crewmates (`mateLoginRows`). */
  readonly rowsOf: (snapshot: ZeropsAgentAuthSnapshot | null) => ReadonlyArray<MateLoginRow>;
  /** Who of every crew of the Mate runs on an agent's instance no login lists (OpenCode's). */
  readonly runsOn: (instanceId: string) => CrewRunsOn;
  /** Resolves the new login's id, or `undefined` when the server refused it (`addError` says why). */
  readonly add: (input: ZeropsLoginAddInput) => Promise<string | undefined>;
  readonly addError: string | undefined;
  readonly signOut: (login: MateLoginRow) => void;
  readonly remove: (login: MateLoginRow) => void;
  /** The last sign-out or removal of the login: pending, or how it failed. */
  readonly statusFor: (login: Pick<MateLoginRow, "agent" | "id">) => LoginActStatus;
}

/** `mate`: the Mate itself and the instance its own conversation runs on, once read. */
export function useMateLogins(
  environmentId: EnvironmentId | null,
  mate: MateRunsOn | null,
): UseMateLogins {
  const crews = useCrewsOfMate(environmentId).flatMap(({ crew }) =>
    crew.snapshot === null ? [] : [crew.snapshot],
  );
  const actions = useAtomValue(mateActionsForEnvironmentAtom(environmentId ?? ""));
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const [errors, setErrors] = useState<ReadonlyMap<string, Pick<LoginActStatus, "act" | "error">>>(
    new Map(),
  );
  const [addError, setAddError] = useState<string | undefined>(undefined);
  const runAdd = useAtomCommand(zeropsCommands.loginAdd, "zerops login add");
  const runRemove = useAtomCommand(zeropsCommands.loginRemove, "zerops login remove");
  const runSignOut = useAtomCommand(zeropsCommands.agentSignOut, "zerops login sign out");

  const add = useCallback(
    async (input: ZeropsLoginAddInput) => {
      if (environmentId === null) return undefined;
      setAddError(undefined);
      const result = await runAdd({ environmentId, input });
      if (result._tag === "Success") return result.value.id;
      if (!isAtomCommandInterrupted(result)) {
        setAddError(failureMessage(squashAtomCommandFailure(result)));
      }
      return undefined;
    },
    [environmentId, runAdd],
  );

  /** Confirms, then runs `action` for the login, keeping its pending state and failure. */
  const confirmThen = useCallback(
    (
      login: MateLoginRow,
      act: NonNullable<LoginActStatus["act"]>,
      question: ConfirmAsk,
      action: () => Promise<Awaited<ReturnType<typeof runRemove>>>,
    ) => {
      void askConfirm(question).then((ok) => {
        if (!ok) return;
        setErrors((current) => {
          if (!current.has(login.id)) return current;
          const next = new Map(current);
          next.delete(login.id);
          return next;
        });
        setPending((current) => new Set(current).add(login.id));
        void action().then((result) => {
          setPending((current) => {
            const next = new Set(current);
            next.delete(login.id);
            return next;
          });
          if (result._tag === "Success" || isAtomCommandInterrupted(result)) return;
          const error = failureMessage(squashAtomCommandFailure(result));
          setErrors((current) => new Map(current).set(login.id, { act, error }));
        });
      });
    },
    [],
  );

  const signOut = useCallback(
    (login: MateLoginRow) => {
      if (environmentId === null) return;
      confirmThen(
        login,
        "sign-out",
        {
          title: `Sign ${login.title} out of this project?`,
          description: "Work running on it stops now; its sessions stay.",
          confirm: "Sign out",
          tone: "destructive",
        },
        () => runSignOut({ environmentId, input: { agentId: login.agent, loginId: login.id } }),
      );
    },
    [environmentId, confirmThen, runSignOut],
  );

  const remove = useCallback(
    (login: MateLoginRow) => {
      if (environmentId === null) return;
      const crewmates =
        login.names.length === 0
          ? ""
          : ` ${login.names.join(", ")} run${oneOrMany(login.names.length, "s", "")} on it and will need another login.`;
      confirmThen(
        login,
        "remove",
        {
          title: `Remove ${login.title} from this project?`,
          description: `It is signed out and its ${login.kind === "apiKey" ? "key" : "sign-in"} is deleted.${crewmates}`,
          confirm: "Remove",
          tone: "destructive",
        },
        () => runRemove({ environmentId, input: { id: login.id } }),
      );
    },
    [environmentId, confirmThen, runRemove],
  );

  return {
    rowsOf: (snapshot) => mateLoginRows(snapshot, crews, mate),
    runsOn: (instanceId) => runsOnLogin(crews, instanceId, mate),
    add,
    addError,
    signOut,
    remove,
    statusFor: ({ agent, id }) => {
      const retained = lastLoginAct(actions, agent, id);
      const last = retained ?? errors.get(id);
      return {
        act: last?.act,
        pending: pending.has(id) || retained?.pending === true,
        error: last?.error,
      };
    },
  };
}
