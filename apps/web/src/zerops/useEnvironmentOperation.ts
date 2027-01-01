/**
 * An application's environment operations at HQ: the starts that add a stage or a production
 * (`start-environment`) or set up an attached environment's deploy key (`start-deploy-key`), each
 * one operation of the data layer under an id fixed at the press, and the operation HQ's
 * navigation shows on the application, to every device. Nothing of the setup runs in this tab.
 */
import { useAtomValue } from "@effect/atom-react";
import { hqOperationOf, type PlaceOperationsOf } from "@t3tools/client-runtime/data";
import { zeropsErrorMessage } from "@t3tools/client-runtime/zerops/errors";
import {
  HqError,
  type HqEnvironmentStart,
  type HqOperation,
} from "@t3tools/client-runtime/zerops/hq";
import { Atom } from "effect/reactivity";
import { useCallback, useEffect, useMemo, useState } from "react";

import { randomUUID } from "~/lib/utils";
import { hqNavigationAtom } from "~/state/zerops";

import { useAccountOperationsOptional, type AccountOperations } from "./accountOperations";
import { keyRenewalOf, keyRenewOffer, type KeyRenewal } from "./renewDeployKey.logic";
import { useKeepDeployKeyOffer } from "./useChangeOffers";
import { useOperationPresses } from "./useOperationPresses";
import { writeTrouble } from "./zeropsWrite";
import { useZeropsSession } from "./ZeropsSessionProvider";

/**
 * The operation HQ's navigation shows on the application itself: its deletion, its rename or a
 * deploy key's set-up; absent where it shows none. A place's creation or removal is that place's
 * own (`applicationPlacesAtom`).
 */
export const applicationOperationAtom = Atom.family((appId: string) =>
  Atom.make(
    (get) => get(hqNavigationAtom).structure?.apps.find((app) => app.id === appId)?.operation,
  ).pipe(Atom.withLabel(`zerops:environment-operation:${appId}`)),
);

const NO_APPLICATION = Atom.make<HqOperation | undefined>(undefined);

export interface EnvironmentStarts {
  /** Starts a stage's or a production's addition; answers the operation's id. */
  readonly startEnvironment: (
    appId: string,
    start: Omit<HqEnvironmentStart, "id">,
  ) => Promise<string>;
  /** Starts setting up the deploy key of the environment `name`; answers the operation's id. */
  readonly startDeployKey: (appId: string, name: string) => Promise<string>;
}

/**
 * The account's environment starts, for whichever application a surface acts on: each press one
 * operation id, which the data layer sends and, after a lost answer, adopts from HQ's navigation.
 * Rejects with what to tell the person.
 */
export function useEnvironmentStarts(): EnvironmentStarts {
  const { activeOrganization } = useZeropsSession();
  const operations = useAccountOperationsOptional();
  const orgId = activeOrganization?.id;
  const submit = useCallback(
    async (intent: (orgId: string) => Parameters<AccountOperations["submit"]>[0], id: string) => {
      if (orgId === undefined || operations === null)
        throw new Error("Open an organization to set this up.");
      const { progress, evidence, operationId } = await operations.submit(intent(orgId), id);
      const trouble = writeTrouble(progress, evidence);
      // HQ's refusal on findings or on moved files stays HQ's refusal, so the press shows them.
      if (
        trouble !== null &&
        progress.stage === "refused" &&
        ((progress.problems?.length ?? 0) > 0 || progress.recipe !== undefined)
      )
        throw new HqError({
          kind: "refused",
          code: progress.code ?? "conflict",
          message: trouble,
          problems: progress.problems,
          recipe: progress.recipe,
        });
      if (trouble !== null) throw new Error(trouble);
      return operationId ?? id;
    },
    [operations, orgId],
  );
  return useMemo(
    () => ({
      startEnvironment: async (appId, start) => {
        const id = randomUUID();
        return submit(
          (orgId) => ({
            kind: "start-environment",
            orgId,
            appId,
            start: { ...start, id },
          }),
          id,
        );
      },
      startDeployKey: async (appId, name) => {
        const id = randomUUID();
        await submit((orgId) => ({ kind: "start-deploy-key", orgId, appId, name, id }), id);
        return id;
      },
    }),
    [submit],
  );
}

/** One application's starts and the operation HQ shows on it. */
export function useEnvironmentOperation(appId: string | undefined): {
  readonly startEnvironment: (start: Omit<HqEnvironmentStart, "id">) => Promise<string>;
  readonly startDeployKey: (name: string) => Promise<string>;
  readonly operation: HqOperation | undefined;
} {
  const starts = useEnvironmentStarts();
  const operation = useAtomValue(
    appId === undefined ? NO_APPLICATION : applicationOperationAtom(appId),
  );
  return useMemo(
    () => ({
      startEnvironment: (start) => {
        if (appId === undefined) return Promise.reject(new Error("No application to set up."));
        return starts.startEnvironment(appId, start);
      },
      startDeployKey: (name) => {
        if (appId === undefined) return Promise.reject(new Error("No application to set up."));
        return starts.startDeployKey(appId, name);
      },
      operation,
    }),
    [appId, operation, starts],
  );
}

/**
 * Every application's operations as HQ's navigation carries them, by application id: each place's
 * own creation (`places`), each place's removal on its environment, and the application's own
 * rename, deletion or deploy key. Read through `placeOperations`, never as one status.
 */
export const applicationPlacesAtom = Atom.make((get) => {
  const apps = new Map<string, PlaceOperationsOf>();
  const structure = get(hqNavigationAtom).structure;
  // Unread, HQ's structure shows no operation yet.
  if (structure == null) return apps;
  for (const app of structure.apps) apps.set(app.id, app);
  return apps;
}).pipe(Atom.withLabel("zerops:application-places"));

/** One application's operations as `applicationPlacesAtom` holds them. */
export const applicationPlaceOperationsAtom = Atom.family((appId: string) =>
  Atom.make((get): PlaceOperationsOf | undefined => get(applicationPlacesAtom).get(appId)).pipe(
    Atom.withLabel(`zerops:application-places:${appId}`),
  ),
);

export interface DeployKeyRenewal {
  readonly run: KeyRenewal;
  /**
   * Renews the key, or continues the renewal waiting for this person's fresh sign-in; absent for a
   * person HQ refuses, while another person's renewal waits for them,
   * and while the environment is not known.
   */
  readonly onRenew: (() => void) | undefined;
  /** Forgets how this surface's last renewal ended. */
  readonly reset: () => void;
}

/**
 * An environment's deploy key renewed from where its trouble is said: one `deploy_key` start, and
 * how it stands from the operation HQ's navigation shows on the application, to every device. One
 * hook for every surface that offers it, so each says the same.
 */
export function useDeployKeyRenewal(
  environment:
    | {
        /** The application whose environment it is. */
        readonly appId: string;
        /** The environment's Zerops project, whose keep offer decides renewal. */
        readonly projectId: string;
        /** Its name, as HQ names it. */
        readonly name: string;
      }
    | undefined,
): DeployKeyRenewal {
  const { activeOrganization } = useZeropsSession();
  const { startDeployKey, operation } = useEnvironmentOperation(environment?.appId);
  const mayKeepKey = useKeepDeployKeyOffer();
  const standing = hqOperationOf(operation, "deploy_key");
  const offer = keyRenewOffer(
    standing,
    environment === undefined ? undefined : mayKeepKey(environment.projectId),
  );
  // The start this surface made: refused, its id once HQ answered it, and whether HQ showed it.
  const [asked, setAsked] = useState<
    | { readonly refused: string }
    | { readonly id?: string; readonly seen?: true; readonly ended?: true }
    | undefined
  >(undefined);
  useEffect(() => {
    if (asked === undefined) return;
    if ("refused" in asked) {
      // The start's answer was lost, or another device started it: HQ runs it now.
      if (standing.kind === "going" && operation !== undefined)
        setAsked({ id: operation.id, seen: true });
      return;
    }
    if (asked.id === undefined || asked.ended) return;
    const shown = operation?.id === asked.id;
    if (shown && asked.seen !== true) setAsked({ ...asked, seen: true });
    // Gone from the application: it ended done. Ended failed, HQ shows it with its failure.
    else if (!shown && asked.seen === true) setAsked({ ...asked, ended: true });
  }, [asked, operation?.id, standing.kind]);

  const orgId = activeOrganization?.id;
  // Its Continue, where the renewal waits for this person: said and held from the account's state
  // of it (`useOperationPresses`), HQ's refusal in its words.
  const continuing = useOperationPresses(
    offer === "continue" &&
      standing.kind === "waiting" &&
      environment !== undefined &&
      orgId !== undefined
      ? { kind: "continue-operation", orgId, id: standing.id, appId: environment.appId }
      : undefined,
    undefined,
    standing.kind === "waiting" ? standing.press : undefined,
  );
  const continued = continuing.busy
    ? "pending"
    : continuing.failure !== null
      ? { refused: continuing.failure }
      : undefined;
  const run = keyRenewalOf(
    standing,
    continued !== undefined
      ? continued
      : asked === undefined
        ? undefined
        : "refused" in asked
          ? asked
          : asked.ended === true
            ? "ended"
            : asked.seen === true
              ? undefined
              : "pending",
  );
  const continueRenewal = continuing.continue?.press;
  const renew =
    environment === undefined || offer !== "start"
      ? undefined
      : () => {
          if (run.kind === "working") return;
          setAsked({});
          startDeployKey(environment.name).then(
            (id) => setAsked({ id }),
            (cause: unknown) => setAsked({ refused: zeropsErrorMessage(cause) }),
          );
        };
  return {
    run,
    onRenew: continueRenewal ?? renew,
    reset: () => setAsked(undefined),
  };
}
