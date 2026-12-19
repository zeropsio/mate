import type {
  PlaceRowRead as PlaceRowAnswer,
  PlaceRowAction,
} from "@t3tools/client-runtime/data/projections/place";
import { ChevronRightIcon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { Row } from "~/components/ui/row";
import { PageLink } from "~/components/ui/section";
import { Skeleton } from "~/components/ui/skeleton";
import { StatusMark } from "~/components/ui/status-mark";
import { Text } from "~/components/ui/text";
import { Version } from "~/components/ui/version";
import { AddressLink } from "~/components/zerops/addresses/AddressLink";
import { zeropsProjectUrl } from "@t3tools/client-runtime/zerops/gui";

import { PlatformLink } from "./PlatformLink";

/**
 * One place (Production, a Stage, Dev) in one grammar, the same on Overview and on Places: its
 * name, then "state · version · when · why", its cause in red, its Sites door at its end (or,
 * outside Mate, its first address and `+N more` to its page). Its name and the whole row open its page (`door`); its one action stands
 * on the row, pressable only where HQ offers it. It draws its answer (`placeRows`) and decides
 * nothing.
 */
export function PlaceRow({
  row,
  door,
  addressesDoor,
  groupId,
  mateProjectId,
  onAction,
  line,
  sites,
  when,
  children,
}: {
  readonly row: PlaceRowAnswer;
  /** Where the row leads (its page, or Places for Dev); none: nowhere. */
  readonly door: ReactElement | undefined;
  /** Its Addresses page, where an address offered off is published; none: not drawn. */
  readonly addressesDoor?: ReactElement | undefined;
  readonly groupId: string;
  /** The Mate beside whose conversation its addresses open, where the project has one. */
  readonly mateProjectId?: string | undefined;
  /** Presses its action; none where the surface offers none. */
  readonly onAction?: ((action: PlaceRowAction) => void) | undefined;
  /** Dev's line, which its own answer says. */
  readonly line?: ReactNode;
  /**
   * Its Sites door (`PlaceDoors`), where its project is read: its pop holds its addresses, which
   * are listed by host only where no project is (a Production outside Mate).
   */
  readonly sites?: ReactNode;
  /** The row's moment on the person's clock. */
  readonly when: (at: string | undefined) => string | undefined;
  readonly children?: ReactNode;
}) {
  const action = row.action;
  const more = row.addressCount - row.addresses.length;
  const moment = when(row.when);
  const parts: ReadonlyArray<readonly [string, ReactNode]> = [
    ...(row.state === undefined
      ? []
      : [["state", <StatusMark key="state" state={row.state} />] as const]),
    ...(row.version === undefined
      ? []
      : [["version", <Version key="version">{row.version}</Version>] as const]),
    ...(moment === undefined
      ? []
      : [
          [
            "when",
            <span className="whitespace-nowrap" key="when">
              {moment}
            </span>,
          ] as const,
        ]),
    ...(row.why === undefined
      ? []
      : [
          [
            "why",
            <span className="min-w-0" key="why">
              {row.why}
            </span>,
          ] as const,
        ]),
  ];
  return (
    <div className="relative min-w-0" data-place-row={row.kind}>
      <Row
        control={
          sites === undefined && (action === undefined || onAction === undefined) ? undefined : (
            <span className="relative z-10 flex items-center gap-2">
              {sites}
              {action === undefined || onAction === undefined ? null : (
                <Button
                  disabled={!action.offered}
                  onClick={() => onAction(action)}
                  size="sm"
                  variant="secondary"
                >
                  {action.label}
                </Button>
              )}
            </span>
          )
        }
        controlStays
        line={
          <span className="grid min-w-0 gap-1">
            {line ??
              (row.state === undefined && row.kind !== "dev" ? (
                // Its state line and its addresses' line, each a line high, so the answer that
                // lands moves nothing below.
                <>
                  <Skeleton className="h-[1lh] w-48 max-w-full" />
                  <Skeleton className="h-[1lh] w-36 max-w-full" />
                </>
              ) : (
                // Every part leads with its dot and the parts start a dot's width left of the
                // clipping box, so the dot of whatever opens a line, wrapped or first, is cut off.
                <span className="min-w-0 overflow-hidden">
                  <span className="-ms-4 flex min-w-0 flex-wrap items-baseline">
                    {parts.map(([key, part]) => (
                      <span className="flex min-w-0 items-baseline" key={key}>
                        <span aria-hidden="true" className="w-4 shrink-0 text-center">
                          ·
                        </span>
                        {part}
                      </span>
                    ))}
                  </span>
                </span>
              ))}
            {row.cause === undefined ? null : (
              <Text className="break-words" variant="error">
                {row.cause}
              </Text>
            )}
            {row.git === undefined ? null : <span className="min-w-0">{row.git.line}</span>}
            {sites !== undefined || row.addresses.length === 0 ? null : (
              <span className="relative z-10 flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
                {row.addresses.map((address) => (
                  <AddressLink
                    address={{ url: address.url, place: row.kind, groupId, mateProjectId }}
                    host={address.host}
                    key={address.host}
                  />
                ))}
                {more <= 0 ? null : door === undefined ? (
                  <span>+{more} more</span>
                ) : (
                  <PageLink render={door}>+{more} more</PageLink>
                )}
              </span>
            )}
            {row.noAddress === undefined ? null : <span>{row.noAddress}</span>}
            {row.unmarkedDoor === undefined ? null : (
              <span className="relative z-10 flex min-w-0 flex-wrap items-baseline gap-x-3">
                <span>{row.unmarkedDoor.said}</span>
                {row.unmarkedDoor.publish !== undefined && addressesDoor !== undefined ? (
                  <PageLink render={addressesDoor}>{row.unmarkedDoor.publish}</PageLink>
                ) : null}
              </span>
            )}
          </span>
        }
        lineWraps
        meta={
          row.projectId === undefined && door === undefined ? undefined : (
            <>
              {row.projectId === undefined ? null : (
                <PlatformLink href={zeropsProjectUrl(row.projectId)} />
              )}
              {door === undefined ? null : (
                <ChevronRightIcon aria-hidden="true" className="size-4" />
              )}
            </>
          )
        }
        size="sm"
        title={
          door === undefined ? (
            <Text variant="heading">{row.name}</Text>
          ) : (
            <InlineButton className="after:absolute after:inset-0" render={door} tone="plain">
              <Text variant="heading">{row.name}</Text>
            </InlineButton>
          )
        }
      />
      {children}
    </div>
  );
}
