/**
 * The create dialogs' one notice on Zerops' project limit, before Create: an organization Zerops has
 * not verified holds at most its `limit` of projects (`creditForecast`), each Mate, Stage and Production
 * one of them, and a first top-up of $10 verifies it (`verifiedByTopUp`): Zerops calls the two the
 * free tier and the paid tier, and its offer reads "Top up $10 to unlock the paid tier and get $50
 * of promo credit" (its e-mail verification is a separate thing). Said only where the organization's record and its projects say
 * it is unverified and already holds its limit, so Zerops would refuse this one; below the limit,
 * nothing. Every create form given the line holds its Create while it stands: no press reaches a
 * refusal Zerops is certain of. Credit is offered in HQ only to someone
 * who may edit the organization's finances; anyone else is told to ask an owner.
 */
import type { ReactNode } from "react";

import { useCreditForecast } from "~/zerops/useCreditForecast";
import { useProjectLimit } from "~/zerops/useProjectLimit";
import { hqCreditUrl } from "~/zerops/hqCredit";
import { useCreditOffers } from "~/zerops/usePlatformCapabilities";

import { ArrowUpRightIcon, TriangleAlertIcon } from "lucide-react";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "../ui/alert";
import { Button } from "../ui/button";

/**
 * What the notice says of an unverified organization at its limit (`creditForecast`): its title the
 * fact that stops the press, its line the way out, in the fewest words a first-time reader needs,
 * in the free tier's words the menu's first run uses (`FreeTierCard`).
 */
function creditForecastWords({ projects, limit }: CreditForecastAnswer): {
  readonly title: string;
  readonly line: string;
} {
  return {
    title: "Project limit reached",
    line: `This organization holds ${String(projects)} of the free tier's ${String(limit)}: each Mate, Stage and Production takes one. Top up $10 to unlock the paid tier and get $50 of promo credit.`,
  };
}

/** The way out's name, wherever it is pressed. */
export const TOP_UP = "Top up in HQ";

/** What the forecast answers of an unverified organization at its limit: its projects and the limit. */
type CreditForecastAnswer = { readonly projects: number; readonly limit: number };

/**
 * Zerops' project limit for a create form: `children` are given the line where the organization
 * is at it, and the form holds its Create while the line stands; below it, `undefined`.
 */
export function ProjectLimit({
  organizationId,
  children,
}: {
  readonly organizationId: string | null;
  readonly children: (line: ReactNode | undefined) => ReactNode;
}) {
  const forecast = useCreditForecast(organizationId);
  return children(
    forecast === null || organizationId === null ? undefined : (
      <CreditForecastLine forecast={forecast} organizationId={organizationId} />
    ),
  );
}

/** The limit for a window whose own press becomes the way out: the notice without one, and where it is. */
export interface ProjectLimitHeld {
  readonly notice: ReactNode;
  /** Where the reader tops up; none where only an owner may. */
  readonly topUp: string | undefined;
}

/** {@link ProjectLimitHeld} where the organization is at the limit; `undefined` below it. */
export function ProjectLimitPress({
  organizationId,
  children,
}: {
  readonly organizationId: string | null;
  readonly children: (limit: ProjectLimitHeld | undefined) => ReactNode;
}) {
  const limit = useProjectLimit(organizationId);
  return children(
    limit === undefined
      ? undefined
      : {
          notice: (
            <CreditForecastLine
              forecast={limit.forecast}
              organizationId={limit.organizationId}
              press="none"
            />
          ),
          topUp: limit.topUp,
        },
  );
}

/** The line itself, for a dialog that reads the limit before it opens (`useCreditForecastRead`). */
export function CreditForecastLine({
  forecast,
  organizationId,
  press = "here",
}: {
  readonly forecast: CreditForecastAnswer;
  readonly organizationId: string;
  /** `none` where the surface's own press is the way out (`ProjectLimitPress`). */
  readonly press?: "here" | "none";
}) {
  const { addCredit } = useCreditOffers();
  const words = creditForecastWords(forecast);
  return (
    <Alert
      controlAlignment="first-line"
      data-zerops-credit-forecast=""
      icon={<TriangleAlertIcon aria-hidden="true" />}
      layout="wrap"
      surface="tint"
      variant="warning"
    >
      <AlertTitle>{words.title}</AlertTitle>
      <AlertDescription>
        {addCredit ? words.line : `${words.line} Ask an owner to top up.`}
      </AlertDescription>
      {addCredit && press === "here" ? (
        <AlertAction>
          <Button
            render={<a href={hqCreditUrl(organizationId)} rel="noreferrer" target="_blank" />}
            size="xs"
            variant="outline"
          >
            {TOP_UP}
            <ArrowUpRightIcon aria-hidden="true" />
          </Button>
        </AlertAction>
      ) : null}
    </Alert>
  );
}
