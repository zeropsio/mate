import type { PlaceAddressesView } from "~/zerops/usePlaceAddresses";
import { Button } from "../ui/button";
import { Text } from "~/components/ui/text";

/**
 * Address failures are independent of whether the deployed version is healthy. An address put in
 * place that does not serve yet is said as such, never offered as a link.
 */
export function StopPublicAccessStatus({
  access,
  serviceId,
}: {
  readonly access: PlaceAddressesView;
  /** Omitted for a project summary; null while a service's identity is not known. */
  readonly serviceId?: string | null | undefined;
}) {
  const pending = access.addresses.filter(
    (address) =>
      address.state === "pending" && (serviceId === undefined || address.serviceId === serviceId),
  );
  if (!access.bound || (access.state === "ready" && pending.length === 0)) return null;
  const failed = access.state === "failed";
  return (
    <Text
      className="flex items-center gap-2"
      render={<div />}
      variant="note"
      data-zerops-surface="stop-public-access-status"
    >
      <span>
        {failed
          ? "Could not read public addresses."
          : access.state === "reading"
            ? "Reading public addresses…"
            : `Publishing ${pending.map((route) => route.host).join(", ")}…`}
      </span>
      {failed ? (
        <Button size="sm" variant="secondary" onClick={access.again}>
          Again
        </Button>
      ) : null}
    </Text>
  );
}
