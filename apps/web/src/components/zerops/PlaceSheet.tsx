/**
 * The one sheet that adds a place to a project — *Put it live* (`PutLiveSheet`) and *Add a Stage*
 * (`StageSheet`) are its two contents — over the page a door to it stands on (`PlaceSheetHost`).
 * One grammar: a route of numbered stops on the release plan's card and marks, what the press
 * creates and costs said in them, a note under it where there is one, then why the button waits or
 * why HQ refused the last press beside its one button.
 */
import { useRef, type ReactNode } from "react";

import type { PutLiveService } from "~/zerops/putLive.logic";

import { Button } from "../ui/button";
import { Card } from "../ui/card";
import {
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { List } from "../ui/list";
import { Skeleton } from "../ui/skeleton";
import { StepNumber } from "../ui/step-number";
import { Text } from "../ui/text";

/**
 * A stop of the route; its rows wrap, a change's title being the person's words. From one stop's
 * mark a line runs to the next one's.
 */
const STOP =
  "relative grid grid-cols-[24px_minmax(0,1fr)] gap-x-4 px-4 py-3.5 not-last:after:absolute not-last:after:top-10.25 not-last:after:-bottom-1.75 not-last:after:left-6.75 not-last:after:w-0.5 not-last:after:rounded-full not-last:after:bg-foreground/12";
export const STOP_TITLE = "text-body font-medium text-foreground text-pretty";
export const STOP_LINE = "text-body leading-4.5 text-muted-foreground text-pretty";

const LIST = new Intl.ListFormat("en-GB", { style: "long", type: "conjunction" });

/** Each part by its name and what it runs: "api (Bun 1.4) and db (PostgreSQL 18) · billed by Zerops". */
const createsLine = (services: ReadonlyArray<PutLiveService>) =>
  `${LIST.format(services.map((service) => `${service.hostname} (${service.kind})`))} · billed by Zerops`;

export function PlaceSheet({
  surface,
  title,
  description,
  note,
  status,
  button,
  pressing,
  held,
  onPress,
  children,
}: {
  /** The sheet's `data-zerops-surface`. */
  readonly surface: string;
  readonly title: string;
  /** What the route says, for a screen reader. */
  readonly description: string;
  readonly note?: string | undefined;
  /** Why the button waits, or why HQ refused the last press. */
  readonly status: string | undefined;
  readonly button: string;
  /** The button stands for something under way or still read. */
  readonly pressing: boolean;
  readonly held: boolean;
  readonly onPress: () => void;
  /** Its stops (`PlaceStop`). */
  readonly children: ReactNode;
}) {
  const press = useRef<HTMLButtonElement>(null);
  return (
    <DialogPopup
      className="max-w-md"
      data-zerops-surface={surface}
      // Its one button, never the quiet ways out beside the words.
      initialFocus={press}
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="sr-only">{description}</DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <Card variant="inset">
          <div className="py-0.5">
            <List className="grid" render={<ol />} rule="inset">
              {children}
            </List>
          </div>
        </Card>
        {note === undefined ? null : (
          <Text render={<p />} variant="note">
            {note}
          </Text>
        )}
      </DialogPanel>
      <DialogFooter>
        {status === undefined ? null : (
          <Text className="me-auto self-center" render={<p />} variant="description" role="status">
            {status}
          </Text>
        )}
        <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
        <Button
          aria-busy={pressing || undefined}
          disabled={held || pressing}
          onClick={onPress}
          ref={press}
        >
          {button}
        </Button>
      </DialogFooter>
    </DialogPopup>
  );
}

/** One stop of the route: its numbered mark, then what it says. */
export function PlaceStop({
  label,
  n,
  icon,
  children,
}: {
  readonly label: string;
  readonly n: number;
  readonly icon: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <li aria-label={label} className={STOP}>
      <StepNumber className="-mt-px" icon={icon} n={n} />
      <div className="flex min-w-0 flex-col gap-0.5">{children}</div>
    </li>
  );
}

/** A place's name, with the way to set it up yourself beside it where the sheet offers it. */
export function PlaceStopHead({
  name,
  setUpYourself,
}: {
  readonly name: string;
  /** Opens the project's own form for the place, named for a screen reader. */
  readonly setUpYourself?: { readonly label: string; readonly onPress: () => void } | undefined;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <p className={STOP_TITLE}>{name}</p>
      {setUpYourself === undefined ? null : (
        <Button
          aria-label={setUpYourself.label}
          className="-me-2 shrink-0"
          onClick={setUpYourself.onPress}
          size="xs"
          variant="link"
        >
          Set up yourself…
        </Button>
      )}
    </div>
  );
}

/**
 * What the press creates, from the project's setup files, billed by Zerops; its room held while
 * they are read, nothing where it creates nothing.
 */
export function PlaceCreates({
  creates,
}: {
  readonly creates: ReadonlyArray<PutLiveService> | undefined;
}) {
  return creates === undefined ? (
    <p aria-hidden="true" className={STOP_LINE}>
      <Skeleton className="my-0.75 h-3 w-56" shape="pill" />
    </p>
  ) : creates.length === 0 ? null : (
    <p className={STOP_LINE}>{createsLine(creates)}</p>
  );
}
