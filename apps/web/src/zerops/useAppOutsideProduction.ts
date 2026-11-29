/**
 * Whether a project's production is deployed outside Mate, as somebody said in
 * HQ: who may say so (whoever HQ's structure verb lets: an Owner or Admin), and the one write that
 * says it, changes its address or takes it back (`set-outside-production`). What the page draws of
 * it comes from the project's flow (`GroupFlowProduction`'s `outside`); the press is read off its
 * operation record (`outsideProductionPress`), and the application's environment list tells when
 * HQ's navigation says what HQ took.
 */
import {
  appOutsideProduction,
  outsideProductionPress,
  sameOutsideProduction,
  type OutsidePress,
  type OutsideProduction,
  type OutsideProductionPress,
} from "@t3tools/client-runtime/data";
import { hqOffer } from "@t3tools/shared/hqOffers";
import { Atom } from "effect/reactivity";
import { useEffect, useState } from "react";

import { useAccountOrgId, useProjection } from "./accountData";
import { useAccountOperationsOptional } from "./accountOperations";
import { useHqStructure } from "./useHqOffers";

export interface AppOutsideProduction {
  /** Whether the person says or changes it; `undefined` while their role is not read. */
  readonly editable: boolean | undefined;
  readonly press: OutsidePress;
  /**
   * Says production is deployed outside Mate, at `outside.address`, or — `null` — takes it back; `onSaved`
   * once HQ took it. Absent outside an account.
   */
  readonly save: ((outside: OutsideProduction | null, onSaved: () => void) => void) | undefined;
  /** Forgets a refusal: the form was closed, and opens clean. */
  readonly reset: () => void;
}

const IDLE: OutsidePress = { kind: "idle" };

/** How long a statement HQ took waits for HQ's navigation to say it before its form closes anyway. */
const SHOWN_WITHIN_MS = 8_000;

type Held = OutsideProduction | null;

const UNREAD = Atom.make<Held | undefined>(undefined);
// Outside an account nothing is pressed, and nothing can be (`save` is absent).
const NO_PRESS = Atom.make<OutsideProductionPress>({ last: null, next: "", press: IDLE });

export function useAppOutsideProduction(appId: string): AppOutsideProduction {
  const app = useHqStructure()?.apps.find((candidate) => candidate.id === appId);
  const offer = hqOffer(app?.can, "structure");
  const operations = useAccountOperationsOptional();
  const orgId = useAccountOrgId();
  const key = orgId === null ? null : { orgId, appId };
  const recorded = useProjection(outsideProductionPress, key, NO_PRESS);
  // The refusal the person closed the form on, by its request: the form opens clean.
  const [dismissed, setDismissed] = useState<string | null>(null);
  // What HQ took, until its navigation says it: the page is drawn from the navigation alone, so
  // the form stays as it is until the page under it has changed.
  const [taken, setTaken] = useState<{
    readonly over: Held;
    readonly now: Held;
    readonly onSaved: () => void;
  } | null>(null);
  // The outside production as the application's environment list holds it.
  const held = useProjection(appOutsideProduction, key, UNREAD);
  const shown =
    taken !== null &&
    held !== undefined &&
    (sameOutsideProduction(held, taken.now) || !sameOutsideProduction(held, taken.over));
  useEffect(() => {
    if (taken === null) return;
    const finish = () => {
      setTaken(null);
      taken.onSaved();
    };
    if (shown) {
      finish();
      return;
    }
    const timer = setTimeout(finish, SHOWN_WITHIN_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [shown, taken]);
  const save = (outside: Held, onSaved: () => void) => {
    if (operations === null || orgId === null || held === undefined) return;
    operations
      .run(
        { kind: "set-outside-production", orgId, appId, outside },
        {
          orgId,
          requestId: recorded.next,
          unobserved: "HQ isn't answering. Check Production here when it returns.",
        },
      )
      .then(
        (result) => {
          setTaken({ over: held, now: result.outside, onSaved });
        },
        // The press's record carries the refusal.
        () => undefined,
      );
  };
  const press: OutsidePress =
    taken !== null
      ? { kind: "saving", lifting: taken.now === null }
      : recorded.press.kind === "refused" && recorded.last === dismissed
        ? IDLE
        : recorded.press;
  return {
    editable: offer.kind === "unknown" ? undefined : offer.kind === "allowed",
    press,
    save: operations === null || orgId === null ? undefined : save,
    reset: () => {
      if (recorded.press.kind === "refused") setDismissed(recorded.last);
    },
  };
}
