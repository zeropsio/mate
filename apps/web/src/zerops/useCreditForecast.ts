/**
 * Whether a create dialog's organization is one Zerops has not verified, and so meets its project
 * limit until a credit top-up, read through the account's data layer.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  creditReadGenerationAtom,
  creditForecastAtom,
  type CreditForecast,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useState } from "react";

import { useDetailDemand } from "./accountData";

const NO_LIMIT = Atom.make<CreditForecast | null>(null);
const NO_READ = Atom.make(0);

/** The limit as a dialog holds it: what it says, and whether its read has answered. */
interface CreditForecastRead {
  /** The organization Zerops has not verified, with the projects it holds (`creditForecast`). */
  readonly forecast: CreditForecast | null;
  /** The record read made since the dialog opened has come back: the dialog says all it will. */
  readonly settled: boolean;
}

/**
 * Whether the organization is forecast, and how many projects it holds (`creditForecast`): its
 * record is read while the dialog asking it is open, and nothing is said until that read answers —
 * never from one before the dialog opened, which a top-up since may have overtaken.
 */
export function useCreditForecast(organizationId: string | null): CreditForecast | null {
  return useCreditForecastRead(organizationId).forecast;
}

/** The limit and whether it has settled, for a dialog that opens once it has (`settled`). */
export function useCreditForecastRead(organizationId: string | null): CreditForecastRead {
  useDetailDemand("organizationCredit", undefined, organizationId);
  const creditRead = useAtomValue(
    organizationId === null ? NO_READ : creditReadGenerationAtom(organizationId),
  );
  const [opened, setOpened] = useState({ organizationId, creditRead });
  if (opened.organizationId !== organizationId) setOpened({ organizationId, creditRead });
  const forecast = useAtomValue(
    organizationId === null ? NO_LIMIT : creditForecastAtom(organizationId, opened.creditRead),
  );
  return {
    forecast,
    settled: organizationId === null || forecast !== null || creditRead > opened.creditRead,
  };
}
