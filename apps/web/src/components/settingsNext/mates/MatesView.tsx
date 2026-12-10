import { ChevronLeftIcon, ChevronRightIcon, EllipsisIcon, PlusIcon } from "lucide-react";
import type { ComponentProps, ReactElement, ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Failure } from "~/components/ui/failure";
import { List } from "~/components/ui/list";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
} from "~/components/ui/menu";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import { Section, SectionHeader } from "~/components/ui/section";
import { Text } from "~/components/ui/text";
import type { ZeropsMenuAction } from "~/components/zerops/ZeropsProjectMenu";
import { MateFace } from "~/components/zerops/primitives/MateFace";
import { PAGE_TAB_BODY } from "~/components/zerops/project/pageLayout";

import {
  automatedMateKeyLine,
  settingsMateRowChip,
  settingsMateRowLine,
  type AutomatedMateKey,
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

export function AutomatedMateKeyLine(automatedKey: AutomatedMateKey) {
  return automatedMateKeyLine(automatedKey);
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
  | { readonly kind: "failure"; readonly cause: string; readonly back?: ReactNode }
  | {
      readonly kind: "detail";
      readonly back: ReactNode;
      readonly name: string;
      readonly face: MateFaceReading;
      readonly chip: MateChip;
      readonly line?: string | undefined;
      readonly actions?: ReactNode;
      readonly menu?: ReactNode;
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
        {props.back}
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
  return (
    <div className={PAGE_TAB_BODY}>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
        {props.back}
        <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <MateFace {...props.face} size={64} />
            <SectionHeader
              className="min-w-0"
              title={<span className="min-w-0 break-words text-emphasis">{props.name}</span>}
              count={<Badge tone={props.chip.tone}>{props.chip.label}</Badge>}
              line={props.line}
            />
          </div>
          {props.menu && <div className="order-1">{props.menu}</div>}
          {props.actions && (
            <div className="flex flex-wrap items-center gap-2 max-sm:order-2 max-sm:w-full">
              {props.actions}
            </div>
          )}
        </div>
        {props.trouble && <Failure size="line" cause={props.trouble} />}
      </div>
      {props.children}
      {props.dialogs}
    </div>
  );
}

export function MatesBack({ render }: { readonly render: ReactElement }) {
  return (
    <Button className="justify-self-start" variant="ghost-muted" size="xs" render={render}>
      <ChevronLeftIcon aria-hidden="true" /> Mates
    </Button>
  );
}

type MateMenuOffers = Pick<
  ReturnType<typeof matePageOffers<ZeropsMenuAction>>,
  "rename" | "face" | "recovery" | "move" | "delete"
>;

export function MatePageMenu({
  name,
  offers,
}: {
  readonly name: string;
  readonly offers: MateMenuOffers;
}) {
  const { rename, face, recovery, move, delete: remove } = offers;
  if (!rename && !face && !move && !remove && recovery.length === 0) return null;
  return (
    <Menu>
      <MenuTrigger
        render={<Button size="icon-sm" variant="secondary" aria-label={`Actions for ${name}`} />}
      >
        <EllipsisIcon aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align="end">
        {(rename || face) && (
          <MenuSub>
            <MenuSubTrigger>Change name and face</MenuSubTrigger>
            <MenuSubPopup>
              {rename && <MenuItem onClick={rename.onSelect}>{rename.label}</MenuItem>}
              {face && <MenuItem onClick={face.onSelect}>{face.label}</MenuItem>}
            </MenuSubPopup>
          </MenuSub>
        )}
        {move && <MenuItem onClick={move.onSelect}>Move to another project</MenuItem>}
        {recovery.map((action) => (
          <MenuItem key={action.id} variant={action.variant ?? "default"} onClick={action.onSelect}>
            {action.label}
          </MenuItem>
        ))}
        {remove && (
          <>
            {(rename || face || move || recovery.length > 0) && <MenuSeparator />}
            <MenuItem variant="destructive" onClick={remove.onSelect}>
              Delete…
            </MenuItem>
          </>
        )}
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
