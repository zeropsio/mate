import { ArrowUpRightIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { Text } from "~/components/ui/text";
import { useHourClock } from "../../../hooks/useHourClock";

import { versionTime } from "./ZeropsChangeReview.logic";

const PREVIEW_CARD_WORDS = {
  open: "Open",
  none: "Preview",
  noneWhy: "Not running right now",
} as const;

/** The first picture its description shows, by address: the Preview card's picture of it. */
export function descriptionPicture(body: string | undefined): string | undefined {
  const match = /!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/.exec(body ?? "");
  return match?.[1];
}

/**
 * A task's Preview at the top of its detail, so every task opens its work in one press: the
 * picture its description shows, its address, who built it and when, Open; where no part of it
 * runs, that none runs right now.
 */
export function TaskPreviewCard({
  address,
  picture,
  by,
  at,
  now,
}: {
  /** Where it opens; none while no part of it runs. */
  readonly address: { readonly host: string; readonly url: string } | undefined;
  readonly picture: string | undefined;
  readonly by: string;
  /** When the version it runs was accepted, and the reader's now. */
  readonly at: string | undefined;
  readonly now: number;
}) {
  const clock = useHourClock();
  const when = at === undefined ? undefined : versionTime(at, now, clock);
  return (
    <div
      className="grid min-w-0 overflow-hidden rounded-card border border-rule bg-card p-1.5 shadow-xs"
      data-task-preview=""
    >
      {picture === undefined ? null : (
        <div className="relative h-36 overflow-hidden rounded-control bg-muted">
          <img alt="" className="size-full object-cover object-top" src={picture} />
          <span className="absolute inset-x-0 bottom-0 h-10 bg-linear-to-t from-card to-transparent" />
        </div>
      )}
      <div className="flex min-w-0 items-center gap-3 px-2 pt-2 pb-1.5">
        <div className="grid min-w-0 flex-1 gap-0.5">
          <Text className="truncate" render={<span />} variant="heading">
            {address?.host ?? PREVIEW_CARD_WORDS.none}
          </Text>
          <Text className="truncate" render={<span />} variant="meta">
            {address === undefined
              ? PREVIEW_CARD_WORDS.noneWhy
              : when === undefined
                ? by
                : `${by} · ${when}`}
          </Text>
        </div>
        {address === undefined ? null : (
          <Button
            render={<a href={address.url} rel="noopener noreferrer" target="_blank" />}
            size="sm"
            variant="ghost"
          >
            {PREVIEW_CARD_WORDS.open}
            <ArrowUpRightIcon aria-hidden="true" />
          </Button>
        )}
      </div>
    </div>
  );
}
