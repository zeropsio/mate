/**
 * Zerops' project limit for a window whose own press becomes the way out: what stands
 * (`creditForecast`) and where the reader tops up. `undefined` below the limit, or before it is read.
 */
import { hqCreditUrl } from "./hqCredit";
import { useCreditForecast } from "./useCreditForecast";
import { useCreditOffers } from "./usePlatformCapabilities";

export function useProjectLimit(organizationId: string | null) {
  const forecast = useCreditForecast(organizationId);
  const { addCredit } = useCreditOffers();
  return forecast === null || organizationId === null
    ? undefined
    : {
        forecast,
        organizationId,
        /** None where only an owner may top up. */
        topUp: addCredit ? hqCreditUrl(organizationId) : undefined,
      };
}
