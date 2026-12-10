import type { ProjectStep } from "@t3tools/client-runtime/data/projections/place";
import type { RepositoryLinesRead } from "@t3tools/client-runtime/data/projections/project";
import { Link } from "@tanstack/react-router";
import { ClipboardListIcon, GitPullRequestIcon, RocketIcon } from "lucide-react";
import type { ComponentProps, ReactElement, ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { ChartAxis } from "~/components/ui/chart";
import { List } from "~/components/ui/list";
import { Loading } from "~/components/ui/loading";
import { MoneyFigure, MoneyRow } from "~/components/ui/money";
import { RealName } from "~/components/ui/real-name";
import { Row } from "~/components/ui/row";
import { PageLink, Section } from "~/components/ui/section";
import { Skeleton } from "~/components/ui/skeleton";
import { StatusMark } from "~/components/ui/status-mark";
import { StepCard } from "~/components/ui/step-card";
import { Text } from "~/components/ui/text";
import { PAGE_TAB_BODY } from "~/components/zerops/project/pageLayout";
import { MateCardStandIn, MateGrid } from "~/components/zerops/primitives/MateCard";
import { PersonAvatarStack } from "~/components/zerops/primitives/PersonAvatar";
import { SpendBars } from "~/components/zerops/projects/ProjectSpend";
import { cn } from "~/lib/utils";

import { RepositoryWords } from "../code/RepositoryWords";

export function OverviewStandInRow({ lead = false }: { readonly lead?: boolean }) {
  return (
    <Row
      lead={lead ? <Skeleton className="size-4" shape="pill" surface="card" /> : undefined}
      line={<Skeleton className="h-2.5 w-36 max-w-full" surface="card" />}
      size="sm"
      title={<Skeleton className="h-3 w-24" surface="card" />}
    />
  );
}

/** The Overview shows six Mates; past that, five and the door to the rest. */
export const OVERVIEW_MATES = 6;

const STEP_ICONS = {
  release: RocketIcon,
  ready: GitPullRequestIcon,
  board: ClipboardListIcon,
} as const;

/** The Mates block: its cards in the menu's order, or why there are none to show. */
export type OverviewMates =
  | {
      readonly kind: "reading";
      /** The Mates the project is known to have while their cards are read. */
      readonly count?: number | undefined;
    }
  | {
      readonly kind: "cards";
      /** Every Mate's card; the view shows six, or five and the door to the rest. */
      readonly cards: ReadonlyArray<ReactElement>;
      readonly whoseTogether: string | undefined;
      /** `Add a Mate`, where the project has none and it is offered. */
      readonly add: ReactNode;
    };

/** The Access card: who reaches the project, a face for each, grants, who merges. */
export type OverviewAccess =
  | { readonly kind: "reading" }
  | { readonly kind: "unavailable"; readonly line: string }
  | {
      readonly kind: "people";
      readonly people: number;
      readonly faces: ReadonlyArray<{
        readonly key: string;
        readonly name: string;
        readonly avatarUrl: string | null;
      }>;
      readonly granted: number;
      /** Who merges and releases; none while HQ has not said. */
      readonly merging: string | undefined;
    };

/** The Spend card: absent where billing hides the cost, never `$0`. */
export type OverviewSpend =
  | { readonly kind: "reading" }
  | { readonly kind: "hidden" }
  | {
      readonly kind: "spent";
      readonly series: ComponentProps<typeof SpendBars>["series"];
      readonly parts: {
        readonly production: number;
        readonly stages: number;
        readonly mates: number;
      };
    };

/** A tab of the project's page a block's door opens. */
export type OverviewTab = "mates" | "access" | "code";

/** The project page's own tab, as a block's `Open ›` links to it. */
export function overviewTabLink(groupId: string) {
  return (tab: OverviewTab) => (
    <Link params={{ groupId }} search={{ tab }} to="/group/$groupId/settings" />
  );
}

/**
 * The project's Overview, a view of answers: the one next step, then Places, Mates as cards,
 * Access and Spend side by side from the Overview's `@2xl`, then Code. Each block has one door,
 * its `Open ›`.
 */
export function Overview({
  open,
  step,
  stepLink,
  onStep,
  setups,
  places,
  mates,
  access,
  spend,
  code,
  held = false,
}: {
  /** The link a block's door opens its tab with (`overviewTabLink`). */
  readonly open: (tab: OverviewTab) => ReactElement;
  /**
   * The next step (`projectStep`); `held` while what decides it is read, drawn as a stand-in of its
   * card so the step that lands moves nothing below it; none where nothing waits.
   */
  readonly step: ProjectStep | "held" | undefined;
  /** Its press: the link its button renders as (`stepLink`), or what pressing it runs. */
  readonly stepLink?: ReactElement | undefined;
  readonly onStep?: ((from: HTMLElement) => void) | undefined;
  /** The project's own environment setups, running or failed (`EnvironmentSetupCards`). */
  readonly setups: ReactNode;
  readonly places: ReactNode;
  readonly mates: OverviewMates;
  readonly access: OverviewAccess;
  readonly spend: OverviewSpend;
  /** `repositoryLines`. */
  readonly code: RepositoryLinesRead;
  /**
   * Whether what the page's top stands on (the step, Places with Dev's Drafts, the Mates) is still
   * read. The page then stands as one stand-in and draws its blocks together when they land: a
   * block drawn early grows by what lands later and pushes every block below it down.
   */
  readonly held?: boolean;
}) {
  if (held)
    return (
      <div className={PAGE_TAB_BODY} data-zerops-surface="project-overview">
        {setups}
        <Loading label="Overview" shape="page" />
      </div>
    );
  return (
    <div
      className={cn(PAGE_TAB_BODY, "@container/overview")}
      data-zerops-surface="project-overview"
    >
      {step === undefined ? null : step === "held" ? (
        <StepStandIn />
      ) : (
        <StepCard
          action={
            <Button
              onClick={onStep === undefined ? undefined : (event) => onStep(event.currentTarget)}
              render={stepLink}
              size="sm"
            >
              {step.action}
            </Button>
          }
          failing={step.kind === "failing"}
          icon={step.kind === "failing" ? undefined : STEP_ICONS[step.kind]}
          title={step.title}
          why={step.line}
        />
      )}
      {setups}
      {places}
      <OverviewMatesBlock mates={mates} open={open} />
      <div
        className={cn(PAGE_TAB_BODY, "items-start @2xl/overview:grid-cols-2 @2xl/overview:gap-4")}
      >
        <Section open={open("access")} title="Access">
          <AccessCard access={access} />
        </Section>
        {spend.kind === "hidden" ? null : (
          <Section title="Spend">
            <SpendCard spend={spend} />
          </Section>
        )}
      </div>
      <Section line={code.together} open={open("code")} title="Code">
        <CodeCard code={code} />
      </Section>
    </div>
  );
}

/** The step's card while it is held: its icon, title, why and press as stand-ins, at its height. */
function StepStandIn() {
  return (
    <Loading label="Next step">
      <StepCard
        action={<Skeleton className="h-8 w-28" surface="card" />}
        icon={StepStandInIcon}
        title={<Skeleton className="h-[1lh] w-48 max-w-full" surface="card" />}
        why={<Skeleton className="h-[1lh] w-72 max-w-full" surface="card" />}
      />
    </Loading>
  );
}

function StepStandInIcon({ className }: { readonly className?: string }) {
  return <Skeleton className={className} shape="pill" surface="card" />;
}

function OverviewMatesBlock({
  mates,
  open,
}: {
  readonly mates: OverviewMates;
  readonly open: (tab: OverviewTab) => ReactElement;
}) {
  if (mates.kind !== "cards")
    return (
      <Section open={open("mates")} title="Mates">
        <Loading label="Mates" shape="rows">
          <MateGrid>
            {Array.from(
              { length: Math.min(OVERVIEW_MATES, Math.max(1, mates.count ?? 1)) },
              (_, index) => (
                <MateCardStandIn key={index} />
              ),
            )}
          </MateGrid>
        </Loading>
      </Section>
    );
  const { cards } = mates;
  const shown = cards.length > OVERVIEW_MATES ? cards.slice(0, OVERVIEW_MATES - 1) : cards;
  const more = cards.length - shown.length;
  return (
    <Section line={mates.whoseTogether} open={open("mates")} title="Mates">
      <MateGrid>
        {shown}
        {more === 0 ? null : (
          <li className="grid content-center justify-items-start rounded-card px-4 py-3">
            <PageLink render={open("mates")}>{more} more Mates</PageLink>
          </li>
        )}
        {cards.length === 0 ? mates.add : null}
      </MateGrid>
    </Section>
  );
}

function AccessCard({ access }: { readonly access: OverviewAccess }) {
  if (access.kind !== "people")
    return (
      <Card className="min-w-0" size="md">
        {access.kind === "reading" ? (
          // The card's shape with stand-ins: faces, its two lines and who merges, at its height.
          <Loading label="People" shape="rows">
            <div className="grid gap-3">
              <div className="flex min-w-0 items-center gap-x-3">
                <Skeleton className="h-7 w-16" shape="pill" surface="card" />
                <div className="grid gap-1.5">
                  <Skeleton className="h-3.5 w-28" surface="card" />
                  <Skeleton className="h-3 w-40 max-w-full" surface="card" />
                </div>
              </div>
              <div className="border-t border-border pt-2">
                <Skeleton className="h-3 w-56 max-w-full" surface="card" />
              </div>
            </div>
          </Loading>
        ) : (
          <Text render={<p />} variant="description">
            {access.line}
          </Text>
        )}
      </Card>
    );
  return (
    <Card className="min-w-0" size="md">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        {access.faces.length === 0 ? null : <PersonAvatarStack people={access.faces} shown={4} />}
        <div className="min-w-0">
          <Text render={<p />} variant="heading">
            {access.people} with access
          </Text>
          <Text render={<p />} variant="note">
            {access.granted === 0
              ? "All by their role · no grants"
              : `${access.granted} by a grant`}
          </Text>
        </div>
      </div>
      {access.merging === undefined ? null : (
        <Text className="border-t border-border pt-2" render={<p />} variant="note">
          {access.merging}
        </Text>
      )}
    </Card>
  );
}

const SPEND_BARS = {
  bar: "w-[calc(100%-5px)]",
  slot: null,
  radius: "rounded-t-mark",
  height: 48,
} as const;

function SpendCard({ spend }: { readonly spend: Exclude<OverviewSpend, { kind: "hidden" }> }) {
  if (spend.kind === "reading")
    return (
      <Card className="min-w-0" size="md">
        {/* The card's shape with stand-ins: its figure, its bars over their axis and its three parts. */}
        <Loading label="Spend" shape="rows">
          <div className="grid gap-3">
            <Skeleton className="h-7 w-28" surface="card" />
            <div className="grid gap-1.5">
              <Skeleton className="h-12 w-full" surface="card" />
              <Skeleton className="h-3 w-full" still surface="card" />
            </div>
            <div className="grid grid-cols-3 gap-x-4">
              {["production", "stages", "mates"].map((part) => (
                <div className="grid gap-1.5" key={part}>
                  <Skeleton className="h-3 w-14" surface="card" />
                  <Skeleton className="h-4 w-12" surface="card" />
                </div>
              ))}
            </div>
          </div>
        </Loading>
      </Card>
    );
  const { series, parts } = spend;
  if (series.totalUsd === 0)
    return (
      <Card className="min-w-0" size="md">
        <Text render={<p />} variant="description">
          Nothing spent yet
        </Text>
      </Card>
    );
  return (
    <Card className="min-w-0" size="md">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <MoneyFigure usd={series.totalUsd} />
        <Text variant="meta">last 30 days</Text>
      </div>
      <div className="grid gap-1.5">
        <SpendBars geometry={SPEND_BARS} series={series} />
        <ChartAxis labels={["30 days ago", "Today"]} />
      </div>
      <dl className="m-0 grid grid-cols-3 gap-x-4">
        {(
          [
            ["Production", parts.production],
            ["Stages", parts.stages],
            ["Mates", parts.mates],
          ] as const
        ).map(([label, usd]) => (
          <div className="grid min-w-0 gap-0.5" key={label}>
            <Text render={<dt />} variant="meta">
              {label}
            </Text>
            <dd className="m-0">
              <MoneyRow usd={usd} />
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

function CodeCard({ code }: { readonly code: RepositoryLinesRead }) {
  if (code.read === "reading")
    return (
      <Loading label="Repositories" shape="rows">
        <Card size="rows">
          <OverviewStandInRow />
        </Card>
      </Loading>
    );
  if (code.lines.length === 0)
    return (
      <Card size="sm">
        <Text render={<p />} variant="description">
          No code repository yet. A Mate creates it with its first change.
        </Text>
      </Card>
    );
  return (
    <Card data-zerops-surface="overview-code" size="rows">
      <List className="grid divide-y divide-border" render={<ul />}>
        {code.lines.map((repo) => (
          <li key={repo.name}>
            <Row
              line={
                code.together !== undefined ? undefined : repo.tone === undefined ? (
                  <RepositoryWords
                    destination={repo.destination}
                    href={repo.destinationHref}
                    text={repo.line}
                  />
                ) : (
                  <StatusMark
                    state={{
                      word: (
                        <RepositoryWords
                          destination={repo.destination}
                          href={repo.destinationHref}
                          text={repo.line}
                        />
                      ),
                      tone: repo.tone,
                    }}
                  />
                )
              }
              lineWraps
              size="sm"
              title={<RealName>{repo.name}</RealName>}
            />
          </li>
        ))}
      </List>
    </Card>
  );
}
