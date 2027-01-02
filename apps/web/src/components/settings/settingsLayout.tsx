import { Undo2Icon } from "lucide-react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import {
  type ComponentProps,
  createContext,
  type ComponentPropsWithoutRef,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
} from "react";

import { prefersReducedMotion } from "~/lib/reducedMotion";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { List } from "../ui/list";
import { Page, type PageWidth } from "../ui/page";
import { Row } from "../ui/row";
import { Section, SectionHeader } from "../ui/section";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

interface SettingsSearchTargetContextValue {
  readonly targetId: string | null;
  readonly onTargetHandled: () => void;
}

const noop = () => undefined;
const SettingsSearchTargetContext = createContext<SettingsSearchTargetContextValue>({
  targetId: null,
  onTargetHandled: noop,
});

function SettingsSearchTargetProvider({
  targetId,
  onTargetHandled = noop,
  children,
}: {
  targetId: string | null;
  onTargetHandled?: () => void;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ targetId, onTargetHandled }), [onTargetHandled, targetId]);
  return <SettingsSearchTargetContext value={value}>{children}</SettingsSearchTargetContext>;
}

function scrollAndFocusSettingsTarget(target: HTMLElement): void {
  const scrollTarget =
    target.tagName === "SECTION" && target.firstElementChild
      ? (target.firstElementChild as HTMLElement)
      : target;

  scrollTarget.scrollIntoView({
    behavior: prefersReducedMotion() ? "auto" : "smooth",
    block: "center",
  });
  target.focus({ preventScroll: true });
  target.classList.remove("settings-search-target-pulse");
  if (prefersReducedMotion()) return;
  void target.offsetWidth;
  target.classList.add("settings-search-target-pulse");
  // The class also suppresses the focus outline (the pulse is the destination
  // indicator), so drop it once the element is no longer the destination.
  target.addEventListener("blur", () => target.classList.remove("settings-search-target-pulse"), {
    once: true,
  });
}

/** The row id a settings-search jump is currently trying to reach, if any. */
export function useSettingsSearchTargetId(): string | null {
  return useContext(SettingsSearchTargetContext).targetId;
}

export function useSettingsSearchTarget<T extends HTMLElement>(id: string | undefined) {
  const { targetId, onTargetHandled } = useContext(SettingsSearchTargetContext);
  const isSearchTarget = id !== undefined && id === targetId;
  const targetRef = useCallback(
    (target: T | null) => {
      if (target && isSearchTarget) {
        scrollAndFocusSettingsTarget(target);
        onTargetHandled();
      }
    },
    [isSearchTarget, onTargetHandled],
  );

  return targetRef;
}

export function SettingsSearchTarget({ id, children }: { id: string; children: ReactNode }) {
  const targetRef = useSettingsSearchTarget<HTMLDivElement>(id);
  return (
    <div id={id} ref={targetRef} tabIndex={-1}>
      {children}
    </div>
  );
}

export function SettingsSection({
  title,
  icon,
  count,
  headerAction,
  headerActionWraps,
  children,
  className,
  ...sectionProps
}: ComponentPropsWithoutRef<"section"> & {
  title: string;
  icon?: ReactNode;
  /** How many it holds, beside its title. */
  count?: ReactNode;
  headerAction?: ReactNode;
  /** Allow wrapping within the header's title and action on a phone. */
  headerActionWraps?: boolean;
  children: ReactNode;
}) {
  const targetRef = useSettingsSearchTarget<HTMLElement>(sectionProps.id);

  return (
    <section
      {...sectionProps}
      ref={targetRef}
      tabIndex={sectionProps.id ? -1 : sectionProps.tabIndex}
      className={cn("flex flex-col gap-2", className)}
    >
      <div className="px-3">
        <SectionHeader
          action={headerAction}
          actionWraps={headerActionWraps}
          count={count}
          title={
            <>
              {icon}
              {title}
            </>
          }
        />
      </div>
      <div className="relative space-y-1 overflow-visible text-foreground">{children}</div>
    </section>
  );
}

/**
 * A section's rows on one card, a hairline between them: every page behind the capsule stands its
 * settings so. What is no row (a table, a chart, a grid of faces) has a card of its own instead.
 */
export function SettingsLines({ children }: { readonly children: ReactNode }) {
  return (
    <LinedContext value={true}>
      <Card>
        <List>{children}</List>
      </Card>
    </LinedContext>
  );
}

/**
 * A heading on its card's own edge and what it names: its rows on one card, or with `bare` whatever
 * stands on a card of its own (a chart, a grid of faces, a choice in pictures). Its `id` is where a
 * found setting lands.
 */
export function SettingsGroup({
  id,
  bare = false,
  // The bar over the settings explains the page (`SettingsHelp`).
  help = null,
  children,
  ...section
}: Pick<
  ComponentProps<typeof Section>,
  "title" | "mark" | "count" | "action" | "line" | "level"
> & {
  readonly id?: string | undefined;
  readonly bare?: boolean | undefined;
  /** Where the group stands on a page with no settings bar: a project's, a Mate's. */
  readonly help?: ReactNode;
  readonly children: ReactNode;
}) {
  const targetRef = useSettingsSearchTarget<HTMLElement>(id);
  return (
    <Section
      {...section}
      help={help}
      id={id}
      ref={targetRef}
      tabIndex={id === undefined ? undefined : -1}
    >
      {bare ? children : <SettingsLines>{children}</SettingsLines>}
    </Section>
  );
}

/** Whether a row stands on a card of rows, which gives it its edges and its room. */
const LinedContext = createContext(false);

export function SettingsRow({
  lead,
  title,
  description,
  status,
  resetAction,
  control,
  children,
  className,
  titleWraps,
  ...rowProps
}: Omit<ComponentPropsWithoutRef<"div">, "title"> & {
  /** A long title stands whole on a phone, over its control (`Row`'s `titleWraps`). */
  titleWraps?: boolean;
  /** Whose or what it is, before its words: a Mate's face, a person, a logo tile, 32 px. */
  lead?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  status?: ReactNode;
  resetAction?: ReactNode;
  control?: ReactNode;
  children?: ReactNode;
}) {
  const targetRef = useSettingsSearchTarget<HTMLDivElement>(rowProps.id);
  const lined = Boolean(description) || Boolean(status);
  const onCard = useContext(LinedContext);

  return (
    <div
      {...rowProps}
      ref={targetRef}
      tabIndex={rowProps.id ? -1 : rowProps.tabIndex}
      className={cn(
        onCard ? "px-2.5 py-1" : "rounded-control",
        !onCard && children ? "pb-1" : undefined,
        className,
      )}
      data-settings-row=""
    >
      <Row
        control={
          resetAction || control ? (
            <>
              {/* Before the control, in the room it has: its line's height, so showing it never
                  grows the row. */}
              {resetAction ? <span className="-my-1 flex">{resetAction}</span> : null}
              {control}
            </>
          ) : undefined
        }
        line={
          lined ? (
            <>
              {description}
              {status ? <span className="block pt-0.5 text-muted-foreground">{status}</span> : null}
            </>
          ) : undefined
        }
        fieldUnder
        lead={lead}
        lineWraps
        size={onCard ? "md" : "sm"}
        title={title}
        {...(titleWraps === undefined ? {} : { titleWraps })}
      />
      {children}
    </div>
  );
}

/**
 * Sets one thing back to its default: an arrow beside its row. Where it throws away everything
 * set at once (`whole`), the press says so in words.
 */
export function SettingResetButton({
  label,
  whole = false,
  disabled = false,
  onClick,
}: {
  label: string;
  whole?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  if (whole)
    return (
      <Button
        aria-label={`Reset ${label} to default`}
        disabled={disabled}
        onClick={onClick}
        size="sm"
        variant="ghost-muted"
      >
        Reset to default
      </Button>
    );
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={`Reset ${label} to default`}
            disabled={disabled}
            onClick={(event) => {
              event.stopPropagation();
              onClick();
            }}
          >
            <Undo2Icon />
          </Button>
        }
      />
      <TooltipPopup side="top">Reset to default</TooltipPopup>
    </Tooltip>
  );
}

/**
 * Trigger classes for the composer model/traits pickers when they sit in a
 * settings row: drop the composer's max-width so the trigger sizes to its
 * label instead.
 */
export function SettingsPageContainer({
  children,
  width = "page",
  inset = "page",
}: {
  children: ReactNode;
  width?: PageWidth;
  /** `rows` where its rows stand on no card and carry their own inset. */
  inset?: "page" | "rows";
}) {
  const navigate = useNavigate();
  const hash = useLocation({ select: (location) => location.hash });
  const targetId = hash.replace(/^#/, "") || null;
  const clearTargetHash = useCallback(() => {
    void navigate({ hash: "", replace: true, resetScroll: false, hashScrollIntoView: false });
  }, [navigate]);

  return (
    <SettingsSearchTargetProvider targetId={targetId} onTargetHandled={clearTargetHash}>
      <div
        // On a phone the desktop's 10 and 11 px notes (a count, a table's head, a sample's label)
        // are 12 px.
        className="topbar-scroll-fade scrollbar-gutter-both flex-1 overflow-y-auto [--topbar-scroll-fade-height:1.5rem] sm:[--topbar-scroll-fade-height:1.5rem] max-sm:[&_.text-2xs]:text-caption max-sm:[&_.text-3xs]:text-caption"
        data-settings-page-scroll
      >
        <Page inset={inset} width={width}>
          {children}
        </Page>
      </div>
    </SettingsSearchTargetProvider>
  );
}

export function scrollToSettingsTarget(targetId: string): boolean {
  const target = document.getElementById(targetId);
  if (!target) return false;
  scrollAndFocusSettingsTarget(target);
  return true;
}
