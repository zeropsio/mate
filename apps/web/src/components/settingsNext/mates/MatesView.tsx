import type { MateChip, MateListLine } from "@t3tools/client-runtime/data/mateStatus";
import { ChevronRightIcon, EllipsisIcon, PlusIcon } from "lucide-react";
import { Fragment, type ComponentProps, type ReactElement, type ReactNode } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Dot } from "~/components/ui/dot";
import { Failure } from "~/components/ui/failure";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "~/components/ui/menu";
import { Loading } from "~/components/ui/loading";
import { PageHeader } from "~/components/ui/page-header";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
import { Skeleton } from "~/components/ui/skeleton";
import { stopInk, WaitsOnYou } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { MateAutomatedMark } from "~/components/zerops/MateAutomatedMark";
import type { ZeropsMenuAction } from "~/components/zerops/ZeropsProjectMenu";
import { ChangeGlyph } from "~/components/zerops/board/ChangeGlyph";
import { MateFace } from "~/components/zerops/primitives/MateFace";
import { PAGE_TAB_BODY } from "~/components/zerops/project/pageLayout";
import { cn } from "~/lib/utils";

import { MateLeadCardSkeleton } from "./MateLeadCard";
import { matePageHeading, type matePageOffers } from "./mates.logic";

export type MateFaceReading = Pick<ComponentProps<typeof MateFace>, "tint" | "shape" | "state">;

export function MateRowMark({ mark }: { readonly mark: NonNullable<MateListLine["mark"]> }) {
  if (mark.kind === "dot") {
    return mark.tone === "neutral" ? <Dot hollow size="sm" /> : <Dot size="sm" tone={mark.tone} />;
  }
  const glyph = (
    <ChangeGlyph
      state={mark.dropped ? "dropped" : mark.stop === 3 || mark.stop === 4 ? "merged" : "open"}
      className={cn(
        "size-3.5",
        mark.stop === null ? "text-muted-foreground" : stopInk(mark.stop, mark.tone),
      )}
    />
  );
  return mark.waits ? <WaitsOnYou>{glyph}</WaitsOnYou> : glyph;
}

/**
 * A Mate in the Mates list: its face, its name with whether it can work beside it, and under the
 * name whose it is and its version.
 */
export function SettingsMateRow({
  name,
  face,
  state,
  meta,
  automated = false,
  render,
}: {
  readonly name: string;
  readonly face: MateFaceReading;
  readonly state: MateListLine;
  /** Owner · version (`settingsMateRowReading`). */
  readonly meta?: string | undefined;
  /** An automated Mate carries its mark after the name, as on its Overview card. */
  readonly automated?: boolean | undefined;
  readonly render?: ReactElement | undefined;
}) {
  const hasMeta = meta !== undefined;
  return (
    <Row
      columns
      render={render}
      pressable={render !== undefined}
      className="h-14 grid-rows-2 items-center"
      data-slot="settings-mate-row"
    >
      <span className="col-start-1 row-span-2 row-start-1">
        <MateFace {...face} size={32} />
      </span>
      <span
        className={cn(
          "col-start-2 row-start-1 flex min-w-0 items-center gap-2",
          !hasMeta && "row-span-2",
        )}
      >
        <Text variant="heading" truncate className="max-w-1/2 shrink-0">
          {name}
        </Text>
        {automated && <MateAutomatedMark />}
        <Text
          variant="remark"
          className="flex min-w-0 items-center gap-1.5"
          data-slot="settings-mate-state"
        >
          {state.mark && <MateRowMark mark={state.mark} />}
          <span className="truncate">{state.text}</span>
        </Text>
      </span>
      {hasMeta && (
        <Text
          variant="remark"
          truncate
          className="col-start-2 row-start-2"
          data-slot="settings-mate-meta"
        >
          {meta}
        </Text>
      )}
      {render && (
        <ChevronRightIcon
          aria-hidden="true"
          className="col-start-3 row-span-2 row-start-1 size-4 text-muted-foreground"
        />
      )}
    </Row>
  );
}

export function MateRows({
  variant,
  children,
}: {
  /** `slot` while the project has no Mate yet. */
  readonly variant?: "slot" | undefined;
  readonly children: ReactNode;
}) {
  return (
    <Card variant={variant} size="rows">
      <div className="grid min-w-0 grid-cols-[2rem_minmax(0,1fr)_1rem] gap-x-3 [--row-pad-x:--spacing(2.5)] [--row-pad-y:--spacing(2)]">
        {children}
      </div>
    </Card>
  );
}

export function MateSettingRow({
  title,
  line,
  render,
}: {
  readonly title: string;
  readonly line?: ReactNode;
  readonly render?: ReactElement | undefined;
}) {
  return (
    <Row
      size="sm"
      title={<Text variant="heading">{title}</Text>}
      line={line}
      lineWraps={render === undefined}
      {...(render && {
        holdLine: true,
        render,
        pressable: true,
        controlStays: true,
        control: <ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />,
      })}
    />
  );
}

export function MateSettingsSection({
  title,
  action,
  line,
  children,
}: {
  readonly title: string;
  readonly action?: ReactNode;
  readonly line?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <Section title={title} action={action} actionWraps line={line}>
      <Card size="rows">{children}</Card>
    </Section>
  );
}

export type MatesViewProps =
  | {
      readonly kind: "list";
      readonly rows: ReadonlyArray<ReactNode>;
      readonly add?: ReactNode;
      /** How every Mate's drafts start, under the list (`MatesDraftRule`). */
      readonly drafts?: ReactNode;
    }
  | { readonly kind: "loading"; readonly add?: ReactNode }
  | {
      readonly kind: "failure";
      readonly cause: string;
      readonly add?: ReactNode;
      readonly retry?: (() => void) | undefined;
    }
  | { readonly kind: "mate-loading" }
  | {
      readonly kind: "mate-unavailable";
      readonly title: string;
      readonly line?: string | undefined;
      readonly cause?: string | undefined;
    }
  | {
      readonly kind: "detail";
      readonly name: string;
      readonly face: MateFaceReading;
      readonly chip: MateChip;
      readonly owner?: string | undefined;
      readonly readOnly?: boolean;
      readonly automated?: boolean;
      readonly openConversation?: (() => void) | undefined;
      readonly power?:
        | { readonly label: "Start" | "Restart…"; readonly onSelect: (() => void) | undefined }
        | undefined;
      readonly offers?: MateMenuOffers;
      /** HQ offers a stopped operation's End and Continue; the lead card holds them. */
      readonly recovering?: boolean;
      readonly trouble?: string | null | undefined;
      readonly children?: ReactNode;
      readonly dialogs?: ReactNode;
    };

/**
 * The Mates tab's list stands under the tab without a heading of its own: the selected tab names
 * it. Add a Mate… is the list's last row, there while the list reads and when it cannot be read.
 */
export function MatesView(props: MatesViewProps) {
  if (props.kind === "loading" || props.kind === "failure") {
    return (
      <div className={PAGE_TAB_BODY} data-slot="settings-mates-list">
        {props.kind === "loading" ? (
          <Loading shape="rows" label="Reading Mates" />
        ) : (
          <Failure
            size="line"
            cause={props.cause}
            action={props.retry && <InlineButton onClick={props.retry}>Try again</InlineButton>}
          />
        )}
        {props.add && <MateRows>{props.add}</MateRows>}
      </div>
    );
  }
  if (props.kind === "list") {
    return (
      <div className={PAGE_TAB_BODY} data-slot="settings-mates-list">
        {props.rows.length === 0 ? (
          <MateRows variant="slot">
            <span className="col-span-full">
              <MateSettingRow
                title="No Mates yet"
                line="A Mate works in its own workspace and shows you drafts"
              />
            </span>
            {props.add}
          </MateRows>
        ) : (
          <MateRows>
            {props.rows}
            {props.add}
          </MateRows>
        )}
        {props.drafts}
      </div>
    );
  }
  if (props.kind === "mate-loading") {
    return (
      <div className={PAGE_TAB_BODY}>
        <PageHeader
          aria-busy="true"
          stackActionsOnPhone
          lead={<Skeleton className="size-10" shape="pill" />}
          title={<Skeleton className="block h-4 w-24" />}
          line={
            <span className="flex h-5 items-center">
              <Skeleton className="h-3 w-16" />
            </span>
          }
          actions={<Skeleton className="h-7 w-66" />}
        />
        <MateLeadCardSkeleton />
      </div>
    );
  }
  if (props.kind === "mate-unavailable") {
    return (
      <div className={PAGE_TAB_BODY}>
        <PageHeader title={props.title} line={props.line} placeholder />
        {props.cause && <Failure size="line" cause={props.cause} />}
      </div>
    );
  }
  const { chip, power, openConversation } = props;
  const head = matePageHeading(
    chip,
    props.automated || props.owner === undefined
      ? undefined
      : { called: props.owner, name: props.name },
    props.readOnly === true,
    props.recovering === true,
  );
  return (
    <div className={PAGE_TAB_BODY}>
      <PageHeader
        stackActionsOnPhone
        lead={<MateFace {...props.face} size={40} />}
        title={props.name}
        tag={props.automated && <MateAutomatedMark />}
        line={
          <span className="flex min-w-0 items-center gap-1.5">
            {head.mark === "neutral" ? <Dot hollow /> : head.mark && <Dot tone={head.mark} />}
            <span className="truncate">{head.line}</span>
          </span>
        }
        actions={
          <>
            <Button
              size="sm"
              variant={head.primary === "conversation" ? "primary" : "secondary"}
              disabled={openConversation === undefined}
              onClick={openConversation}
            >
              Open conversation
            </Button>
            {power !== undefined && (
              <Button
                className="w-21"
                size="sm"
                variant={head.primary === "power" ? "primary" : "secondary"}
                disabled={chip.powerDisabled === true || power.onSelect === undefined}
                onClick={power.onSelect}
              >
                {power.label}
              </Button>
            )}
            <MatePageMenu name={props.name} offers={props.offers} />
          </>
        }
      />
      {props.trouble && <Failure size="line" cause={props.trouble} />}
      {props.children}
      {props.dialogs}
    </div>
  );
}

type MateMenuOffers = Partial<
  Pick<
    ReturnType<typeof matePageOffers<ZeropsMenuAction>>,
    "rename" | "face" | "stop" | "handOver" | "move" | "delete"
  >
> & { readonly mute?: ZeropsMenuAction | undefined };

function MatePageMenu({
  name,
  offers,
}: {
  readonly name: string;
  readonly offers: MateMenuOffers | undefined;
}) {
  const { rename, face, mute, stop, handOver, move, delete: remove } = offers ?? {};
  const identity = [
    rename && { ...rename, label: "Rename…" },
    face && { ...face, label: "Change face…" },
    mute,
  ];
  const lifecycle = [
    stop && { ...stop, label: "Stop…" },
    handOver && { ...handOver, label: "Hand over…" },
    move && { ...move, label: "Move to another project…" },
  ];
  const groups = [
    { id: "identity", actions: identity },
    { id: "lifecycle", actions: lifecycle },
    { id: "delete", actions: [remove && { ...remove, label: "Delete…" }] },
  ].filter(({ actions }) => actions.some(Boolean));
  const trigger = <Button size="icon-sm" variant="secondary" aria-label={`Actions for ${name}`} />;
  const icon = <EllipsisIcon aria-hidden="true" />;
  if (groups.length === 0) {
    return (
      <Button size="icon-sm" variant="secondary" aria-label={`Actions for ${name}`} disabled>
        {icon}
      </Button>
    );
  }
  return (
    <Menu>
      <MenuTrigger render={trigger}>{icon}</MenuTrigger>
      <MenuPopup align="end">
        {groups.map(({ id, actions }, index) => (
          <Fragment key={id}>
            {index > 0 && <MenuSeparator />}
            {actions.map(
              (action) =>
                action && (
                  <MenuItem
                    key={action.id}
                    variant={action.variant ?? "default"}
                    onClick={action.onSelect}
                  >
                    {action.label}
                  </MenuItem>
                ),
            )}
          </Fragment>
        ))}
      </MenuPopup>
    </Menu>
  );
}

/** Add a Mate… as the Mates list's last row, one quiet line under the Mates (`MateRows`). */
export function AddMateRow({ onSelect }: { readonly onSelect: () => void }) {
  return (
    <Row
      columns
      render={<button type="button" onClick={onSelect} />}
      pressable
      className="h-11 items-center"
      data-slot="settings-mate-add"
    >
      <span className="col-start-1 flex justify-center">
        <PlusIcon aria-hidden="true" className="size-4 text-primary" />
      </span>
      <Text variant="heading" truncate className="col-start-2">
        Add a Mate…
      </Text>
    </Row>
  );
}
