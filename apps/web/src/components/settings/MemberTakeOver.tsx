/**
 * Settings → Team → one person → *Before removing*: the Mate keys and deploy tokens the member
 * minted, which keep Zerops refusing their removal. One HQ no longer uses is only deleted; one in use
 * is replaced by the operation HQ starts on the viewer's sign-in (the Mate's hand-over, the
 * environment's deploy key), which goes on without this page and leaves the list once done. A Mate
 * stays with its owner unless the viewer picks another person, since HQ refuses an owner who can't
 * work on its project; one whose owner is the member, or no active member, needs the pick.
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import type { HqTakeOverItem, HqTakeOverStarted } from "@t3tools/shared/hqTakeOver";
import type { ZeropsOrganizationMember } from "@t3tools/client-runtime/zerops";
import type { MemberTakeOverRead } from "@t3tools/client-runtime/data";
import { useState } from "react";

import { cannotOpen } from "~/zerops/mateHandOver.logic";
import type { TakeOverGrants } from "~/zerops/useMemberTakeOver";
import { Text } from "../ui/text";
import { Button } from "../ui/button";
import { Failure } from "../ui/failure";
import { Loading } from "../ui/loading";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { EmptyState } from "../ui/empty";
import { Card } from "../ui/card";
import { SettingsGroup, SettingsLines, SettingsRow } from "./settingsLayout";

interface TakeOverPerson {
  readonly userId: string;
  readonly name: string;
  readonly membership?: ZeropsOrganizationMember | undefined;
}

const kindWords = { "mate-key": "Mate key", "deploy-token": "Deploy token" } as const;

/** What a row says while the operation HQ started replaces its token. */
const replacingWords: Readonly<Record<HqTakeOverStarted["kind"], string>> = {
  mate_handover:
    "The Mate is being handed over with a new key; its row in the menu shows how it goes.",
  deploy_key: "The environment is getting a new deploy key; its project shows how it goes.",
};

function TakeOverRow({
  item,
  member,
  people,
  grantRead,
  busy,
  replacing,
  onReplace,
}: {
  readonly item: HqTakeOverItem;
  readonly member: string;
  readonly people: ReadonlyArray<TakeOverPerson>;
  readonly grantRead: TakeOverGrants[string] | undefined;
  readonly busy: boolean;
  /** The operation this viewer's replace of it started, while the list still holds it. */
  readonly replacing: HqTakeOverStarted["kind"] | undefined;
  readonly onReplace: (ownerUserId?: string) => void;
}) {
  const grants = grantRead?.status === "ready" ? grantRead.grants : undefined;
  const byMember = grants && new Map(grants.map((grant) => [grant.clientUserId, grant]));
  const candidates = people
    .filter(({ userId }) => userId !== member)
    .map((person) => ({
      ...person,
      refused: person.membership && cannotOpen(person.membership, byMember),
    }));
  const owner = candidates.find(({ userId }) => userId === item.ownerUserId) ?? null;
  const picks = item.kind === "mate-key" && item.inUse;
  const [picked, setPicked] = useState<string | null>(null);
  const selected = candidates.find(({ userId }) => userId === picked) ?? owner;
  const receiver = selected?.refused === undefined ? selected : null;
  const line =
    replacing !== undefined
      ? replacingWords[replacing]
      : !item.inUse
        ? "Mate no longer uses it: it is only deleted."
        : item.kind === "deploy-token"
          ? "Replaced by one you mint; the environment deploys with yours."
          : selected?.refused !== undefined
            ? selected.refused
            : receiver === null
              ? "Its owner is leaving: pick who gets the Mate."
              : receiver === owner
                ? `Replaced by one you mint; the Mate stays with ${receiver.name}.`
                : `Replaced by one you mint; the Mate goes to ${receiver.name}.`;
  return (
    <SettingsRow
      control={
        <>
          {picks ? (
            <Select
              value={receiver?.userId ?? ""}
              onValueChange={(value) => setPicked(value || null)}
            >
              <SelectTrigger
                size="sm"
                className="w-full sm:w-48"
                aria-label={`New owner of ${item.label}`}
              >
                <SelectValue>{receiver?.name ?? "New owner"}</SelectValue>
              </SelectTrigger>
              <SelectPopup
                align="end"
                alignItemWithTrigger={false}
                className="max-w-(--available-width)"
              >
                {candidates.map(({ userId, name, refused }) => (
                  <SelectItem
                    key={userId}
                    disabled={refused !== undefined}
                    explained
                    value={userId}
                  >
                    {name}
                    {refused === undefined ? null : (
                      <Text className="block" variant="meta">
                        {refused}
                      </Text>
                    )}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          ) : null}
          <Button
            aria-busy={busy || undefined}
            disabled={busy || replacing !== undefined || (picks && receiver === null)}
            onClick={() => onReplace(picks && receiver !== owner ? receiver?.userId : undefined)}
            size="sm"
            variant="secondary"
          >
            {item.inUse ? "Replace" : "Delete"}
          </Button>
        </>
      }
      data-token={item.tokenId}
      description={line}
      title={`${kindWords[item.kind]} · ${item.label}`}
      titleWraps
    />
  );
}

export function MemberTakeOverView({
  read,
  member,
  memberName,
  people,
  grants,
  onReplace,
  onAgain,
}: {
  readonly grants?: TakeOverGrants;
  readonly read: MemberTakeOverRead;
  /** The leaving member's Zerops user id. */
  readonly member: string;
  readonly memberName: string;
  /** The team's active members, who may get a Mate. */
  readonly people: ReadonlyArray<TakeOverPerson>;
  readonly onReplace: (tokenId: string, ownerUserId?: string) => void;
  readonly onAgain: () => void;
}) {
  const { list, action, replacing } = read;
  if (list.state === "withheld") return null;
  const working = action.kind === "working";
  return (
    <SettingsGroup
      bare
      line={`Zerops refuses to remove ${memberName} while a token they made exists. Replace each one here: a new one is made with your sign-in and theirs is deleted.`}
      title="Before removing"
    >
      {list.state === "known" ? (
        <>
          {list.list.items.length === 0 ? (
            <SettingsLines>
              <EmptyState size="row">Nothing of theirs is in use by Mate.</EmptyState>
            </SettingsLines>
          ) : (
            <SettingsLines>
              {list.list.items.map((item) => (
                <TakeOverRow
                  busy={working}
                  grantRead={grants?.[item.projectId]}
                  item={item}
                  key={item.tokenId}
                  member={member}
                  onReplace={(ownerUserId) => onReplace(item.tokenId, ownerUserId)}
                  people={people}
                  replacing={replacing[item.tokenId]}
                />
              ))}
            </SettingsLines>
          )}
          {list.list.otherTokens > 0 ? (
            <Failure
              cause={`${oneOrMany(
                list.list.otherTokens,
                "They made 1 other token Mate does not use",
                `They made ${list.list.otherTokens} other tokens Mate does not use`,
              )}; Zerops refuses the removal until it is deleted in Platform.`}
              role="status"
              size="line"
            />
          ) : null}
        </>
      ) : list.state === "failed" ? (
        <Card>
          <Failure
            action={
              <Button onClick={onAgain} size="sm" variant="secondary">
                Try again
              </Button>
            }
            cause={list.words}
          />
        </Card>
      ) : (
        <Loading height={112} label="Their tokens" shape="area" />
      )}
      {action.kind === "failed" || action.kind === "unresolved" ? (
        <Failure cause={action.words} role="alert" size="line" />
      ) : null}
    </SettingsGroup>
  );
}
