/**
 * The person's organizations, to open another: what hangs from the organization's row of the
 * account panel. Each says how much waits for the person there, and the key that opens it.
 */
import type {
  ZeropsOrganization,
  ZeropsOrganizationInvitation,
} from "@t3tools/client-runtime/zerops";
import { CheckIcon } from "lucide-react";
import { type KeyboardEvent, useState } from "react";

import { useIsMobile } from "~/hooks/useMediaQuery";
import { isMacPlatform } from "~/lib/utils";
import { useOrganizationsOpened } from "~/zerops/organizationsOpened";

import { Input } from "../ui/input";
import { Kbd } from "../ui/kbd";
import { Row } from "../ui/row";
import { Text } from "../ui/text";
import { OrganizationMark } from "./OrganizationMark";
import {
  organizationAriaKey,
  type OrganizationGroup,
  organizationGroups,
  organizationKey,
  ORGANIZATIONS_SEARCHED_FROM,
} from "./OrganizationSwitch.logic";
import { needYouWords } from "./SidebarProjectsRow";

/** The arrows walk the names. */
function walk(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  const names = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-organization-name]")];
  const at = names.indexOf(event.target as HTMLElement);
  const next = names[event.key === "ArrowDown" ? at + 1 : at < 0 ? names.length - 1 : at - 1];
  if (next === undefined) return;
  event.preventDefault();
  next.focus();
}

export interface OrganizationListProps {
  readonly organizations: ReadonlyArray<ZeropsOrganization>;
  /** The membership of the one shown. */
  readonly current: string | null;
  /** Organizations that invited the person and wait for them to accept: listed, never opened. */
  readonly invitations: ReadonlyArray<ZeropsOrganizationInvitation>;
  /** How much waits for the person in the others, by organization; none where nothing does. */
  readonly waits: Readonly<Record<string, number>>;
  readonly onPick: (membershipId: string) => void;
}

export function OrganizationList({
  organizations,
  current,
  invitations,
  waits,
  onPick,
}: OrganizationListProps) {
  const isMobile = useIsMobile();
  const [words, setWords] = useState("");
  const opened = useOrganizationsOpened();
  const mac = isMacPlatform(navigator.platform);
  const groups = organizationGroups(organizations, opened, waits, words);
  const shared = { current, mac, onPick, organizations, waits };
  return (
    <>
      <div
        className="flex max-h-[min(34rem,75dvh)] min-h-0 flex-col"
        onKeyDown={walk}
        role="presentation"
      >
        {organizations.length < ORGANIZATIONS_SEARCHED_FROM ? null : (
          <div className="flex-none p-2 pb-1">
            <Input
              aria-label="Find an organization"
              autoFocus={!isMobile}
              onChange={(event) => setWords(event.currentTarget.value)}
              onKeyDown={(event) => {
                const best = groups[0]?.rows[0];
                if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                if (words.trim() !== "" && best !== undefined) onPick(best.membershipId);
              }}
              placeholder="Find an organization"
              value={words}
            />
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5">
          <OrganizationRows
            {...shared}
            groups={groups}
            invitations={words.trim() === "" ? invitations : []}
          />
          {groups.length === 0 ? (
            <Text className="px-3 py-2" role="status" variant="note">
              None of your organizations is called that.
            </Text>
          ) : null}
        </div>
      </div>
      {/* Every row, out of sight: it holds the width while a search leaves out the longest name. The
          end padding is the scrollbar's room. */}
      <div aria-hidden="true" className="invisible h-0 overflow-hidden px-1.5" inert>
        <div className="pe-(--app-scrollbar-width)">
          <OrganizationRows
            {...shared}
            groups={organizationGroups(organizations, opened, waits, "")}
            invitations={invitations}
          />
        </div>
      </div>
    </>
  );
}

function OrganizationRows({
  groups,
  invitations,
  organizations,
  current,
  waits,
  mac,
  onPick,
}: OrganizationListProps & {
  readonly groups: ReadonlyArray<OrganizationGroup<ZeropsOrganization>>;
  readonly mac: boolean;
}) {
  return (
    <>
      {groups.map(({ label, rows }) => (
        <div key={label ?? "rows"}>
          {label === null ? null : (
            <Text className="px-3 pt-2 pb-1" variant="label">
              {label}
            </Text>
          )}
          <ul className="m-0 grid list-none gap-0.5 p-0">
            {rows.map((organization) => (
              <OrganizationRow
                here={organization.membershipId === current}
                key={organization.membershipId}
                mac={mac}
                onPick={() => onPick(organization.membershipId)}
                organization={organization}
                place={organizations.indexOf(organization)}
                waiting={waits[organization.id] ?? 0}
              />
            ))}
          </ul>
        </div>
      ))}
      {invitations.map(({ id, name, picture }) => (
        <Row
          data-zerops-account-invitation={id}
          key={id}
          lead={
            <span className="opacity-50">
              <OrganizationMark name={name} picture={picture} />
            </span>
          }
          line="Invited. Accept it from the Zerops email."
          size="sm"
          title={name}
        />
      ))}
    </>
  );
}

function OrganizationRow({
  organization,
  here,
  place,
  waiting,
  mac,
  onPick,
}: {
  readonly organization: ZeropsOrganization;
  readonly here: boolean;
  /** Its place in the membership order, which its key keeps. */
  readonly place: number;
  readonly waiting: number;
  readonly mac: boolean;
  readonly onPick: () => void;
}) {
  const { name, picture } = organization;
  const key = organizationKey(place, mac);
  return (
    <li>
      <Row
        aria-current={here ? "true" : undefined}
        aria-keyshortcuts={organizationAriaKey(place, mac)}
        data-organization-name=""
        lead={<OrganizationMark name={name} picture={picture ?? null} />}
        meta={
          here ? (
            <CheckIcon aria-label="Shown now" className="size-4 translate-y-0.5" />
          ) : (
            <span className="flex items-center gap-3">
              {waiting === 0 ? null : (
                <span className="font-medium text-status-attention-text">
                  {needYouWords(waiting)}
                </span>
              )}
              {key === null ? null : (
                <span aria-hidden="true" className="pointer-coarse:hidden">
                  <Kbd>{key}</Kbd>
                </span>
              )}
            </span>
          )
        }
        onClick={onPick}
        picked={here}
        pressable
        render={<button type="button" />}
        size="sm"
        title={name}
        titleWraps
      />
    </li>
  );
}
