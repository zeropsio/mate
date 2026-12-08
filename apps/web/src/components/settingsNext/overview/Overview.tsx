import { Link } from "@tanstack/react-router";
import { ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Row } from "~/components/ui/row";
import { SectionHeader, SectionLink } from "~/components/ui/section";
import { Skeleton } from "~/components/ui/skeleton";
import { PAGE_GROUP, PAGE_TAB_BODY } from "~/components/zerops/project/pageLayout";
import { cn } from "~/lib/utils";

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

/**
 * The project's Overview: whether anything needs the viewer (the next step, then its own Stage or
 * Production being set up), where the app runs (one line a place), and one door a tab (Mates,
 * People, Code, Cost). A fact another tab owns is that tab's: the Overview only says where to go
 * for it.
 */
export function Overview({
  groupId,
  step,
  setups,
  places,
  doors,
  reading,
}: {
  readonly groupId: string;
  readonly step: OverviewStep | undefined;
  /** The project's own environment setups, running or stopped (`EnvironmentSetupCards`). */
  readonly setups: ReactNode;
  readonly places: ReactNode;
  readonly doors: ReactNode;
  /** While set, the doors hold as stand-ins, so they arrive with the step and the places. */
  readonly reading: boolean;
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
      {setups}
      <section aria-labelledby="overview-places" className={PAGE_GROUP}>
        <SectionHeader
          action={
            <SectionLink
              render={
                <Link
                  params={{ groupId }}
                  search={{ tab: "places" }}
                  to="/group/$groupId/settings"
                />
              }
            >
              Places
              <ChevronRightIcon aria-hidden="true" />
            </SectionLink>
          }
          id="overview-places"
          title="Where it runs"
        />
        {places}
      </section>
      <Card aria-busy={reading} className="grid min-w-0 @2xl/overview:grid-cols-2" size="rows">
        {reading ? (
          <>
            <OverviewStandInRow />
            <OverviewStandInRow />
            <OverviewStandInRow />
            <OverviewStandInRow />
          </>
        ) : (
          doors
        )}
      </Card>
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
