import { Link } from "@tanstack/react-router";
import { ArrowUpRightIcon, ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import { SectionHeader, SectionLink } from "~/components/ui/section";
import { Skeleton } from "~/components/ui/skeleton";
import { PAGE_GROUP, PAGE_TAB_BODY } from "~/components/zerops/project/pageLayout";
import { MateCards, MateCardStandIn } from "~/components/zerops/system/MateCard";
import { cn } from "~/lib/utils";
import { previewWindowLocation } from "~/zerops/previewWindowLocation";

export interface OverviewStep {
  readonly tone?: "attention" | "failed";
  readonly title: string;
  readonly line?: string | undefined;
  readonly action: ReactNode;
}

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

export function Overview({
  groupId,
  reading,
  step,
  places,
  mates,
  moreMates,
  access,
  spend,
  code,
}: {
  readonly groupId: string;
  readonly reading: boolean;
  readonly step: OverviewStep | undefined;
  readonly places: ReactNode;
  readonly mates: ReactNode;
  readonly moreMates: number | undefined;
  readonly access: ReactNode;
  readonly spend: ReactNode;
  readonly code: ReactNode;
}) {
  return (
    <div
      className={cn(PAGE_TAB_BODY, "@container/overview")}
      data-zerops-surface="project-overview"
    >
      {step === undefined ? null : (
        <Card aria-label="Next step" id="overview-next" size="rows" tone={step.tone}>
          <Row
            className="@max-sm/overview:[&>[data-slot=row-body]]:basis-full"
            control={step.action}
            line={step.line}
            lineWraps
            size="sm"
            strong
            title={step.title}
          />
        </Card>
      )}
      <section aria-labelledby="overview-places" className={PAGE_GROUP}>
        <SectionHeader
          action={
            <SectionLink
              render={<Link {...previewWindowLocation(groupId)} rel="noreferrer" target="_blank" />}
            >
              Versions
              <ArrowUpRightIcon aria-hidden="true" />
            </SectionLink>
          }
          id="overview-places"
          title="Places"
        />
        {places}
      </section>
      {reading || mates != null ? (
        <section aria-labelledby="overview-mates" className={PAGE_GROUP}>
          <SectionHeader
            action={
              moreMates === undefined ? null : (
                <SectionLink
                  render={
                    <Link
                      params={{ groupId }}
                      search={{ tab: "mates" }}
                      to="/group/$groupId/settings"
                    />
                  }
                >
                  All Mates
                  <ChevronRightIcon aria-hidden="true" />
                </SectionLink>
              )
            }
            count={moreMates}
            id="overview-mates"
            title="Mates"
          />
          {reading ? (
            <Loading label="Mates" shape="rows">
              <MateCards>
                <MateCardStandIn />
                <MateCardStandIn />
                <MateCardStandIn />
                <MateCardStandIn />
              </MateCards>
            </Loading>
          ) : (
            mates
          )}
        </section>
      ) : null}
      <div
        aria-busy={reading}
        className="relative grid min-w-0 @2xl/overview:grid-cols-2 @2xl/overview:gap-x-2.5"
      >
        <Card
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 @2xl/overview:col-span-1 @2xl/overview:col-start-1 @2xl/overview:row-span-2 @2xl/overview:row-start-1"
        />
        <Card
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hidden @2xl/overview:col-span-1 @2xl/overview:col-start-2 @2xl/overview:row-span-2 @2xl/overview:row-start-1 @2xl/overview:flex"
        />
        <div className="relative px-1.5 pt-1.5 @2xl/overview:col-start-1 @2xl/overview:row-start-1">
          {reading ? <OverviewStandInRow /> : access}
        </div>
        <div className="relative px-1.5 @2xl/overview:col-start-2 @2xl/overview:row-span-2 @2xl/overview:row-start-1 @2xl/overview:py-1.5">
          {reading ? <OverviewStandInRow /> : spend}
        </div>
        <div className="relative px-1.5 pb-1.5 @2xl/overview:col-start-1 @2xl/overview:row-start-2">
          {reading ? <OverviewStandInRow /> : code}
        </div>
      </div>
    </div>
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

export function OpenOverviewWork({
  children,
  groupId,
  work,
}: {
  readonly children: ReactNode;
  readonly groupId: string;
  readonly work: string;
}) {
  return (
    <Button
      render={<Link params={{ groupId }} search={{ work }} to="/group/$groupId/board" />}
      size="sm"
    >
      {children}
    </Button>
  );
}
