/**
 * Settings › Automation's rows: one per thing the organization connects or sets — its mark on a
 * tile, its name and one line, where it stands, and one press. What the press opens (the steps to
 * connect, or what a connected one holds) unfolds inside the row, under its line, and folds back on
 * Cancel or a second press. Something wrong with it stands as a row of its own under it, its line in
 * the attention ink and its press beside it, so it is seen without opening anything.
 */
import { useState, type ReactNode } from "react";

import { prefersReducedMotion } from "~/lib/reducedMotion";
import { cn } from "~/lib/utils";

import { Button } from "../ui/button";
import { Dot } from "../ui/dot";
import { LogoTile } from "../ui/logo-tile";
import { Skeleton } from "../ui/skeleton";
import { Text } from "../ui/text";
import { SettingsRow } from "./settingsLayout";
import type { AutomationRow } from "./settingsSearch";

/** Where a row stands, beside its press; `none`: its line and its press say it. */
export type IntegrationState =
  | { readonly kind: "checking" }
  | { readonly kind: "on"; readonly words: string }
  /** Connected, but what it sends is refused: it needs the person. */
  | { readonly kind: "refused"; readonly words: string }
  | { readonly kind: "none" };

function IntegrationStatus({ state }: { readonly state: IntegrationState }) {
  switch (state.kind) {
    case "checking":
      return (
        <span className="flex items-center pe-2">
          <Skeleton className="h-4 w-20" shape="pill" />
          <span className="sr-only">Checking…</span>
        </span>
      );
    case "on":
    case "refused":
      return (
        <Text className="flex items-center gap-2 pe-2" variant="remark">
          <Dot tone={state.kind === "on" ? "success" : "warning"} />
          {/* On a phone the dot says it: the name keeps its room. */}
          <span className="max-sm:sr-only">{state.words}</span>
        </Text>
      );
    case "none":
      return null;
  }
}

/** A line in the attention ink: something on the row needs the person. */
export function AttentionLine({ children }: { readonly children: ReactNode }) {
  return <span className="text-status-attention-text">{children}</span>;
}

export function IntegrationRow({
  setting,
  mark,
  line,
  state,
  action,
  open,
  children,
}: {
  readonly setting: AutomationRow;
  /** The mark on its tile: a logo or an icon, sized by the tile. */
  readonly mark: ReactNode;
  /** What it does, where it stands once connected, or what went wrong. */
  readonly line: ReactNode;
  readonly state: IntegrationState;
  /** The row's one press. */
  readonly action?: ReactNode;
  /** Whether what the press opens is shown. */
  readonly open: boolean;
  /** What the press opens. */
  readonly children?: ReactNode;
}) {
  const status = <IntegrationStatus state={state} />;
  return (
    <SettingsRow
      control={
        state.kind === "none" && action === undefined ? undefined : (
          <span className="flex items-center gap-2">
            {status}
            {action}
          </span>
        )
      }
      data-zerops-surface={setting.surface}
      description={line}
      id={setting.id}
      lead={<LogoTile>{mark}</LogoTile>}
      title={setting.rowTitle}
    >
      <Reveal open={open}>
        {/* At the words' edge, past the tile; on a phone the row's whole width. */}
        <div className="grid gap-3 ps-13.5 pe-2.5 pb-3 max-sm:ps-2.5">{children}</div>
      </Reveal>
    </SettingsRow>
  );
}

/**
 * Something wrong with the row above it, as a row of its own: what, its consequence in the
 * attention ink, and the press that mends it.
 */
export function IntegrationProblem({
  surface,
  title,
  line,
  action,
}: {
  readonly surface: string;
  readonly title: ReactNode;
  readonly line: ReactNode;
  readonly action?: ReactNode;
}) {
  return (
    <SettingsRow
      control={
        action === undefined ? undefined : <span className="flex items-center gap-2">{action}</span>
      }
      data-zerops-surface={surface}
      description={<AttentionLine>{line}</AttentionLine>}
      // The words stand at the edge of the row's above, under its name.
      lead={<span className="size-8" />}
      title={title}
      titleWraps
    />
  );
}

/**
 * A row's press: *Connect* while it is not, *Manage* or *Replace* once it is — and, while what it
 * opened shows, the press that folds it (`closeWords`). `closeWords: null`: what it opened carries
 * its own Cancel, and the press holds its room unseen until it folds.
 */
export function IntegrationAction({
  open,
  onToggle,
  disabled = false,
  closeWords = "Cancel",
  primary = false,
  children,
}: {
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly disabled?: boolean;
  /** It is the one way on: the ink's own press until it opens. */
  readonly primary?: boolean;
  readonly closeWords?: string | null;
  readonly children: ReactNode;
}) {
  if (open && closeWords === null)
    return (
      <span aria-hidden className="invisible">
        <Button size="sm" tabIndex={-1} variant="secondary">
          {children}
        </Button>
      </span>
    );
  return (
    <Button
      aria-expanded={open}
      disabled={disabled}
      onClick={onToggle}
      size="sm"
      variant={open ? "ghost" : primary ? "primary" : "secondary"}
    >
      {open ? closeWords : children}
    </Button>
  );
}

/**
 * What a row's press opens, clipped in from its top as the person opens it (200 ms, ease-out; no
 * travel where motion is reduced) and folded back the same way, then dropped: nothing typed into
 * it outlives its fold.
 */
export function Reveal({
  open,
  children,
}: {
  readonly open: boolean;
  readonly children: ReactNode;
}) {
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);
  // Without travel there is no transition's end to drop it at: it goes as it folds.
  if (!open && shown && prefersReducedMotion()) setShown(false);
  if (!shown) return null;
  return (
    <div
      className={cn(
        "grid transition-[grid-template-rows] duration-200 ease-out-strong motion-reduce:transition-none",
        open ? "grid-rows-[1fr] starting:grid-rows-[0fr]" : "grid-rows-[0fr]",
      )}
      inert={!open}
      onTransitionEnd={(event) => {
        if (!open && event.target === event.currentTarget) setShown(false);
      }}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}

/** Slack's mark, in the tile's ink. */
export function SlackMark() {
  return (
    <svg aria-hidden fill="currentColor" viewBox="0 0 24 24">
      <rect height="18" rx="1.5" width="3" x="7" y="3" />
      <rect height="18" rx="1.5" width="3" x="14" y="3" />
      <rect height="3" rx="1.5" width="18" x="3" y="7" />
      <rect height="3" rx="1.5" width="18" x="3" y="14" />
    </svg>
  );
}

/** Discord's mark, in the tile's ink. */
export function DiscordMark() {
  return (
    <svg aria-hidden fill="currentColor" viewBox="0 0 24 24">
      <path d="M19.3 5.4A16.6 16.6 0 0 0 15.2 4l-.5 1a15.4 15.4 0 0 0-5.4 0l-.5-1a16.6 16.6 0 0 0-4.1 1.4C2.1 9.3 1.4 13.1 1.8 16.8a16.7 16.7 0 0 0 5 2.6l1.1-1.7a10.8 10.8 0 0 1-1.7-.8l.4-.3a11.9 11.9 0 0 0 10.8 0l.4.3c-.5.3-1.1.6-1.7.8l1.1 1.7a16.6 16.6 0 0 0 5-2.6c.5-4.3-.7-8-2.9-11.4ZM8.7 14.6c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2Zm6.6 0c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2Z" />
    </svg>
  );
}
