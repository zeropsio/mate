/**
 * The addresses page's small shared pieces: a section and the groups in it, a row, a state's
 * pill, the stages of an address's way to answering, and a confirm prompt.
 */
import { CheckIcon, ChevronRightIcon, TriangleAlertIcon, XIcon } from "lucide-react";
import { useEffect, useRef, type ReactNode, type Ref } from "react";

import { Alert, AlertDescription, AlertTitle } from "../../ui/alert";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { Dot } from "../../ui/dot";
import { Row } from "../../ui/row";
import { Section } from "../../ui/section";
import { Spinner } from "../../ui/spinner";
import type { AddressWrite, FaceTone } from "./addresses.logic";
import { RealName as KitRealName } from "~/components/ui/real-name";
import { Text } from "~/components/ui/text";

/** What every part of the page reads: whose place, what is under way, and how to write. */
export interface AddressesContext {
  readonly projectId: string;
  /** The place as the person names it: "Production", a stage's name, "Fen's own project". */
  readonly placeName: string;
  /** Presses under way, by the control they hold (`addressControlOf`), with the kind of each. */
  readonly busy: ReadonlyMap<string, AddressWrite["kind"]>;
  /** Why each control's last write stopped, said at the control that pressed it where it has one. */
  readonly trouble: ReadonlyMap<string, string>;
  /** Lets go of why a key's last write failed: the person moved on from it. */
  readonly forget: (key: string) => void;
  /** Resolves `true` once Zerops took the write, `false` where it did not (the trouble says why). */
  readonly onWrite: (write: AddressWrite) => Promise<boolean>;
  /**
   * Ends the change a write was asked from, once Zerops took it — only while that change is
   * still the one shown: an answer never closes what the person opened meanwhile.
   */
  readonly settle: (asked: object) => void;
  readonly canWrite: boolean;
  /** The place is still being read: controls wait until it has answered. */
  readonly hold: boolean;
  readonly nowMs: number;
}

/**
 * A section: its title with the one thing it lets the person add at its end edge, and one short
 * line saying what its addresses are for; then the form its action opens,
 * above its rows, where the press was; then its rows in one card.
 */
export function AddressesSection({
  title,
  caption,
  action,
  part,
  lead,
  children,
}: {
  readonly title: string;
  readonly caption?: string;
  readonly action?: ReactNode;
  readonly part: string;
  /** The form the section's action opens, right under its title. */
  readonly lead?: ReactNode;
  readonly children?: ReactNode;
}) {
  return (
    <Section action={action} data-addresses-part={part} level={3} size="panel" title={title}>
      {caption === undefined ? null : (
        <Text className="-mt-1.5 max-w-xl" render={<p />} variant="note">
          {caption}
        </Text>
      )}
      {lead}
      {children == null ? null : (
        <Card size="rows" variant="flat">
          {children}
        </Card>
      )}
    </Section>
  );
}

/**
 * One address or service with the rows and controls that belong to it.
 */
export function AddressesGroup({
  children,
  data,
  ref,
}: {
  readonly children: ReactNode;
  readonly data?: string;
  readonly ref?: Ref<HTMLDivElement>;
}) {
  return (
    <div className="min-w-0 scroll-mt-2" data-addresses-group={data} ref={ref}>
      {children}
    </div>
  );
}

/** What a group holds under its rows, on the rows' own text edge: a prompt, a guide, a line. */
export function GroupBody({ children }: { readonly children: ReactNode }) {
  return <div className="grid gap-2 px-3 pb-3">{children}</div>;
}

/** A host opens its site, or leads to its setup while it waits on DNS. */
export function AddressHostRow({
  host,
  url,
  line,
  onOpen,
}: {
  readonly host: string;
  readonly url?: string | undefined;
  readonly line?: ReactNode;
  readonly onOpen?: (() => void) | undefined;
}) {
  const row = { line, size: "sm", title: host } as const;
  if (url !== undefined) return <Row {...row} externalHref={url} />;
  if (onOpen !== undefined)
    return (
      <Row
        {...row}
        meta={<ChevronRightIcon aria-hidden="true" className="size-4" />}
        pressable
        render={<button aria-haspopup="dialog" onClick={onOpen} type="button" />}
      />
    );
  return <Row {...row} />;
}

/** A real thing's own name (a hostname, an address) in the mono face, in the ink around it. */
export function RealName({ children }: { readonly children: ReactNode }) {
  return (
    <span className="min-w-0 truncate">
      <KitRealName>{children}</KitRealName>
    </span>
  );
}

/** Where a stage of a journey stands: behind, the person's move, Zerops's move, refused, ahead. */
type StageState = "done" | "you" | "busy" | "failed" | "next";

/**
 * An address's way to answering, top to bottom: each stage a bead on one rail with its words
 * beside it, the one that is current carrying what it needs under them. The stages ahead stay
 * listed, so the whole way is read before it is walked.
 */
export function Journey({ children }: { readonly children: ReactNode }) {
  // In from the group's edge so each bead stands under the row's mark, centre on centre.
  return <ol className="m-0 grid list-none p-0 ps-1.5">{children}</ol>;
}

export function Stage({
  state,
  title,
  action,
  children,
}: {
  readonly state: StageState;
  readonly title: ReactNode;
  /** The one press the stage asks for, at its title's end. */
  readonly action?: ReactNode;
  readonly children?: ReactNode;
}) {
  const ahead = state === "next" || state === "done";
  return (
    <li
      aria-current={ahead ? undefined : "step"}
      className="relative grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-5 pb-4 before:absolute before:top-6 before:bottom-1 before:left-2.5 before:w-px before:-translate-x-1/2 before:bg-border last:pb-0 last:before:hidden"
      data-addresses-stage={state}
    >
      <StageBead state={state} />
      <div className="grid min-w-0 gap-2.5">
        <div className="flex min-h-5 min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <span
            className={
              ahead
                ? "min-w-0 flex-1 basis-56 text-muted-foreground text-body leading-5"
                : "min-w-0 flex-1 basis-56 font-medium text-foreground text-body leading-5"
            }
          >
            {/* The bead says the stage's state to the eye only. */}
            <span className="sr-only">{STAGE_SAID[state]} </span>
            {title}
          </span>
          {action === undefined || action === null ? null : (
            <span className="-my-1 flex shrink-0 items-center">{action}</span>
          )}
        </div>
        {children}
      </div>
    </li>
  );
}

const STAGE_SAID: Readonly<Record<StageState, string>> = {
  done: "Done:",
  you: "Your step:",
  busy: "Under way:",
  failed: "Failed:",
  next: "Later:",
};

function StageBead({ state }: { readonly state: StageState }) {
  const seat = "flex size-5 items-center justify-center rounded-full";
  switch (state) {
    case "done":
      return (
        <span aria-hidden="true" className={`${seat} bg-status-ok-surface text-status-ok-text`}>
          <CheckIcon className="size-3" strokeWidth={3} />
        </span>
      );
    case "you":
      return (
        <span aria-hidden="true" className={`${seat} bg-status-attention-surface`}>
          <Dot tone="warning" />
        </span>
      );
    case "busy":
      return (
        <span aria-hidden="true" className={`${seat} bg-status-busy-surface text-status-busy-text`}>
          <Spinner size="xs" />
        </span>
      );
    case "failed":
      return (
        <span
          aria-hidden="true"
          className={`${seat} bg-status-failed-surface text-status-failed-text`}
        >
          <XIcon className="size-3" strokeWidth={3} />
        </span>
      );
    case "next":
      return (
        <span aria-hidden="true" className={seat}>
          <Dot hollow />
        </span>
      );
  }
}

/** A state's word on its tone's pill, with a spinner while work is under way. */
export function Face({ word, tone }: { readonly word: string; readonly tone: FaceTone }) {
  return (
    <Badge data-face={tone} tone={FACE_TONE[tone]}>
      {tone === "busy" ? <Spinner aria-hidden="true" size="xs" /> : null}
      {word}
    </Badge>
  );
}

/** A domain state's tone in the kit's inks: the Addresses page's pill and a band's dot read it. */
const FACE_TONE = { ok: "success", warn: "warning", busy: "info", fail: "danger" } as const;

/** A confirm's two presses, the change first; the press's own label says what it does. */
/**
 * A form or prompt opened in place, brought whole into the page's view as it opens: one opened
 * from the bottom row would leave its buttons below the fold.
 */
export function useRevealed<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest" });
  }, []);
  return ref;
}

export function Confirm({
  title,
  icon,
  tone = "warning",
  children,
  confirm,
  cancel,
  busy,
  destructive = false,
  disabled = false,
  onConfirm,
  onCancel,
}: {
  readonly title: string;
  readonly icon?: ReactNode;
  readonly tone?: "warning" | "default";
  readonly children: ReactNode;
  readonly confirm: string;
  readonly cancel: string;
  readonly busy: boolean;
  readonly destructive?: boolean;
  readonly disabled?: boolean;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}) {
  const revealed = useRevealed<HTMLDivElement>();
  return (
    <div ref={revealed}>
      <Alert controlAlignment="first-line" icon={icon ?? <TriangleAlertIcon />} variant={tone}>
        <AlertTitle>{title}</AlertTitle>
        <AlertDescription>
          {children}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              disabled={busy || disabled}
              onClick={onConfirm}
              size="sm"
              variant={destructive ? "destructive" : "primary"}
            >
              {busy ? <Spinner aria-hidden="true" /> : null}
              {confirm}
            </Button>
            <Button disabled={busy} onClick={onCancel} size="sm" variant="ghost">
              {cancel}
            </Button>
          </div>
        </AlertDescription>
      </Alert>
    </div>
  );
}
