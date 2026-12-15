/**
 * The create dialogs' one line on Zerops' project limit, before Create: an organization Zerops has
 * not verified holds at most its `limit` of projects (`creditForecast`), each Mate, Stage and Production
 * one of them, and buying $10 in credits verifies it (`verifiedByTopUp`; Zerops' GUI: "Verify your
 * account by buying $10 in credits to receive an additional $50 in promo credits"; its e-mail
 * verification is a separate thing). Said wherever the
 * organization's record and its projects say it is unverified, its count with it; at the limit, that
 * Zerops will refuse this one. Create stays: Zerops decides on the press. Credit is offered in HQ
 * only to someone who may edit the organization's finances; anyone else is told to ask an owner.
 */
import { hqCreditUrl } from "~/zerops/hqCredit";
import { useCreditForecast } from "~/zerops/useCreditForecast";
import { useCreditOffers } from "~/zerops/usePlatformCapabilities";

import { InlineButton } from "../ui/button";
import { Text } from "~/components/ui/text";

/** What the line says of an unverified organization (`creditForecast`). */
export function creditForecastWords({ projects, limit }: CreditForecastAnswer): string {
  const head = `This Zerops organization isn't verified, so Zerops lets it hold only ${String(limit)} projects.`;
  const verify = "Verify it by buying $10 in credits, which also adds $50 in promo credits.";
  if (projects >= limit)
    return `${head} It holds ${String(projects)}, so Zerops will refuse this one. ${verify}`;
  const holds = projects === 0 ? "none yet" : String(projects);
  return `${head} It holds ${holds}; each Mate, Stage and Production is one. ${verify}`;
}

/** What the forecast answers of an unverified organization: its projects and Zerops' limit. */
type CreditForecastAnswer = { readonly projects: number; readonly limit: number };

export function ZeropsCreditForecast({ organizationId }: { readonly organizationId: string }) {
  const forecast = useCreditForecast(organizationId);
  if (forecast === null) return null;
  return <CreditForecastLine forecast={forecast} organizationId={organizationId} />;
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
