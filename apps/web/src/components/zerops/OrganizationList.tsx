/**
 * The person's organizations, to open another: what hangs from the organization's row of the
 * account panel. Each says how much waits for the person there, a press that opens that
 * organization's Needs you, and the key that opens it. Its foot leads to which of them stay quiet
 * (`OrganizationMuteView`).
 */
import type { OtherWaits } from "@t3tools/client-runtime/data";
import type {
  ZeropsOrganization,
  ZeropsOrganizationInvitation,
} from "@t3tools/client-runtime/zerops";
import { BellOffIcon, CheckIcon } from "lucide-react";
import { type KeyboardEvent, useState } from "react";

import { useIsMobile } from "~/hooks/useMediaQuery";
import { isMacPlatform } from "~/lib/utils";
import { useOrganizationsOpened } from "~/zerops/organizationsOpened";
import { type OrganizationMutes, useOtherOrganizationsWhole } from "~/zerops/otherOrganizations";

import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Kbd } from "../ui/kbd";
import { Row } from "../ui/row";
import { Text } from "../ui/text";
import { OrganizationMark } from "./OrganizationMark";
import { OrganizationMuteView } from "./OrganizationMuteView";
import {
  organizationAriaKey,
  type OrganizationGroup,
  organizationGroups,
  organizationKey,
  type OrganizationWord,
  organizationWord,
  ORGANIZATIONS_SEARCHED_FROM,
  rememberSaid,
  type SaidSinceOpen,
} from "./OrganizationSwitch.logic";
import { needYouWords } from "./SidebarProjectsRow";

/** The arrows walk the names. */
function walk(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  const names = [
    ...event.currentTarget.querySelectorAll<HTMLElement>(
      "[data-organization-name] [data-slot=row-press]",
    ),
  ];
  const row = (event.target as HTMLElement).closest("[data-organization-name]");
  const at = row === null ? -1 : names.findIndex((name) => row.contains(name));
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
  /** What HQ says of the others. */
  readonly waits: OtherWaits;
  readonly mutes: OrganizationMutes;
  /** With how much waits there, to open its Needs you. */
  readonly onPick: (membershipId: string, waiting?: number) => void;
}

export function OrganizationList({
  organizations,
  current,
  invitations,
  waits,
  mutes,
  onPick,
}: OrganizationListProps) {
  const isMobile = useIsMobile();
  const [words, setWords] = useState("");
  const [view, setView] = useState<"names" | "mute" | "back">("names");
  const [kept, setKept] = useState<SaidSinceOpen>({});
  const said = rememberSaid(kept, waits);
  if (said !== kept) setKept(said);
  const whole = useOtherOrganizationsWhole();
  const opened = useOrganizationsOpened();
  const mac = isMacPlatform(navigator.platform);
  const groups = organizationGroups(organizations, opened, waits, words);
  const shared = { current, mac, onPick, organizations, said, waits, whole };
  const listed = organizations.filter(
    ({ id, membershipId }) => id in waits || membershipId === current,
  );
  const muted = listed.filter(({ id }) => waits[id]?.muted === true).length;
  return (
    <>
      {view === "mute" ? (
        <OrganizationMuteView
          mutes={mutes}
          onBack={() => setView("back")}
          organizations={listed}
          waits={waits}
        />
      ) : (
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
          {/* A person whom HQ said nothing of elsewhere has nothing to mute. */}
          {listed.length < 2 ? null : (
            <div className="flex min-w-72 flex-none border-t border-border p-2">
              <Button
                autoFocus={view === "back"}
                onClick={() => setView("mute")}
                size="sm"
                variant="ghost-muted"
              >
                <BellOffIcon />
                {muted === 0 ? "Mute organizations" : `${String(muted)} muted`}
              </Button>
            </div>
          )}
        </div>
      )}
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
  whole,
  said,
  mac,
  onPick,
}: Omit<OrganizationListProps, "mutes"> & {
  readonly groups: ReadonlyArray<OrganizationGroup<ZeropsOrganization>>;
  readonly said: SaidSinceOpen;
  /** HQ's answer names every organization. */
  readonly whole: boolean;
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
                onPick={(waiting) => onPick(organization.membershipId, waiting)}
                organization={organization}
                place={organizations.indexOf(organization)}
                word={organizationWord(waits[organization.id], said[organization.id], whole)}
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
  word,
  mac,
  onPick,
}: {
  readonly organization: ZeropsOrganization;
  readonly here: boolean;
  /** Its place in the membership order, which its key keeps. */
  readonly place: number;
  readonly word: OrganizationWord | null;
  readonly mac: boolean;
  readonly onPick: (waiting?: number) => void;
}) {
  const { name, picture } = organization;
  const mark = <OrganizationMark name={name} picture={picture ?? null} />;
  if (!here && word?.kind === "lost")
    return (
      <li>
        <Row
          lead={<span className="opacity-50">{mark}</span>}
          line="You no longer have access"
          size="sm"
          title={<span className="text-muted-foreground">{name}</span>}
          titleWraps
        />
      </li>
    );
  const key = organizationKey(place, mac);
  return (
    <li>
      <Row
        control={
          <span className="pointer-events-none flex items-center gap-3 whitespace-nowrap">
            {here ? (
              <CheckIcon aria-label="Shown now" className="size-4" />
            ) : (
              <>
                {word?.kind === "quiet" ? (
                  <Text render={<span />} variant="note">
                    {word.words}
                  </Text>
                ) : null}
                {word?.kind === "needs" ? (
                  <Button
                    aria-label={`${needYouWords(word.count)} in ${name}`}
                    className="pointer-events-auto -my-1"
                    data-organization-needs=""
                    onClick={() => onPick(word.count)}
                    shape="round"
                    size="sm"
                    variant="warning"
                  >
                    {needYouWords(word.count)}
                  </Button>
                ) : null}
                {key === null ? null : (
                  <span aria-hidden="true" className="pointer-coarse:hidden">
                    <Kbd>{key}</Kbd>
                  </span>
                )}
              </>
            )}
          </span>
        }
        controlStays
        data-organization-name=""
        lead={mark}
        onPress={() => onPick()}
        picked={here}
        pressProps={{
          "aria-current": here ? "true" : undefined,
          "aria-keyshortcuts": organizationAriaKey(place, mac),
        }}
        pressable
        size="sm"
        title={name}
        titleWraps
      />
    </li>
  );
}
