/**
 * The card a link on chosen words is written in (⌘K in an open field, the panel's Link row): under
 * the words, clear of them, one field for where they lead, the design's pages offered as she types,
 * and Remove where a link stands. Enter puts it on, Escape leaves all as it was. What the one rule
 * (`linkAddress`) refuses is said under the field, and what she wrote stays.
 */
import { useState } from "react";

import { linkAddress } from "@t3tools/shared/design/io/play";
import type { Box } from "@t3tools/shared/design/model";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Text } from "~/components/ui/text";

export interface LinkPage {
  readonly file: string;
  readonly name: string;
}

export function LinkCard({
  place,
  box,
  href,
  pages,
  onPut,
  onLeave,
}: {
  /** The screen's place on the canvas and the chosen words' box on it, in its pixels. */
  readonly place: { readonly x: number; readonly y: number };
  readonly box: Box;
  /** The link the chosen words have; null: none, or several. */
  readonly href: string | null;
  readonly pages: ReadonlyArray<LinkPage>;
  /** Where the words lead now; null: nowhere (Remove). */
  readonly onPut: (href: string | null) => void;
  readonly onLeave: () => void;
}) {
  const [written, setWritten] = useState(
    () => pages.find((page) => page.file === href)?.name ?? href ?? "",
  );
  const [refused, setRefused] = useState<string | null>(null);
  const said = written.trim().toLowerCase();
  const offered =
    said === ""
      ? []
      : pages
          .filter(
            (page) => page.name.toLowerCase().includes(said) && page.name.toLowerCase() !== said,
          )
          .slice(0, 5);
  const put = (address: string) => {
    const answer = linkAddress(address, pages);
    if ("refused" in answer) setRefused(answer.refused);
    else onPut(answer.href);
  };
  return (
    <div
      className="absolute top-0 left-0 w-72"
      data-canvas-chrome="design"
      // The text open for writing stays open while the card has the keys (`FIELD_HOLDER`).
      data-keeps-field=""
      onPointerDown={(event) => event.stopPropagation()}
      style={{
        // Under the words, clear of them, at the canvas's own size whatever its zoom.
        transform: `translate(calc(var(--vx) * 1px + ${place.x + box.x}px * var(--vz)), calc(var(--vy) * 1px + ${place.y + box.y + box.height}px * var(--vz) + 8px))`,
      }}
    >
      <Card size="sm" variant="float">
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            put(written);
          }}
        >
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1">
              <Input
                aria-label="Where the words lead"
                autoFocus
                onChange={(event) => {
                  setWritten(event.target.value);
                  setRefused(null);
                }}
                aria-invalid={refused !== null}
                onKeyDown={(event) => {
                  // Every key here is the card's: none reaches the canvas or the app (⌘A chooses
                  // what she wrote, never the page's words), as in a note's field.
                  event.stopPropagation();
                  if (event.key !== "Escape") return;
                  event.preventDefault();
                  onLeave();
                }}
                placeholder="Address, mail or page"
                size="sm"
                value={written}
              />
            </span>
            {href === null ? null : (
              <Button onClick={() => onPut(null)} size="xs" type="button" variant="ghost">
                Remove
              </Button>
            )}
          </div>
          {refused === null ? null : <Text variant="note">{refused}</Text>}
          {offered.map((page) => (
            <Button
              key={page.file}
              onClick={() => put(page.name)}
              size="xs"
              type="button"
              variant="ghost"
            >
              {page.name}
            </Button>
          ))}
        </form>
      </Card>
    </div>
  );
}
