import { ArrowUpRightIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { NewTabTip } from "~/components/zerops/addresses/AddressLink";
import type { CardPreview } from "@t3tools/client-runtime/zerops/changeSites";
import {
  descriptionPicture,
  useHqPictureSource,
  useProjectedHqPicture,
} from "~/zerops/useProjectedHqPicture";
import { useHourClock } from "../../../hooks/useHourClock";

import { versionTime } from "./ZeropsChangeReview.logic";

const PREVIEW_CARD_WORDS = {
  open: "Open",
  preview: "Preview",
  why: {
    runs: "Runs with no public address",
    building: "Building",
    failed: "Did not build",
    newer: "Runs a newer version than this one",
  },
} as const;
const _whyEach: Record<Exclude<CardPreview["kind"], "opens">, string> = PREVIEW_CARD_WORDS.why;

/** Where the first picture its description shows points: the Preview card's picture of it. */
export function firstPictureLink(body: string | undefined): string | undefined {
  return /!\[[^\]]*\]\(([^)\s]+)\)/.exec(body ?? "")?.[1];
}

/**
 * The description's first picture, read as the description reads it (`descriptionPicture`): one
 * HQ keeps, through HQ as the reader; one elsewhere is no picture here.
 */
function PreviewPicture({ link }: { readonly link: string }) {
  const source = useHqPictureSource();
  const where = descriptionPicture(link, source?.address);
  const state = useProjectedHqPicture(source, where.kind === "hq" ? where.url : "");
  if (where.kind !== "hq" || state.kind === "failed") return null;
  return (
    <PictureFrame className="h-36" size="control" waiting={state.kind === "reading"}>
      {state.kind === "read" ? (
        <img alt="" className="size-full object-cover object-top" src={state.src} />
      ) : null}
      <span className="absolute inset-x-0 bottom-0 h-10 bg-linear-to-t from-card to-transparent" />
    </PictureFrame>
  );
}

/**
 * A task's Preview at the top of its detail, so every task opens its work in one press: the
 * picture its description shows, its address, who built it and when, Open; where it opens nothing,
 * why (`CardPreview`).
 */
export function TaskPreviewCard({
  preview,
  picture,
  by,
  at,
  now,
}: {
  /** Where it opens, or why it opens nothing (`cardPreview`). */
  readonly preview: CardPreview;
  /** Where its description's first picture points (`firstPictureLink`). */
  readonly picture: string | undefined;
  readonly by: string;
  /** When the version it runs was accepted, and the reader's now. */
  readonly at: string | undefined;
  readonly now: number;
}) {
  const clock = useHourClock();
  const when = at === undefined ? undefined : versionTime(at, now, clock);
  const address = preview.kind === "opens" ? preview : undefined;
  return (
    <Card className="min-w-0 overflow-hidden" data-task-preview="" size="rows">
      {picture === undefined ? null : <PreviewPicture link={picture} />}
      <div className="flex min-w-0 items-center gap-3 px-2 pt-2 pb-1.5">
        <div className="grid min-w-0 flex-1 gap-0.5">
          <Text className="truncate" render={<span />} variant="heading">
            {address?.name ?? PREVIEW_CARD_WORDS.preview}
          </Text>
          <Text className="truncate" render={<span />} variant="meta">
            {preview.kind !== "opens"
              ? PREVIEW_CARD_WORDS.why[preview.kind]
              : when === undefined
                ? by
                : `${by} · ${when}`}
          </Text>
        </div>
        {address === undefined ? null : (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  render={<a href={address.url} rel="noopener noreferrer" target="_blank" />}
                  size="sm"
                  variant="ghost"
                />
              }
            >
              {PREVIEW_CARD_WORDS.open}
              <ArrowUpRightIcon aria-hidden="true" />
            </TooltipTrigger>
            <TooltipPopup>
              <NewTabTip url={address.url} />
            </TooltipPopup>
          </Tooltip>
        )}
      </div>
    </Card>
  );
}
