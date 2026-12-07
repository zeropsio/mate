import { Link } from "@tanstack/react-router";
import {
  ArrowRightIcon,
  ChevronRightIcon,
  ClipboardListIcon,
  GitPullRequestIcon,
  PlusIcon,
  RocketIcon,
} from "lucide-react";
import { useState, type ComponentType, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Dot } from "~/components/ui/dot";
import { SectionHeader, SectionLink } from "~/components/ui/section";
import { Text } from "~/components/ui/text";
import {
  HERO,
  HERO_ICON,
  HERO_TEXT,
  HERO_TITLE,
  HERO_WHY,
  PAGE_TAB_BODY,
} from "~/components/zerops/project/pageLayout";
import { cn } from "~/lib/utils";

import type { overviewNextStep } from "./overview.logic";

export type OverviewTab = "places" | "mates" | "access" | "code";
type StepKind = Exclude<ReturnType<typeof overviewNextStep>, "none" | "reading">;

const stepIcons: Record<Exclude<StepKind, "failing">, ComponentType<{ className?: string }>> = {
  release: RocketIcon,
  ready: GitPullRequestIcon,
  board: ClipboardListIcon,
  add: PlusIcon,
  "not-live": RocketIcon,
};

export interface OverviewStep {
  readonly kind: StepKind;
  readonly title: string;
  readonly line: string;
  readonly action: ReactNode;
}

function OverviewLink({
  groupId,
  tab,
  view = false,
}: {
  readonly groupId: string;
  readonly tab: OverviewTab;
  readonly view?: boolean;
}) {
  return (
    <SectionLink
      render={<Link params={{ groupId }} search={{ tab }} to="/group/$groupId/settings" />}
    >
      {view ? "View" : "Open"}
      <ChevronRightIcon aria-hidden="true" />
    </SectionLink>
  );
}

export function OverviewStepButton({
  children,
  onClick,
}: {
  readonly children: ReactNode;
  readonly onClick: (from: HTMLElement) => void;
}) {
  return (
    <Button size="sm" onClick={(event) => onClick(event.currentTarget)}>
      {children}
    </Button>
  );
}

export function Overview({
  groupId,
  step,
  places,
  mates,
  mateCount,
  access,
  accessEditable,
  spend,
  code,
}: {
  readonly groupId: string;
  readonly step: OverviewStep | undefined;
  readonly places: ReactNode;
  readonly mates: ReactNode;
  readonly mateCount: number | undefined;
  readonly access: ReactNode;
  readonly accessEditable: boolean;
  readonly spend: ReactNode;
  readonly code: ReactNode;
}) {
  // A step decided after the sections drew glides them down; one there from the first frame stands.
  const [arrives] = useState(step === undefined);
  return (
    <div
      className={cn(PAGE_TAB_BODY, "@container/overview")}
      data-zerops-surface="project-overview"
    >
      {step === undefined ? null : <NextStep arrives={arrives} step={step} />}
      <section aria-labelledby="overview-places" className="grid min-w-0 gap-2">
        <SectionHeader
          action={<OverviewLink groupId={groupId} tab="places" />}
          id="overview-places"
          title="Places"
        />
        {places}
      </section>
      <section aria-labelledby="overview-mates" className="grid min-w-0 gap-2">
        <SectionHeader
          action={<OverviewLink groupId={groupId} tab="mates" />}
          count={mateCount}
          id="overview-mates"
          title="Mates"
        />
        {mates}
      </section>
      <div
        className={cn(PAGE_TAB_BODY, "items-start @2xl/overview:grid-cols-2 @2xl/overview:gap-4")}
      >
        <section aria-labelledby="overview-access" className="grid min-w-0 gap-2">
          <SectionHeader
            action={<OverviewLink groupId={groupId} tab="access" view={!accessEditable} />}
            id="overview-access"
            title="Access"
          />
          {access}
        </section>
        <section aria-labelledby="overview-spend" className="grid min-w-0 gap-2">
          <SectionHeader
            action={
              <SectionLink render={<Link search={{ app: groupId }} to="/usage" />}>
                Usage
                <ChevronRightIcon aria-hidden="true" />
              </SectionLink>
            }
            id="overview-spend"
            title="Spend"
          />
          {spend}
        </section>
      </div>
      <section aria-labelledby="overview-code" className="grid min-w-0 gap-2">
        <SectionHeader
          action={<OverviewLink groupId={groupId} tab="code" />}
          id="overview-code"
          title="Code"
        />
        {code}
      </section>
    </div>
  );
}

function NextStep({ arrives, step }: { readonly arrives: boolean; readonly step: OverviewStep }) {
  const Icon = step.kind === "failing" ? null : stepIcons[step.kind];
  return (
    // Arriving, it opens from nothing together with the gap under it (`PAGE_TAB_BODY`'s gap-8),
    // which it carries itself.
    <section
      aria-label="Next step"
      className={cn("min-w-0", arrives && "-mb-8 grid motion-safe:animate-card-arrive")}
      id="overview-next"
    >
      <div className={cn(arrives && "min-h-0 overflow-clip pb-8 [overflow-clip-margin:4px]")}>
        <Card
          size="none"
          tone={Icon === null ? "failed" : undefined}
          variant={Icon === null ? "default" : "wash"}
        >
          <div className={HERO}>
            <span className={cn(HERO_ICON, Icon !== null && "text-muted-foreground")}>
              {Icon === null ? (
                <Dot tone="danger" />
              ) : (
                <Icon aria-hidden="true" className="size-5" />
              )}
            </span>
            <div className={HERO_TEXT}>
              <h3 className={HERO_TITLE}>{step.title}</h3>
              <Text className={HERO_WHY} render={<p />} variant="description">
                {step.line}
              </Text>
            </div>
            <div className="shrink-0 max-sm:col-start-2 max-sm:justify-self-end">{step.action}</div>
          </div>
        </Card>
      </div>
    </section>
  );
}

export function OverviewBoardButton({ groupId }: { readonly groupId: string }) {
  return (
    <Button render={<Link params={{ groupId }} to="/group/$groupId/board" />} size="sm">
      Open Board
      <ArrowRightIcon aria-hidden="true" />
    </Button>
  );
}
