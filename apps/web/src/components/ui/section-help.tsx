"use client";

import { ArrowUpRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button, InlineButton } from "./button";
import { Popover, PopoverPopup, PopoverTrigger } from "./popover";
import { Text } from "./text";

/** One word a section's title or rows use, and what it means. */
export interface SectionHelpWord {
  readonly name: string;
  /** What it is, in one sentence. */
  readonly line: string;
  /** The mark its row in the section wears, so the word and the row are seen as one thing. */
  readonly mark?: ReactNode;
}

export interface SectionHelpProps {
  /** The section's title, as a screen reader hears the press: "About Mates". */
  readonly about: string;
  readonly words: ReadonlyArray<SectionHelpWord>;
  /** The page that says the rest, outside Mate. */
  readonly more: { readonly label: string; readonly href: string };
}

/**
 * What a section's words mean, for somebody who meets them here first: a quiet ? after its title
 * (`Section`'s `help`, `PageHeader`'s on a page) that opens one sentence a word and the page that says the rest. Only where
 * the title uses a word of ours nobody can guess; a title that says itself has none.
 *
 * It shows while the pointer is anywhere on its section (`group/section`), under the keyboard's focus and while it is
 * open, and always under a finger. Its room is always kept, so nothing moves as it comes.
 */
export function SectionHelp({ about, words, more }: SectionHelpProps) {
  const label = `About ${about}`;
  return (
    <Popover>
      <PopoverTrigger
        render={<Button aria-label={label} className={MARK} size="icon-xs" variant="ghost-muted" />}
      >
        ?
      </PopoverTrigger>
      <PopoverPopup align="start" aria-label={label} side="bottom" width="md">
        <div className="grid gap-4">
          <ul className="m-0 grid list-none gap-3.5 p-0">
            {words.map(({ name, line, mark }) => (
              <li className="flex gap-3" key={name}>
                {mark === undefined ? null : <span className="flex shrink-0 pt-0.5">{mark}</span>}
                <span className="grid min-w-0 gap-0.5">
                  <Text variant="heading">{name}</Text>
                  <Text variant="remark">{line}</Text>
                </span>
              </li>
            ))}
          </ul>
          <span className="flex text-body">
            <InlineButton render={<a href={more.href} rel="noreferrer" target="_blank" />}>
              {more.label}
              <ArrowUpRightIcon aria-hidden="true" />
            </InlineButton>
          </span>
        </div>
      </PopoverPopup>
    </Popover>
  );
}

/**
 * One element a mark, its ring drawn by the button itself: what a page draws as it opens is counted
 * (`scripts/openings-ledger.json`), and a mark nobody has asked for yet should weigh next to nothing.
 */
const MARK =
  "-ms-0.5 ps-px pt-px text-3xs font-medium opacity-0 transition-[opacity,background-color,color] duration-150 ease-out-strong before:absolute before:inset-0 before:m-auto before:size-3.25 before:rounded-full before:border before:border-current group-hover/section:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100 pointer-coarse:text-2xs pointer-coarse:opacity-100 pointer-coarse:before:size-3.75 motion-reduce:transition-none";
