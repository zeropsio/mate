/**
 * Settings → Billing & spend: the chosen organization's money, read here, acted on in HQ (hq.zerops.io).
 *
 * The balance leads, at the size of a figure people check: what Zerops spends from, how it splits
 * between topped-up and promo credit, and what keeps it going — the automatic top-up, or how long
 * it lasts at the last 30 days' rate — with Top up in HQ beside it. An unverified organization is
 * offered the first top-up that verifies it; a project Zerops will stop soon is named. Then what it
 * spent, by period, over a bar a day for 30 days; then this month by project, each with its share.
 * Invoices, cards and billing details are HQ's alone. A member Zerops shows no finances to is told
 * so, never shown a zero.
 */
import { FoldButton } from "~/components/ui/opens";
import { oneOrMany } from "@t3tools/shared/listWords";
import { clockWords, dayWords, type HourClock, sameDay } from "@t3tools/shared/dateWords";
import { useHourClock } from "../../hooks/useHourClock";
import { useAtomValue } from "@effect/atom-react";
import {
  joinSpend,
  listedProjectAtom,
  organizationBillingAtom,
  type OrganizationBilling,
} from "@t3tools/client-runtime/data";
import { formatUsd } from "@t3tools/shared/usageFormat";
import { ExternalLinkIcon } from "lucide-react";
import { useMemo, useState, type JSX } from "react";

import { cn } from "~/lib/utils";
import { useAccountDataOptional, useDetailDemand } from "~/zerops/accountData";
import { hqCreditUrl } from "~/zerops/hqCredit";
import { useCreditOffers } from "~/zerops/usePlatformCapabilities";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";

import { Alert, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import { EmptyState } from "../ui/empty";
import { ChartAxis } from "../ui/chart";
import { Meter } from "../ui/meter";
import { ShareBar } from "../ui/share-bar";
import { Skeleton } from "../ui/skeleton";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { PAGE_BARS, SpendBars } from "../zerops/projects/ProjectSpend";
import { SettingsPageContainer } from "./settingsLayout";
import { mayReadBilling } from "@t3tools/client-runtime/zerops/billingAccess";
import { Text } from "~/components/ui/text";
import { Card } from "~/components/ui/card";
import { List } from "~/components/ui/list";
import { Separator } from "~/components/ui/separator";

/** Projects listed before "Show all": the ones that cost most this month. */
const PROJECTS_SHOWN = 8;

export function BillingSettings(): JSX.Element {
  const organization = useZeropsSessionOptional()?.activeOrganization ?? null;
  return (
    <SettingsPageContainer>
      {organization === null ? (
        <PageNote
          title="No organization chosen"
          words="Billing belongs to an organization. Choose one in the menu."
        />
      ) : !mayReadBilling(organization.roleCode) ? (
        // Offered nowhere to anyone else: an address typed by hand reads nothing.
        <PageNote
          title="Billing is for owners and admins"
          words={`${organization.name}'s owners and admins see its billing. Ask one of them.`}
        />
      ) : (
        <OrganizationBillingPage organizationName={organization.name} orgId={organization.id} />
      )}
    </SettingsPageContainer>
  );
}

/** The page holds nothing for this viewer: why, and who can see it. */
function PageNote({ title, words }: { readonly title: string; readonly words: string }) {
  return (
    // As far from the page's top and foot as before the kit's state held it.
    <div className="py-14">
      <EmptyState title={title}>{words}</EmptyState>
    </div>
  );
}

function OrganizationBillingPage({
  orgId,
  organizationName,
}: {
  readonly orgId: string;
  readonly organizationName: string;
}): JSX.Element {
  // The data layer reads the organization a render after the session names it: until then the
  // page reads, and nothing is asked of the organization left behind.
  const account = useAccountDataOptional();
  const observed = account?.orgId === orgId ? orgId : null;
  useDetailDemand(BILLING_READS, undefined, observed);
  const billing = useAtomValue(organizationBillingAtom(orgId));
  const { addCredit } = useCreditOffers();
  // The person's "Try again": only the reads it names are asked again, a refusal among them too.
  const retry = (what: Retried) => {
    for (const family of RETRIED[what]) account?.retryDetail({ family, ownerId: orgId });
  };
  return (
    <BillingPageView
      addCredit={addCredit}
      billing={billing}
      hq={hqCreditUrl(orgId)}
      organizationName={organizationName}
      retry={retry}
    />
  );
}

/**
 * An organization's billing page from its reads: its balance, its spending by day, its projects'
 * cost and the way to HQ; why it holds nothing where Zerops does not share billing with the viewer.
 */
export function BillingPageView({
  organizationName,
  billing,
  addCredit,
  hq,
  retry,
}: {
  readonly organizationName: string;
  readonly billing: OrganizationBilling;
  readonly addCredit: boolean;
  /** HQ's billing page for the organization. */
  readonly hq: string;
  /** Reads again what failed: the balance, or the spending's two reads. */
  readonly retry: (what: Retried) => void;
}): JSX.Element {
  if (billing.kind === "refused") {
    return (
      <PageNote
        title="Billing isn't shared with you"
        words={`${organizationName}'s billing is shared with its owners and members with finance access. Ask an owner.`}
      />
    );
  }
  return (
    <div className="flex flex-col gap-12 pb-16" data-zerops-surface="billing">
      <BalanceCard
        addCredit={addCredit}
        billing={billing}
        hq={hq}
        organizationName={organizationName}
        retry={() => retry("balance")}
      />
      <SpendingSection retry={() => retry("spending")} spending={billing.spending} />
      <ProjectsSection spending={billing.spending} />
      <Card render={<section />} variant="inset">
        <div className="flex flex-col items-start justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center">
          <Text render={<p />} variant="description">
            Invoices, payment cards, automatic top-up and billing details are in HQ.
          </Text>
          <HqButton href={hq} variant="secondary">
            Open billing in HQ
          </HqButton>
        </div>
      </Card>
    </div>
  );
}

/**
 * What the page reads while it is drawn: the organization's record (verified or not), and its
 * spending by day and by month (the runway's rate), and its add-on charges.
 */
const BILLING_READS = [
  "organizationCredit",
  "projectSpend",
  "organizationMonthSpend",
  "organizationAddonSpend",
] as const;

type Retried = "balance" | "spending";

/** The reads each "Try again" asks again. */
const RETRIED = {
  balance: ["organizationBalance"],
  spending: ["projectSpend", "organizationMonthSpend", "organizationAddonSpend"],
} as const;

/** What failed, said, with the person's way to ask Zerops again. */
function Failed({
  surface,
  words,
  retry,
}: {
  readonly surface: string;
  readonly words: string;
  readonly retry: () => void;
}): JSX.Element {
  return (
    <div className="flex flex-wrap items-center gap-3" data-zerops-surface={surface}>
      <Text render={<p />} variant="description">
        {words}
      </Text>
      <Button onClick={retry} size="sm" variant="secondary">
        Try again
      </Button>
    </div>
  );
}

function HqButton({
  href,
  variant,
  children,
}: {
  readonly href: string;
  readonly variant: "primary" | "secondary";
  readonly children: string;
}) {
  return (
    <Button render={<a href={href} rel="noreferrer" target="_blank" />} variant={variant}>
      {children}
      <ExternalLinkIcon aria-hidden="true" />
    </Button>
  );
}

/**
 * "$1,240.50" at the size people read money at: the sign quiet, the dollars in the ink, the cents
 * smaller and quiet.
 */
/** The figure split for type: "$64" and ".30". */
function moneyParts(usd: number): { readonly whole: string; readonly cents: string } {
  const text = formatUsd(usd);
  const point = text.lastIndexOf(".");
  return point === -1
    ? { whole: text, cents: "" }
    : { whole: text.slice(0, point), cents: text.slice(point) };
}

function Figure({ usd, size }: { readonly usd: number; readonly size: "hero" | "title" }) {
  const { whole, cents } = moneyParts(usd);
  const sign = whole.match(/^-?\$/u)?.[0] ?? "";
  return (
    <span className="font-semibold text-display text-foreground tabular-nums tracking-tight">
      <span className="font-normal text-muted-foreground">{sign}</span>
      {whole.slice(sign.length)}
      <span
        className={cn(
          "font-medium text-muted-foreground",
          size === "hero" ? "text-title" : "text-emphasis",
        )}
      >
        {cents}
      </span>
    </span>
  );
}

function BalanceCard({
  billing,
  addCredit,
  hq,
  organizationName,
  retry,
}: {
  readonly billing: OrganizationBilling;
  readonly addCredit: boolean;
  readonly hq: string;
  readonly organizationName: string;
  readonly retry: () => void;
}): JSX.Element {
  const clock = useHourClock();
  const balance = billing.balance;
  const total = billing.total;
  const stops = billing.soonest !== null;
  // The split shows nothing of an empty balance: the strip opens only for what it holds.
  const strip =
    balance !== null &&
    total !== null &&
    (total > 0 || billing.verification === "unverified" || stops);
  return (
    <Card
      aria-label="Balance"
      className="overflow-hidden"
      data-zerops-surface="billing-balance"
      render={<section />}
    >
      <div className="flex flex-col gap-6 p-6 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1.5">
          <h2 className="font-medium text-muted-foreground text-body">Balance</h2>
          {billing.kind === "failed" ? (
            <Failed
              retry={retry}
              surface="billing-balance-failed"
              words="Zerops didn't give the balance."
            />
          ) : balance === null || total === null ? (
            <Skeleton className="h-10 w-48" />
          ) : (
            <Figure size="hero" usd={total} />
          )}
          {billing.kind === "failed" ? null : (
            <Text className="min-h-5" render={<p />} variant="description">
              <Keeps billing={billing} />
            </Text>
          )}
          {balance === null || billing.live ? null : (
            <Text
              className="text-status-attention-text"
              data-zerops-surface="billing-balance-not-live"
              render={<p />}
              variant="description"
            >
              {billing.readAt === null
                ? "Not live: the balance Zerops last gave."
                : `Not live: the balance Zerops gave at ${asOfWords(billing.readAt, clock)}.`}{" "}
              It updates once Zerops is back.
            </Text>
          )}
        </div>
        {addCredit ? (
          <HqButton href={hq} variant="primary">
            Top up in HQ
          </HqButton>
        ) : (
          <Text className="max-w-56 sm:text-right" render={<p />} variant="description">
            Owners and members who manage billing top up. Ask an owner.
          </Text>
        )}
      </div>
      {balance === null || !strip ? null : (
        <>
          <Separator />
          <div className="flex flex-col gap-3 px-6 py-5">
            <Split credit={balance.credit} promo={balance.promoCredit} />
            {billing.verification === "unverified" ? (
              <Alert variant="success">
                <AlertDescription>
                  {organizationName} is on the free tier. A first top-up of $10 unlocks the paid
                  tier and $50 of promo credit.
                </AlertDescription>
              </Alert>
            ) : null}
            {billing.soonest === null ? null : (
              <SoonestStop
                projectId={billing.soonest.projectId}
                sentence={billing.soonest.sentence}
              />
            )}
          </div>
        </>
      )}
    </Card>
  );
}

/** What keeps the balance going: the automatic top-up, else how long it lasts at its rate. */
function Keeps({ billing }: { readonly billing: OrganizationBilling }) {
  const balance = billing.balance;
  if (balance === null || billing.total === null) return <Skeleton className="h-4 w-72" />;
  const refill = balance.autoTopUp;
  if (refill !== null && billing.refillDue) {
    return (
      <span className="text-status-attention-text">
        {billing.total <= 0 ? "Nothing is left" : `Below ${formatUsd(refill.threshold)}`}, and the
        automatic top-up of {formatUsd(refill.amount)} has not come: it adds at most{" "}
        {formatUsd(refill.monthlyLimit)} a month.
      </span>
    );
  }
  if (refill !== null) {
    return (
      <>
        Below {formatUsd(refill.threshold)}, HQ adds {formatUsd(refill.amount)}, at most{" "}
        {formatUsd(refill.monthlyLimit)} a month.
      </>
    );
  }
  if (billing.total <= 0) return <>Nothing is left: stopped projects can't start until a top-up.</>;
  if (billing.daysLeft === null) {
    return billing.spending.kind === "reading" ? <Skeleton className="h-4 w-72" /> : null;
  }
  const rate = billing.spending.kind === "read" ? billing.spending.runwayPerDay : null;
  return (
    <span className={cn(billing.lastsShort && "text-status-attention-text")}>
      Lasts about {daysWords(billing.daysLeft)}
      {rate === null ? "" : ` at ${formatUsd(rate)} a day`} · no automatic top-up
    </span>
  );
}

function daysWords(days: number): string {
  if (days < 1) return "less than a day";
  const whole = Math.floor(days);
  return oneOrMany(whole, "a day", `${String(whole)} days`);
}

/** How the balance splits between topped-up credit and promo credit, which Zerops spends alike. */
function Split({ credit, promo }: { readonly credit: number; readonly promo: number }) {
  return (
    <ShareBar
      format={formatUsd}
      label="Balance"
      legend
      parts={[
        { label: "Topped up", value: Math.max(0, credit), color: "var(--color-spend-compute)" },
        { label: "Promo credit", value: Math.max(0, promo), color: PROMO_COLOR },
      ]}
    />
  );
}

/** Promo credit is the same money as topped-up credit, a step lighter. */
const PROMO_COLOR = "color-mix(in oklab, var(--color-spend-compute) 55%, transparent)";

/** The project Zerops stopped, or stops soonest, for lack of credit: its own name, in Zerops's hours. */
function SoonestStop({
  projectId,
  sentence,
}: {
  readonly projectId: string;
  readonly sentence: string;
}): JSX.Element {
  const project = useAtomValue(listedProjectAtom(projectId));
  return (
    <Alert variant="warning">
      <AlertDescription>
        {project?.name ?? "A project"} {sentence}
      </AlertDescription>
    </Alert>
  );
}

type Period = "today" | "last7Days" | "last30Days" | "thisMonth" | "lastMonth";

const PERIODS: ReadonlyArray<{ readonly id: Period; readonly label: string }> = [
  { id: "today", label: "Today" },
  { id: "last7Days", label: "7 days" },
  { id: "last30Days", label: "30 days" },
  { id: "thisMonth", label: "This month" },
  { id: "lastMonth", label: "Last month" },
];

/** A month by its first day: "December". */
const monthName = (first: string): string =>
  dayWords(Date.parse(`${first}T12:00:00.000Z`), "month", "UTC");

type Spending = OrganizationBilling["spending"];
type SpendingRead = Extract<Spending, { readonly kind: "read" }>;

/**
 * How a rate is counted, in words: " on average", or where Zerops hasn't billed yesterday yet, the
 * last day it counts: " on average to Dec 9".
 */
function rateWords(spending: SpendingRead): string {
  const through = spending.ratesThrough;
  if (through === null || through === spending.days.at(-2)) return " on average";
  return ` on average to ${dayWords(Date.parse(`${through}T12:00:00.000Z`), "day", "UTC")}`;
}

/**
 * When a figure was read, in words: "10:42" today, "Dec 10, 22:15" before it, in the viewer's zone.
 */
function asOfWords(at: number, clock: HourClock): string {
  return clockWords(at, sameDay(at, Date.now()) ? "time" : "dayTime", clock);
}

/** What the figure covers, in words: "Last 30 days · $41.20 a day on average". */
function periodWords(period: Period, spending: SpendingRead): string {
  switch (period) {
    case "today":
      return "Today so far";
    case "last7Days":
      return `Last 7 days · ${formatUsd(spending.weekPerDay)} a day${rateWords(spending)}`;
    case "last30Days":
      return `Last 30 days · ${formatUsd(spending.perDay)} a day${rateWords(spending)}`;
    case "thisMonth":
      return `${monthName(spending.month)} so far`;
    case "lastMonth":
      return monthName(spending.previousMonth);
  }
}

function SpendingSection({
  spending,
  retry,
}: {
  readonly spending: Spending;
  readonly retry: () => void;
}): JSX.Element {
  const clock = useHourClock();
  const [period, setPeriod] = useState<Period>("last30Days");
  const series = useMemo(
    () => (spending.kind === "read" ? joinSpend(spending, null, spending.days.at(-1) ?? "") : null),
    [spending],
  );
  return (
    <section
      aria-label="Spending"
      className="flex flex-col gap-5"
      data-zerops-surface="billing-spending"
    >
      <div className="flex flex-col gap-4 px-1 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="font-medium text-muted-foreground text-body">Spending</h2>
          {spending.kind === "read" ? (
            <>
              <Figure size="title" usd={spending[period]} />
              <Text render={<p />} variant="note">
                {periodWords(period, spending)}
                {spending.readAt === null ? null : ` · as of ${asOfWords(spending.readAt, clock)}`}
              </Text>
              {/* Add-on charges are billed apart: the figure and the bars leave them out. */}
              {Math.abs(spending.addons[period]) >= 0.005 ? (
                <Text data-zerops-surface="billing-addons" render={<p />} variant="meta">
                  {`and ${formatUsd(spending.addons[period])} for project add-ons (core, IPv4), billed apart`}
                </Text>
              ) : null}
            </>
          ) : spending.kind === "refused" ? (
            <Text render={<p />} variant="description">
              Spending isn't shared with you.
            </Text>
          ) : spending.kind === "unknown" ? (
            <Failed
              retry={retry}
              surface="billing-spending-failed"
              words="Zerops didn't give the spending, or only part of it."
            />
          ) : (
            <>
              <Skeleton className="h-9 w-40" />
              <Skeleton className="h-4 w-56" />
            </>
          )}
        </div>
        <ToggleGroup
          aria-label="Period"
          onValueChange={(next) => {
            const picked = PERIODS.find((entry) => entry.id === next[0]);
            if (picked !== undefined) setPeriod(picked.id);
          }}
          value={[period]}
          variant="segmented"
        >
          {PERIODS.map((entry) => (
            <Toggle key={entry.id} value={entry.id}>
              {entry.label}
            </Toggle>
          ))}
        </ToggleGroup>
      </div>
      <figure className="flex flex-col gap-2 px-1">
        {series === null || spending.kind !== "read" ? (
          spending.kind === "reading" ? (
            <Skeleton className="w-full" style={{ height: PAGE_BARS.height }} />
          ) : null
        ) : (
          <>
            <div className="relative">
              <SpendBars geometry={PAGE_BARS} series={series} />
              <AverageLine averageUsd={spending.perDay} maxUsd={series.maxUsd} />
            </div>
            <ChartAxis labels={["30 days ago", "Today"]} />
          </>
        )}
      </figure>
    </section>
  );
}

/**
 * The 30 days' average across the bars, dashed: how a day compares at a glance (the figure's
 * caption says its amount). Measured as the bars are (the tallest day fills the plot, less the gap between a day's
 * segments), and drawn over them without taking pointer events from their tooltips.
 */
function AverageLine({
  averageUsd,
  maxUsd,
}: {
  readonly averageUsd: number;
  readonly maxUsd: number;
}) {
  if (maxUsd <= 0 || averageUsd <= 0) return null;
  const bottom = (averageUsd / maxUsd) * (PAGE_BARS.height - BAR_SEGMENT_GAP);
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 flex items-center"
      style={{ bottom }}
    >
      <span className="h-0 flex-1 border-foreground/40 border-t border-dashed" />
    </div>
  );
}

/** The gap the bars keep between a day's two segments, which their height leaves out. */
const BAR_SEGMENT_GAP = 2;

function ProjectsSection({ spending }: { readonly spending: Spending }): JSX.Element | null {
  const [all, setAll] = useState(false);
  if (spending.kind !== "read") return null;
  const projects = Object.entries(spending.projects)
    .filter(([, usd]) => usd > 0)
    .sort(([, left], [, right]) => right - left);
  // What cost outside any project is a row of its own, so the rows add up to the month.
  const outside = spending.outsideProjects >= 0.005 ? spending.outsideProjects : 0;
  const top = Math.max(projects[0]?.[1] ?? 0, outside);
  const shown = all ? projects : projects.slice(0, PROJECTS_SHOWN);
  return (
    <section
      aria-label="This month by project"
      className="flex flex-col gap-3"
      data-zerops-surface="billing-projects"
    >
      <div className="flex items-baseline justify-between gap-4 px-1">
        <h2 className="font-medium text-muted-foreground text-body">This month by project</h2>
        {projects.length === 0 ? null : (
          <Text variant="meta">
            {projects.length} {oneOrMany(projects.length, "project", "projects")}
          </Text>
        )}
      </div>
      {projects.length === 0 && outside === 0 ? (
        <Text className="px-1" render={<p />} variant="description">
          Nothing has cost anything this month.
        </Text>
      ) : (
        <List className="flex flex-col" render={<ol />}>
          {shown.map(([projectId, usd]) => (
            <ProjectRow
              billedAs={spending.names[projectId]}
              key={projectId}
              projectId={projectId}
              share={spending.shares[projectId] ?? 0}
              top={top}
              usd={usd}
            />
          ))}
          {outside > 0 ? (
            <SpendRow
              listed={false}
              name="Outside any project"
              share={spending.outsideShare}
              top={top}
              usd={outside}
            />
          ) : null}
        </List>
      )}
      {projects.length > PROJECTS_SHOWN ? (
        <div className="px-1">
          <FoldButton className="-ms-2.5" onClick={() => setAll(!all)} open={all} size="sm">
            {all ? "Show fewer" : `Show all ${String(projects.length)}`}
          </FoldButton>
        </div>
      ) : null}
    </section>
  );
}

function ProjectRow({
  projectId,
  billedAs,
  usd,
  top,
  share,
}: {
  readonly projectId: string;
  /** Its name as billing wrote it: what names a project no longer listed. */
  readonly billedAs: string | undefined;
  readonly usd: number;
  /** The costliest row's amount: what each bar is measured against. */
  readonly top: number;
  /** Its whole percent of the month, the rows' shares adding up to 100. */
  readonly share: number;
}): JSX.Element {
  const project = useAtomValue(listedProjectAtom(projectId));
  return (
    <SpendRow
      listed={project !== null}
      name={project?.name ?? billedAs ?? "A project no longer listed"}
      share={share}
      top={top}
      usd={usd}
    />
  );
}

/** One row of the month by project: its name, a bar against the costliest row, its cost and share. */
function SpendRow({
  name,
  listed,
  usd,
  top,
  share,
}: {
  readonly name: string;
  /** A project the person no longer sees, or one deleted since, or no project, reads greyed. */
  readonly listed: boolean;
  readonly usd: number;
  readonly top: number;
  readonly share: number;
}): JSX.Element {
  return (
    <li className="flex min-h-11 items-center gap-4 px-1 py-2">
      {/* A project the person no longer sees, or one deleted since, still cost what it cost. */}
      <span
        className={cn(
          "min-w-0 flex-1 truncate text-body",
          listed ? "text-foreground" : "text-muted-foreground",
        )}
      >
        {name}
      </span>
      <Meter
        className="hidden w-32 shrink-0 sm:block"
        color="var(--color-spend-compute)"
        size="md"
        value={top > 0 ? Math.max(0.02, usd / top) : 0}
      />
      <span className="w-20 shrink-0 text-right text-foreground text-body tabular-nums">
        {formatUsd(usd)}
      </span>
      <Text className="w-9 shrink-0 text-right" variant="meta">
        {share < 1 ? "<1%" : `${String(share)}%`}
      </Text>
    </li>
  );
}
