import {
  addressRoleTitle,
  type AddressVersion,
  type MateAddressRole,
} from "@t3tools/client-runtime/zerops/mateAddresses";
import { Text } from "~/components/ui/text";
import { addressVersionDetails } from "./browserSites.logic";

/** Above a site's frame, the version and its standing stay legible as the title shrinks. */
export function AddressVersionWords({
  role,
  version,
}: {
  readonly role: MateAddressRole;
  readonly version: AddressVersion | undefined;
}) {
  const place = addressRoleTitle[role];
  const [title, ...details] = version === undefined ? [] : addressVersionDetails(version);
  const standing = details.filter(Boolean).join(" · ");
  return (
    <Text
      className="flex min-w-0 flex-1 items-baseline overflow-hidden whitespace-pre"
      data-address-version-line=""
      title={[place, title, standing].filter(Boolean).join(" · ")}
      variant="meta"
    >
      <span className="shrink-0">{place}</span>
      {title ? (
        <span className="min-w-0 overflow-hidden text-ellipsis">{` · ${title}`}</span>
      ) : null}
      {standing ? <span className="shrink-0">{` · ${standing}`}</span> : null}
    </Text>
  );
}
