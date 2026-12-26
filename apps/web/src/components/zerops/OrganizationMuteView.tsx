/**
 * Which of the person's organizations stay quiet while they are in another: what the foot of
 * `OrganizationList` opens in the list's place.
 */
import type { OtherWaits } from "@t3tools/client-runtime/data";
import type { ZeropsOrganization } from "@t3tools/client-runtime/zerops";
import { ArrowLeftIcon } from "lucide-react";
import { useId } from "react";

import type { OrganizationMutes } from "~/zerops/otherOrganizations";

import { Button } from "../ui/button";
import { Failure } from "../ui/failure";
import { Row } from "../ui/row";
import { Switch } from "../ui/switch";
import { Text } from "../ui/text";
import { OrganizationMark } from "./OrganizationMark";

export function OrganizationMuteView({
  organizations,
  waits,
  mutes: { wished, failure, onMute },
  onBack,
}: {
  /** Those the person used Mate in, the shown one too. */
  readonly organizations: ReadonlyArray<ZeropsOrganization>;
  readonly waits: OtherWaits;
  readonly mutes: OrganizationMutes;
  readonly onBack: () => void;
}) {
  const about = useId();
  return (
    <div className="flex max-h-[min(34rem,75dvh)] min-h-0 min-w-72 flex-col">
      <div className="flex flex-none items-center gap-1 px-2 pt-2">
        <Button
          aria-label="Back to your organizations"
          autoFocus
          onClick={onBack}
          size="icon-sm"
          variant="ghost-muted"
        >
          <ArrowLeftIcon />
        </Button>
        <Text render={<h2 />} variant="heading">
          Mute organizations
        </Text>
      </div>
      {/* As wide as the list was: its words break to that width. */}
      <Text className="w-0 min-w-full flex-none px-4 pt-1 pb-2" id={about} variant="note">
        A muted one lights no dot and shows no number while you are in another, on all your devices.
        Your phone’s bell is set in Settings, Notifications.
      </Text>
      {failure === null ? null : (
        <div className="w-0 min-w-full flex-none px-4 pb-2">
          <Failure cause={failure} role="alert" size="line" />
        </div>
      )}
      <ul
        aria-describedby={about}
        className="m-0 grid min-h-0 flex-1 list-none gap-0.5 overflow-y-auto overscroll-contain p-1.5 pt-0"
      >
        {organizations.map(({ id, name, picture }) => {
          const wish = wished[id];
          return (
            <li key={id}>
              <Row
                control={
                  <Switch
                    aria-label={`Mute ${name}`}
                    checked={wish ?? waits[id]?.muted ?? false}
                    onCheckedChange={(muted) => onMute(id, muted)}
                    readOnly={wish !== undefined}
                  />
                }
                controlStays
                lead={<OrganizationMark name={name} picture={picture ?? null} />}
                size="sm"
                title={name}
                titleWraps
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
