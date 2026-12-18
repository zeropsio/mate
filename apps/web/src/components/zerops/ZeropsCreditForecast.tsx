/**
 * The create dialogs' one line on Zerops' project limit, before Create: an organization Zerops has
 * not verified holds at most its `limit` of projects (`creditForecast`), each Mate, Stage and Production
 * one of them, and buying $10 in credits verifies it (`verifiedByTopUp`; Zerops' GUI: "Verify your
 * account by buying $10 in credits to receive an additional $50 in promo credits"; its e-mail
 * verification is a separate thing). Said only where the organization's record and its projects say
 * it is unverified and already holds its limit, so Zerops would refuse this one; below the limit,
 * nothing. Every create form given the line holds its Create while it stands: no press reaches a
 * refusal Zerops is certain of. Credit is offered in HQ only to someone
 * who may edit the organization's finances; anyone else is told to ask an owner.
 */
import type { ReactNode } from "react";

import { useCreditForecast } from "~/zerops/useCreditForecast";
import { hqCreditUrl } from "~/zerops/hqCredit";
import { useCreditOffers } from "~/zerops/usePlatformCapabilities";

import { InlineButton } from "../ui/button";
import { Text } from "~/components/ui/text";

/** What the line says of an unverified organization at its limit (`creditForecast`). */
export function creditForecastWords({ projects, limit }: CreditForecastAnswer): string {
  return `This Zerops organization isn't verified, so Zerops lets it hold only ${String(limit)} projects. It holds ${String(projects)}, so Zerops will refuse this one. Verify it by buying $10 in credits, which also adds $50 in promo credits.`;
}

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

/** The line itself, for a dialog that reads the limit before it opens (`useCreditForecastRead`). */
export function CreditForecastLine({
  forecast,
  organizationId,
}: {
  readonly forecast: CreditForecastAnswer;
  readonly organizationId: string;
}) {
  const { addCredit } = useCreditOffers();
  return (
    <Text render={<p />} variant="description" data-zerops-credit-forecast="">
      {creditForecastWords(forecast)}{" "}
      {addCredit ? (
        <InlineButton
          render={<a href={hqCreditUrl(organizationId)} rel="noreferrer" target="_blank" />}
        >
          Add credit in HQ
        </InlineButton>
      ) : (
        "Ask an owner to add credit."
      )}
    </Text>
  );
}
