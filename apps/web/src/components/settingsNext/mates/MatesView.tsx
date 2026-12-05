import { ChevronLeftIcon, ChevronRightIcon, ExternalLinkIcon } from "lucide-react";
import { Fragment, type ComponentProps, type ReactElement, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Failure } from "~/components/ui/failure";
import { List } from "~/components/ui/list";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import { Section, SectionHeader } from "~/components/ui/section";
import { MateFace } from "~/components/zerops/primitives/MateFace";

export type MateFaceReading = Pick<ComponentProps<typeof MateFace>, "tint" | "shape" | "state">;

export function SettingsMateRow({
  name,
  face,
  line,
  attention,
  render,
}: {
  readonly name: string;
  readonly face: MateFaceReading;
  readonly line?: string | undefined;
  readonly attention?: boolean | undefined;
  readonly render: ReactElement;
}) {
  return (
    <Row
      size="md"
      render={render}
      pressable
      lead={<MateFace {...face} size={32} />}
      title={attention ? <span className="text-status-attention-text">{name}</span> : name}
      line={line}
      lineWraps
      meta={<ChevronRightIcon aria-hidden="true" className="size-4" />}
    />
  );
}

export type ConfigurationRow = {
  readonly title: string;
  readonly line?: string | undefined;
  readonly destructive?: boolean | undefined;
  readonly control?: ReactNode;
  readonly link?: ReactElement | undefined;
  readonly element?: ReactElement | undefined;
};

export type ConfigurationSection = {
  readonly id: string;
  readonly title: string;
  readonly rows: ReadonlyArray<ConfigurationRow>;
};

export type MatesViewProps =
  | {
      readonly kind: "list";
      readonly rows: ReactNode;
      readonly doorway: ReactNode;
      readonly message?: string | undefined;
    }
  | { readonly kind: "loading" }
  | { readonly kind: "failure"; readonly cause: string; readonly back?: ReactNode }
  | {
      readonly kind: "detail";
      readonly back: ReactNode;
      readonly name: string;
      readonly face: MateFaceReading;
      readonly line?: string | undefined;
      readonly lifecycle?: ReactNode;
      readonly trouble?: string | null | undefined;
      readonly sections: ReadonlyArray<ConfigurationSection>;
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
      <Section title="Mates">
        <Card variant="flat" size="rows">
          <List>
            {props.message && <Row title={props.message} />}
            {props.rows}
            {props.doorway}
          </List>
        </Card>
      </Section>
    );
  }
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="flex min-w-0 flex-col items-start gap-3">
        {props.back}
        <div className="flex min-w-0 items-center gap-3">
          <MateFace {...props.face} size={64} />
          <SectionHeader title={props.name} line={props.line} />
        </div>
        {props.lifecycle != null && (
          <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:[&>*]:flex-1">
            {props.lifecycle}
          </div>
        )}
        {props.trouble && <Failure size="line" cause={props.trouble} />}
      </div>
      {props.sections.map((section) => (
        <Section key={section.id} title={section.title} level={3}>
          <Card variant="flat" size="rows">
            <List>
              {section.rows.map((row) =>
                row.element === undefined ? (
                  <Row
                    key={row.title}
                    title={
                      row.destructive ? (
                        <span className="text-destructive-foreground">{row.title}</span>
                      ) : (
                        row.title
                      )
                    }
                    line={row.line}
                    lineWraps
                    control={row.control}
                    {...(row.link === undefined
                      ? {}
                      : {
                          render: row.link,
                          pressable: true,
                          meta: <ChevronRightIcon aria-hidden="true" className="size-4" />,
                        })}
                  />
                ) : (
                  <Fragment key={row.title}>{row.element}</Fragment>
                ),
              )}
            </List>
          </Card>
        </Section>
      ))}
      {props.dialogs}
    </div>
  );
}

export function MatesBack({ render }: { readonly render: ReactElement }) {
  return (
    <Button variant="ghost" size="sm" render={render}>
      <ChevronLeftIcon aria-hidden="true" /> Mates
    </Button>
  );
}

export function MatePlatformButton({ href }: { readonly href: string }) {
  return (
    <Button
      size="sm"
      variant="secondary"
      render={<a href={href} target="_blank" rel="noreferrer" />}
    >
      Open <ExternalLinkIcon aria-hidden="true" />
    </Button>
  );
}

export function MateDoor({
  label,
  onSelect,
  why,
}: {
  readonly label: string;
  readonly onSelect: () => void;
  readonly why?: string | undefined;
}) {
  return (
    <Row
      title={label}
      line={why}
      lineWraps
      control={
        <Button
          size="sm"
          variant="secondary"
          disabled={why !== undefined}
          onClick={onSelect}
          aria-label={label}
        >
          Add
        </Button>
      }
    />
  );
}
