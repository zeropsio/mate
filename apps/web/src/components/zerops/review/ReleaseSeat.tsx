/**
 * Where a release can be looked at, under its sheet's title and at the head of Release's card
 * (`releaseSeatOf`): before the press, Stage's tiles under Stage's name, or the missing Stage
 * (`StageMissing`) where the application has none; from the press on, Production's tiles under
 * Production's name. A release is tried on Stage and nowhere else: no Mate's main's preview
 * stands in for it.
 */
import { PLACE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";

import { Button } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { Text } from "~/components/ui/text";
import type { ReleaseSeatView, StageTrouble } from "~/zerops/releaseSheet.logic";
import { useReleaseSeat } from "~/zerops/useReleaseSheet";

import { ChangeSiteTiles } from "../addresses/ChangeSiteTiles";
import { StageMissing } from "../place/StageMissing";
import { useReleaseLook } from "./ReleaseCard";

/** A place's name before its tiles: in the sheet's line, or over them in the card. */
const placeName = (name: string) => <Text variant="label">{name}</Text>;

/** Stage's trouble, where its tiles stand: its words in the failed ink, then its way out. */
function TroubleSaid({ trouble }: { readonly trouble: StageTrouble }) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-2" data-stage-trouble="">
      <span className="flex min-w-0 items-center gap-1.5">
        <Dot size="sm" tone="danger" />
        <Text render={<span />} variant="error">
          {trouble.words}
        </Text>
      </span>
      {trouble.fix === undefined ? null : (
        <Button onClick={trouble.fix.onAsk} size="sm" variant="secondary">
          Ask {trouble.fix.name} to fix it
        </Button>
      )}
    </span>
  );
}

/** The seat drawn: in the sheet, a line under its title; in the card, a block under its head. */
export function ReleaseSeat({ seat }: { readonly seat: ReleaseSeatView | undefined }) {
  const card = useReleaseLook().kind === "card";
  if (seat === undefined) return null;
  if (seat.kind === "missing")
    return <StageMissing adding={seat.adding} blocked={seat.blocked} onAdd={seat.onAdd} />;
  const name = seat.kind === "production" ? PLACE_WORDS.production : PLACE_WORDS.stage;
  const trouble =
    seat.kind === "stage" && seat.trouble !== undefined ? (
      <TroubleSaid trouble={seat.trouble} />
    ) : null;
  const tiles =
    seat.sites === undefined ? null : (
      <ChangeSiteTiles narrow={card} parts={seat.sites.changed} place={seat.sites.place} />
    );
  if (card)
    return (
      <div className="grid min-w-0 gap-2" data-release-seat={seat.kind}>
        {placeName(name)}
        {trouble}
        {tiles}
      </div>
    );
  return (
    <div
      className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2"
      data-release-seat={seat.kind}
    >
      {placeName(name)}
      {trouble}
      {tiles}
    </div>
  );
}

/** The seat of a release over its application's reads (`useReleaseSeat`), drawn. */
export function ReleaseSeatRead(props: {
  readonly groupId: string;
  readonly inProduction: boolean;
  readonly tag: string | undefined;
  readonly onLeave?: (() => void) | undefined;
}) {
  return (
    <ReleaseSeat
      seat={useReleaseSeat(props.groupId, props.inProduction, props.tag, props.onLeave)}
    />
  );
}
