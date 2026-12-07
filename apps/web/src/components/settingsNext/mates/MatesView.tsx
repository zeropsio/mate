import { ChevronRightIcon, EllipsisIcon, PlusIcon } from "lucide-react";
import { Fragment, type ComponentProps, type ReactElement, type ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Dot } from "~/components/ui/dot";
import { Failure } from "~/components/ui/failure";
import { List } from "~/components/ui/list";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "~/components/ui/menu";
import { Loading } from "~/components/ui/loading";
import { PageHeader } from "~/components/ui/page-header";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
import { Skeleton } from "~/components/ui/skeleton";
import { Text } from "~/components/ui/text";
import { MateAutomatedMark } from "~/components/zerops/MateAutomatedMark";
import type { ZeropsMenuAction } from "~/components/zerops/ZeropsProjectMenu";
import { MateFace } from "~/components/zerops/primitives/MateFace";
import { PAGE_TAB_BODY } from "~/components/zerops/project/pageLayout";

import {
  matePageHeading,
  settingsMateRowChip,
  settingsMateRowLine,
  type MateChip,
  type matePageOffers,
  type SettingsMateRowFacts,
} from "./mates.logic";

export type MateFaceReading = Pick<ComponentProps<typeof MateFace>, "tint" | "shape" | "state">;

export function SettingsMateRow({
  name,
  face,
  chip,
  automated = false,
  line,
  time,
  render,
}: {
  readonly name: string;
  readonly face: MateFaceReading;
  readonly chip: MateChip;
  readonly automated?: boolean;
  readonly line?: string | SettingsMateRowFacts | undefined;
  readonly time?: string | undefined;
  readonly render: ReactElement;
}) {
  const visibleChip = settingsMateRowChip(chip, automated);
  const rowLine = typeof line === "object" ? settingsMateRowLine(chip, line) : line;
  return (
    <Row
      size="lg"
      render={render}
      pressable
      lead={<MateFace {...face} size={32} />}
      title={
        <Text className="break-words" variant="heading">
          {name}
        </Text>
      }
      badges={visibleChip && <Badge tone={visibleChip.tone}>{visibleChip.label}</Badge>}
      line={
        typeof rowLine === "object" ? (
          <>
            {rowLine.beforeAgents && `${rowLine.beforeAgents} · `}
            <Loading className="inline-block align-middle" label="Reading agents" shape="line" />
            {rowLine.version && ` · ${rowLine.version}`}
          </>
        ) : (
          rowLine
        )
      }
      lineWraps
      meta={
        <span className="flex items-center gap-2 sm:gap-4">
          {time && <Text variant="meta">{time}</Text>}
          <ChevronRightIcon aria-hidden="true" className="size-4" />
        </span>
      }
    />
  );
}

export function MateSettingRow({
  title,
  line,
  link,
  control,
}: {
  readonly title: string;
  readonly line?: ReactNode;
  readonly link?: ReactElement | undefined;
  readonly control?: ReactNode;
}) {
  return (
    <Row
      size="sm"
      title={<Text variant="heading">{title}</Text>}
      line={line}
      lineWraps
      control={control}
      {...(link && {
        render: link,
        pressable: true,
        meta: <ChevronRightIcon aria-hidden="true" className="size-4" />,
      })}
    />
  );
}

export function MateSettingsSection({
  title,
  action,
  children,
}: {
  readonly title: string;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <Section title={title} action={action} actionWraps>
      <Card size="rows">
        <List>{children}</List>
      </Card>
    </Section>
  );
}

export type MatesViewProps =
  | {
      readonly kind: "list";
      readonly count: number;
      readonly rows: ReactNode;
      readonly add?: ReactNode;
      readonly automated?: ReactNode;
    }
  | { readonly kind: "loading" }
  | { readonly kind: "failure"; readonly cause: string }
  | { readonly kind: "mate-loading"; readonly trail: ReactNode }
  | {
      readonly kind: "mate-unavailable";
      readonly trail: ReactNode;
      readonly title: string;
      readonly line?: string | undefined;
      readonly cause?: string | undefined;
    }
  | {
      readonly kind: "detail";
      readonly trail: ReactNode;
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
      readonly recovery?: ReadonlyArray<ZeropsMenuAction>;
      readonly operationLine?: string | undefined;
      readonly trouble?: string | null | undefined;
      readonly children?: ReactNode;
      readonly dialogs?: ReactNode;
    };

export function MatesView(props: MatesViewProps) {
  if (props.kind === "loading") {
    return (
      <Section title="Mates">
        <Loading shape="rows" label="Reading Mates" />
      </Section>
    );
  }
  if (props.kind === "failure") {
    return (
      <Section title="Mates">
        <Failure size="line" cause={props.cause} />
      </Section>
    );
  }
  if (props.kind === "list") {
    return (
      <div className={PAGE_TAB_BODY}>
        <Section title="Mates" count={props.count} action={props.add} actionWraps>
          {props.count === 0 ? (
            <Card variant="slot" size="rows">
              <MateSettingRow title="No Mates in this project yet." />
            </Card>
          ) : (
            <Card size="rows">
              <List>{props.rows}</List>
            </Card>
          )}
        </Section>
        {props.automated}
      </div>
    );
  }
  if (props.kind === "mate-loading") {
    return (
      <PageHeader
        aria-busy="true"
        trail={props.trail}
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
    );
  }
  if (props.kind === "mate-unavailable") {
    return (
      <div className={PAGE_TAB_BODY}>
        <PageHeader trail={props.trail} title={props.title} line={props.line} placeholder />
        {props.cause && <Failure size="line" cause={props.cause} />}
      </div>
    );
  }
  const { chip, power, openConversation, operationLine, recovery } = props;
  const head = matePageHeading(
    chip,
    props.automated ? undefined : props.owner,
    props.readOnly === true,
  );
  return (
    <div className={PAGE_TAB_BODY}>
      <PageHeader
        trail={props.trail}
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
      {(operationLine || (recovery?.length ?? 0) > 0) && (
        <div className="flex flex-wrap items-center gap-2">
          {operationLine && <Text variant="meta">{operationLine}</Text>}
          {recovery?.map((action) => (
            <Button key={action.id} size="sm" variant="secondary" onClick={action.onSelect}>
              {action.label}
            </Button>
          ))}
        </div>
      )}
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

export function AddMateButton({ onSelect }: { readonly onSelect: () => void }) {
  return (
    <Button size="sm" variant="secondary" onClick={onSelect}>
      <PlusIcon aria-hidden="true" /> Add a Mate
    </Button>
  );
}
