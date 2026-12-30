/**
 * Settings → Billing: the chosen organization's money, read here, acted on in HQ (hq.zerops.io).
 *
 * The credit leads, at the size of a figure people check: what Zerops spends from, how it splits
 * between topped-up and promo credit, and under it one line, the most pressing of: not live,
 * running out, the free tier's first top-up, how long it lasts at this pace (or the automatic
 * top-up). Top up stands in the bar; a project Zerops will stop soon is named on the card, and
 * invoices, cards and automatic top-up lead to HQ. Then what it spent from credit, by period, over
 * a bar a day for 30 days; then this month by project, each with its share. A member Zerops shows
 * no finances to is told so, never shown a zero.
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
  shareCents,
  type OrganizationBilling,
} from "@t3tools/client-runtime/data";
import { formatUsd } from "@t3tools/shared/usageFormat";
import { ArrowUpRightIcon, Building2Icon, FolderIcon } from "lucide-react";
import { useMemo, useState, type JSX, type ReactNode } from "react";

import { type KnownMateFace, useMateFaceOf } from "~/zerops/mateFaces";
import { cn } from "~/lib/utils";
import { useAccountDataOptional } from "~/zerops/accountData";
import { useBillingRead } from "~/zerops/settingsAhead";
import { hqCreditUrl } from "~/zerops/hqCredit";
import { useCreditOffers } from "~/zerops/usePlatformCapabilities";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";

import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { ChartAxis } from "../ui/chart";
import { EmptyState } from "../ui/empty";
import { Failure } from "../ui/failure";
import { List } from "../ui/list";
import { Loaded, Loading } from "../ui/loading";
import { LogoTile } from "../ui/logo-tile";
import { Meter } from "../ui/meter";
import { MoneyRow } from "../ui/money";
import { Row } from "../ui/row";
import { ShareBar } from "../ui/share-bar";
import { Text } from "../ui/text";
import { MateFace } from "../zerops/primitives";
import { PAGE_BARS, SpendBars } from "../zerops/projects/ProjectSpend";
import { SettingsBarEnd } from "./SettingsBar";
import { SettingsGroup, SettingsPageContainer, useSettingsSearchTarget } from "./settingsLayout";
import { SettingsChoice } from "./settingsParts";
import { mayReadBilling } from "@t3tools/client-runtime/zerops/billingAccess";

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

/** The page holds nothing for this viewer: why, and who can see it, in the card its credit has. */
function PageNote({ title, words }: { readonly title: string; readonly words: string }) {
  return (
    <Card>
      <EmptyState title={title}>{words}</EmptyState>
    </Card>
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
  useBillingRead(observed);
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
 * An organization's billing page from its reads: its credit and how long it lasts, Top up in the
 * bar, what it spent from credit and by project, and the way to HQ; why it holds nothing where
 * Zerops does not share billing with the viewer.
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
  // Where a found "Billing" lands.
  const targetRef = useSettingsSearchTarget<HTMLDivElement>("billing");
  if (billing.kind === "refused") {
    return (
      <PageNote
        title="Billing isn't shared with you"
        words={`${organizationName}'s billing is shared with its owners and members with finance access. Ask an owner.`}
      />
    );
  }
  return (
    <div
      className="grid gap-12"
      data-zerops-surface="billing"
      id="billing"
      ref={targetRef}
      tabIndex={-1}
    >
      {addCredit ? (
        <SettingsBarEnd>
          <Button render={<a href={hq} rel="noreferrer" target="_blank" />} size="bar-sm">
            Top up
            <ArrowUpRightIcon aria-hidden="true" />
          </Button>
        </SettingsBarEnd>
      ) : null}
      <CreditCard addCredit={addCredit} billing={billing} hq={hq} retry={() => retry("balance")} />
      <SpendingSection retry={() => retry("spending")} spending={billing.spending} />
      <ProjectsSection spending={billing.spending} />
    </div>
  );
}

type Retried = "balance" | "spending";

/** The reads each "Try again" asks again. */
const RETRIED = {
  balance: ["organizationBalance"],
  spending: ["projectSpend", "organizationMonthSpend", "organizationAddonSpend"],
} as const;

function TryAgain({ retry }: { readonly retry: () => void }) {
  return (
    <Button onClick={retry} size="sm" variant="secondary">
      Try again
    </Button>
  );
}

/** The figure split for type: "$64" and ".30". */
function moneyParts(usd: number): { readonly whole: string; readonly cents: string } {
  const text = formatUsd(usd);
  const point = text.lastIndexOf(".");
  return point === -1
    ? { whole: text, cents: "" }
    : { whole: text.slice(0, point), cents: text.slice(point) };
}

/**
 * "$1,240.50" at the size people read money at: the sign quiet, the dollars in the ink, the cents
 * smaller and quiet; all of it quiet (`held`) where it is not live.
 */
function Figure({ usd, held = false }: { readonly usd: number; readonly held?: boolean }) {
  const { whole, cents } = moneyParts(usd);
  const sign = whole.match(/^-?\$/u)?.[0] ?? "";
  return (
    <span
      className={cn(
        "font-semibold text-display tabular-nums tracking-tight",
        held ? "text-muted-foreground" : "text-foreground",
      )}
    >
      <span className="font-normal text-muted-foreground">{sign}</span>
      {whole.slice(sign.length)}
      <span className="font-medium text-muted-foreground text-title">{cents}</span>
    </span>
  );
}

/** The one line under the credit: the most pressing of not live, running out, the offer, how long. */
type CreditLine =
  | { readonly kind: "held"; readonly readAt: number | null }
  | { readonly kind: "out"; readonly words: string }
  | { readonly kind: "offer" }
  | { readonly kind: "keeps"; readonly words: string }
  | { readonly kind: "reading" }
  | { readonly kind: "none" };

function creditLine(billing: OrganizationBilling): CreditLine {
  const balance = billing.balance;
  const total = billing.total;
  if (balance === null || total === null) return { kind: "reading" };
  if (!billing.live) return { kind: "held", readAt: billing.readAt };
  const refill = balance.autoTopUp;
  if (refill !== null && billing.refillDue)
    return {
      kind: "out",
      words: `${total <= 0 ? "Nothing is left" : `Below ${formatUsd(refill.threshold)}`}, and the automatic top-up of ${formatUsd(refill.amount)} has not come: it adds at most ${formatUsd(refill.monthlyLimit)} a month.`,
    };
  if (refill === null && total <= 0)
    return { kind: "out", words: "Nothing is left: stopped projects can't start until a top-up." };
  if (billing.lastsShort && billing.daysLeft !== null)
    return {
      kind: "out",
      words: `Enough for about ${lastsWords(billing.daysLeft)} at this pace`,
    };
  if (billing.verification === "unverified") return { kind: "offer" };
  if (refill !== null)
    return {
      kind: "keeps",
      words: `Below ${formatUsd(refill.threshold)}, ${formatUsd(refill.amount)} is added, at most ${formatUsd(refill.monthlyLimit)} a month`,
    };
  if (billing.daysLeft !== null)
    return {
      kind: "keeps",
      words: `Enough for about ${lastsWords(billing.daysLeft)} at this pace`,
    };
  return billing.spending.kind === "reading" ? { kind: "reading" } : { kind: "none" };
}

/** How long, in the unit a person plans in: "less than a day", "5 days", "3 weeks", "4 months". */
function lastsWords(days: number): string {
  if (days < 1) return "less than a day";
  if (days < 14) return oneOrMany(Math.floor(days), "a day", `${String(Math.floor(days))} days`);
  if (days < 60) return `${String(Math.floor(days / 7))} weeks`;
  if (days < 730) return `${String(Math.floor(days / 30))} months`;
  return `${String(Math.floor(days / 365))} years`;
}

function creditParts(balance: NonNullable<OrganizationBilling["balance"]>, total: number) {
  const amounts = [balance.credit, balance.promoCredit];
  const [toppedUp, promo] =
    total < 0.01
      ? []
      : shareCents(amounts, Number(formatUsd(total).replace(/\D/gu, ""))).parts;
  const dollars = (value: number, cents: number | undefined) =>
    cents === undefined ? value : (Math.sign(value) * Math.abs(cents)) / 100;
  return [
    {
      label: "Topped up",
      value: balance.credit,
      displayValue: dollars(balance.credit, toppedUp),
      color: "var(--color-spend-compute)",
    },
    {
      label: "Promo",
      value: balance.promoCredit,
      displayValue: dollars(balance.promoCredit, promo),
      color: PROMO_COLOR,
    },
  ];
}

function CreditCard({
  billing,
  addCredit,
  hq,
  retry,
}: {
  readonly billing: OrganizationBilling;
  readonly addCredit: boolean;
  readonly hq: string;
  readonly retry: () => void;
}): JSX.Element {
  const clock = useHourClock();
  const balance = billing.balance;
  const total = billing.total;
  const line = creditLine(billing);
  const pressing = line.kind === "out" || billing.soonest !== null;
  return (
    <Card
      aria-label="Credit"
      data-zerops-surface="billing-balance"
      render={<section />}
      tone={pressing ? "attention" : "default"}
    >
      <div className="grid items-end gap-x-8 gap-y-4 px-5 pt-4 pb-5 sm:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="grid min-w-0 gap-0.5">
          <Text render={<h2 />} variant="description">
            Credit
          </Text>
          {billing.kind === "failed" ? (
            <div className="py-1" data-zerops-surface="billing-balance-failed">
              <Failure action={<TryAgain retry={retry} />} cause="Zerops didn't give the credit." />
            </div>
          ) : total === null ? (
            <Loading className="w-10" height={40} label="Credit" shape="area" />
          ) : (
            <Figure held={!billing.live} usd={total} />
          )}
          {billing.kind === "failed" ? null : (
            <Text
              className="min-h-5"
              data-zerops-surface={line.kind === "held" ? "billing-balance-not-live" : undefined}
              render={<p />}
              variant="description"
            >
              {line.kind === "reading" ? null : line.kind === "held" ? (
                line.readAt === null ? (
                  "As Zerops last gave it"
                ) : (
                  `As of ${asOfWords(line.readAt, clock)}`
                )
              ) : line.kind === "offer" ? (
                "On the free tier. A first top-up of $10 adds $50."
              ) : line.kind === "out" ? (
                <span className="text-status-attention-text">{line.words}</span>
              ) : line.kind === "none" ? null : (
                line.words
              )}
            </Text>
          )}
        </div>
        {balance === null || total === null || total <= 0 ? null : (
          <ShareBar
            format={formatUsd}
            label="Credit"
            legend
            parts={creditParts(balance, total)}
          />
        )}
      </div>
      <List edges="top">
        {billing.soonest === null ? null : (
          <SoonestStop projectId={billing.soonest.projectId} sentence={billing.soonest.sentence} />
        )}
        <div className="px-2.5 py-1">
          <Row
            control={
              <Button
                render={<a href={hq} rel="noreferrer" target="_blank" />}
                size="sm"
                variant="ghost"
              >
                Open in HQ
                <ArrowUpRightIcon aria-hidden="true" />
              </Button>
            }
            line={
              addCredit ? undefined : "Owners and members who manage billing top up. Ask an owner."
            }
            title="Invoices, cards and automatic top-up"
            titleWraps
          />
        </div>
      </List>
    </Card>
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
  const mate = useMateFaceOf(projectId);
  return (
    <div className="px-2.5 py-1" data-zerops-surface="billing-soonest-stop">
      <Row
        lead={<ProjectFace mate={mate} />}
        title={
          <span className="text-status-attention-text">
            {project?.name ?? "A project"} {sentence}
          </span>
        }
      />
    </div>
  );
}

/** A project by its Mate's face where it is a Mate's, else a folder. */
function ProjectFace({ mate }: { readonly mate: KnownMateFace | undefined }) {
  return mate === undefined ? (
    <LogoTile>
      <FolderIcon aria-hidden="true" />
    </LogoTile>
  ) : (
    <MateFace shape={mate.shape} size={32} state="idle" tint={mate.tint} />
  );
}

type Period = "today" | "last7Days" | "last30Days" | "thisMonth" | "lastMonth";

const PERIODS: ReadonlyArray<{ readonly value: Period; readonly label: string }> = [
  { value: "today", label: "Today" },
  { value: "last7Days", label: "7 days" },
  { value: "last30Days", label: "30 days" },
  { value: "thisMonth", label: "This month" },
  { value: "lastMonth", label: "Last month" },
];

/** A day or a month by its date: "December", "Nov 8". */
const monthName = (first: string): string =>
  dayWords(Date.parse(`${first}T12:00:00.000Z`), "month", "UTC");
const dayName = (day: string): string => dayWords(Date.parse(`${day}T12:00:00.000Z`), "day", "UTC");

type Spending = OrganizationBilling["spending"];
type SpendingRead = Extract<Spending, { readonly kind: "read" }>;

/**
 * How a rate is counted, in words: " on average", or where Zerops hasn't billed yesterday yet, the
 * last day it counts: " on average to Dec 9".
 */
function rateWords(spending: SpendingRead): string {
  const through = spending.ratesThrough;
  if (through === null || through === spending.days.at(-2)) return " on average";
  return ` on average to ${dayName(through)}`;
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
    <SettingsGroup
      action={
        spending.kind === "refused" ? undefined : (
          <SettingsChoice
            disabled={spending.kind !== "read"}
            label="Period"
            onChange={setPeriod}
            options={PERIODS}
            value={period}
          />
        )
      }
      bare
      title="Spent from credit"
    >
      <Card
        aria-label="Spent from credit"
        data-zerops-surface="billing-spending"
        render={<section />}
      >
        {spending.kind === "refused" ? (
          <EmptyState>Spending isn't shared with you.</EmptyState>
        ) : spending.kind === "unknown" ? (
          <div className="px-5 py-4" data-zerops-surface="billing-spending-failed">
            <Failure
              action={<TryAgain retry={retry} />}
              cause="Zerops didn't give the spending, or only part of it."
            />
          </div>
        ) : (
          <Loaded
            reading={spending.kind !== "read"}
            standIn={
              <Loading height={SPENDING_HEIGHT} label="What was spent from credit" shape="area" />
            }
          >
            <div className="grid gap-5 px-5 pt-4 pb-4">
              <div className="grid min-w-0 gap-0.5">
                {spending.kind !== "read" ? null : (
                  <>
                    <Figure usd={spending[period]} />
                    <Text render={<p />} variant="description">
                      {periodWords(period, spending)}
                      {spending.readAt === null
                        ? null
                        : ` · as of ${asOfWords(spending.readAt, clock)}`}
                    </Text>
                    {/* Add-on charges are billed apart: the figure and the bars leave them out. */}
                    {Math.abs(spending.addons[period]) >= 0.005 ? (
                      <Text data-zerops-surface="billing-addons" render={<p />} variant="meta">
                        {`and ${formatUsd(spending.addons[period])} for project add-ons (core, IPv4), billed apart`}
                      </Text>
                    ) : null}
                  </>
                )}
              </div>
              <figure className="m-0 grid gap-2">
                {series === null || spending.kind !== "read" ? null : (
                  <>
                    <div className="relative">
                      <SpendBars geometry={PAGE_BARS} series={series} />
                      <AverageLine averageUsd={spending.perDay} maxUsd={series.maxUsd} />
                    </div>
                    <ChartAxis
                      labels={[
                        spending.days[0] === undefined ? "30 days ago" : dayName(spending.days[0]),
                        "Today",
                      ]}
                    />
                  </>
                )}
              </figure>
            </div>
          </Loaded>
        )}
      </Card>
    </SettingsGroup>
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

/**
 * What the card holds once read, a line of add-ons with it: the edge, figure and two lines, the
 * gap, bars, their days and the edge.
 */
const SPENDING_HEIGHT = 16 + 76 + 20 + PAGE_BARS.height + 24 + 16;

/** Projects listed before "Show all": the ones that cost most this month. */
const PROJECTS_SHOWN = 8;

function ProjectsSection({ spending }: { readonly spending: Spending }): JSX.Element | null {
  const [all, setAll] = useState(false);
  if (spending.kind === "reading")
    return (
      <SettingsGroup bare title="By project">
        <Card size="rows">
          <Loading height={240} label="What each project cost" shape="area" />
        </Card>
      </SettingsGroup>
    );
  if (spending.kind !== "read") return null;
  const projects = Object.entries(spending.projects)
    .filter(([, usd]) => usd > 0)
    .sort(([, left], [, right]) => right - left);
  // What cost outside any project is a row of its own, so the rows add up to the month.
  const outside = spending.outsideProjects >= 0.005 ? spending.outsideProjects : 0;
  const top = Math.max(projects[0]?.[1] ?? 0, outside);
  const shown = all ? projects : projects.slice(0, PROJECTS_SHOWN);
  return (
    <SettingsGroup
      action={
        projects.length > PROJECTS_SHOWN ? (
          <FoldButton onClick={() => setAll(!all)} open={all} size="sm">
            {all ? "Show fewer" : `Show all ${String(projects.length)}`}
          </FoldButton>
        ) : undefined
      }
      count={`${monthName(spending.month)} so far`}
      title="By project"
    >
      {projects.length === 0 && outside === 0 ? (
        <EmptyState size="row">Nothing has cost anything this month.</EmptyState>
      ) : (
        <>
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
              lead={
                <LogoTile>
                  <Building2Icon aria-hidden="true" />
                </LogoTile>
              }
              listed={false}
              name="Outside any project"
              share={spending.outsideShare}
              top={top}
              usd={outside}
            />
          ) : null}
        </>
      )}
    </SettingsGroup>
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
  const mate = useMateFaceOf(projectId);
  return (
    <SpendRow
      lead={<ProjectFace mate={mate} />}
      listed={project !== null}
      name={project?.name ?? billedAs ?? "A project no longer listed"}
      share={share}
      top={top}
      usd={usd}
    />
  );
}

/** One row of the month by project: its face and name, its share as a bar, its cost and share. */
function SpendRow({
  lead,
  name,
  listed,
  usd,
  top,
  share,
}: {
  readonly lead: ReactNode;
  readonly name: string;
  /** A project the person no longer sees, or one deleted since, or no project, reads greyed. */
  readonly listed: boolean;
  readonly usd: number;
  readonly top: number;
  readonly share: number;
}): JSX.Element {
  return (
    <div className="flex min-h-14 items-center gap-3 px-5 py-2">
      <span className="flex flex-none">{lead}</span>
      {/* A project the person no longer sees, or one deleted since, still cost what it cost. */}
      <span
        className={cn(
          "min-w-0 flex-1 truncate font-medium text-body sm:w-56 sm:flex-none phone:line-clamp-2 phone:whitespace-normal",
          listed ? "text-foreground" : "text-muted-foreground",
        )}
      >
        {name}
      </span>
      <Meter
        className="hidden flex-1 sm:block"
        color="var(--color-spend-compute)"
        size="md"
        value={top > 0 ? Math.max(0.02, usd / top) : 0}
      />
      <span className="w-20 shrink-0 text-right font-medium text-body">
        <MoneyRow usd={usd} />
      </span>
      <Text className="w-9 shrink-0 text-right" variant="meta">
        {share < 1 ? "<1%" : `${String(share)}%`}
      </Text>
    </div>
  );
}
