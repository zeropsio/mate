import { settingsPlaceOf } from "../settings/settingsRooms";

/**
 * Where a switch from organization `from` to `to` goes from `pathname`: a page of the organization
 * left behind — a conversation, a change, a Mate — is not in the new one's projects, so the switch
 * lands on the home, as a fresh visit would; the pages behind the capsule read the new organization
 * in place, and so does the home. Null: stay. A link opened to another organization's page still
 * says it is not in the person's projects; only the switch moves.
 */
export function organizationSwitchLanding(input: {
  readonly pathname: string;
  readonly from: string | undefined;
  readonly to: string;
}): "/" | null {
  if (input.to === input.from || input.pathname === "/" || input.pathname === "/zerops")
    return null;
  return settingsPlaceOf(input.pathname) === null ? "/" : null;
}
