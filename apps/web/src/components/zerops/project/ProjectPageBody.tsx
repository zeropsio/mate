import { Link } from "@tanstack/react-router";
import { displayChangeTitle, type FlowPullRequest } from "@t3tools/client-runtime/zerops";
import { ArrowUpRightIcon, ChevronRightIcon } from "lucide-react";
import { Fragment, type ReactNode } from "react";

import { Dot } from "~/components/ui/dot";
import { InlineButton } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { RealName } from "~/components/ui/real-name";
import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";
import { ComingMateFace, matesOf, type FlowMateEntry } from "../projects/flowSteps";
import { type PlaceLine } from "../projects/projectCard.logic";
import { comingMateLine } from "../projects/projectsView.logic";
import type {
  ComingBirthRow,
  ProjectsFlowGroup,
  ZeropsProjectsFlowProps,
} from "../projects/ZeropsProjectsFlow";
import { AddMateCard, ComingMateCard, MateCards } from "../system/MateCard";
import { placeLineView } from "../system/PlaceLine.logic";
import { BROUGHT_SHOWN } from "./projectPage.logic";

export function OverviewPlaces({
  addressCounts,
  groupId,
  lines,
  brought,
  released,
  read,
}: {
  readonly addressCounts: ReadonlyMap<string, number>;
  readonly groupId: string;
  readonly lines: ReadonlyArray<PlaceLine>;
  readonly brought: ReadonlyArray<FlowPullRequest>;
  readonly released: string | undefined;
  readonly read: "reading" | "known" | "unavailable";
}) {
  if (lines.length === 0) {
    return (
      <Card data-zerops-surface="overview-places" size="sm" variant="slot">
        {read === "known" ? (
          <div className="grid gap-1">
            <Text render={<p />} variant="label">
              Not live yet
            </Text>
            <Text render={<p />} variant="remark">
              A Mate puts the project live once there is code.
            </Text>
          </div>
        ) : (
          <Text render={<p />} variant="remark">
            {read === "reading" ? "Reading places…" : "Places are unavailable."}
          </Text>
        )}
      </Card>
    );
  }
  return (
    <Card
      data-zerops-surface="overview-places"
      size="rows"
      tone={lines.some((line) => line.trouble) ? "failed" : undefined}
    >
      {lines.map((line) => (
        <OverviewPlaceRow
          addressCount={
            line.projectId === undefined ? undefined : addressCounts.get(line.projectId)
          }
          key={line.projectId ?? line.kind + line.name}
          groupId={groupId}
          line={line}
          brought={line.kind === "production" ? brought : []}
          released={line.kind === "production" ? released : undefined}
        />
      ))}
    </Card>
  );
}

function OverviewPlaceRow({
  addressCount,
  groupId,
  line,
  brought,
  released,
}: {
  readonly addressCount: number | undefined;
  readonly groupId: string;
  readonly line: PlaceLine;
  readonly brought: ReadonlyArray<FlowPullRequest>;
  readonly released: string | undefined;
}) {
  const view = placeLineView(line);
  const running = line.addressVersion?.release;
  const release = released ?? running;
  const active = release === undefined ? undefined : `runs ${release}`;
  const addressWords = view.addressLine.slice(1);
  const versionWords =
    release !== undefined && running !== undefined && running !== release
      ? [release, `runs ${running}`, ...addressWords.filter((word) => word !== running)]
      : addressWords;
  const words = [view.state, view.pill?.word, ...view.facts, ...versionWords]
    .filter((word) => word !== undefined)
    .map((word) =>
      active !== undefined && (word === active || word.startsWith(`${active} · `))
        ? `Running${word.slice(active.length)}`
        : word,
    );
  const summary = [...new Set(words)].join(" · ");
  const address = view.address ?? line.addresses[0];
  const more = Math.max(line.addresses.length, addressCount ?? 0) - 1;
  return (
    <div className="min-w-0 border-border [&+&]:border-t">
      <Row
        lead={<Dot tone={view.tone} />}
        line={summary || undefined}
        lineWraps
        meta={<ChevronRightIcon aria-hidden="true" className="size-4" />}
        pressable
        render={
          <Link
            params={{ groupId }}
            search={{
              tab: "places",
              ...(line.projectId === undefined ? {} : { place: line.projectId }),
            }}
            to="/group/$groupId/settings"
          />
        }
        size="sm"
        title={view.title}
      />
      {address === undefined && brought.length === 0 ? null : (
        <div className="-mt-0.5 grid min-w-0 gap-1 px-3 pb-2.5 ps-11">
          {address === undefined ? null : (
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
              <InlineButton
                className="min-w-0 max-w-full text-caption"
                render={<a href={address.url} rel="noreferrer" target="_blank" />}
                tone="muted"
              >
                <RealName className="break-all">{address.host}</RealName>
                <ArrowUpRightIcon aria-hidden="true" />
              </InlineButton>
              {more > 0 ? <Text variant="meta">+{more} more</Text> : null}
            </div>
          )}
          <Brought changes={brought} />
        </div>
      )}
    </div>
  );
}

function Brought({ changes }: { readonly changes: ReadonlyArray<FlowPullRequest> }) {
  if (changes.length === 0) return null;
  const more = changes.length - BROUGHT_SHOWN;
  return (
    <Text render={<p />} variant="remark">
      Brought {changes.slice(0, BROUGHT_SHOWN).map(displayChangeTitle).join(" · ")}
      {more > 0 ? ` · +${more} more` : null}
    </Text>
  );
}

export function OverviewMateCards({
  children,
  count,
  onAdd,
  unavailable,
}: {
  readonly children: ReactNode;
  readonly count: number | undefined;
  readonly onAdd: (() => void) | undefined;
  readonly unavailable: boolean;
}) {
  if (unavailable) {
    return (
      <Card size="sm" variant="slot">
        <Text render={<p />} variant="remark">
          Mates are unavailable.
        </Text>
      </Card>
    );
  }
  return (
    <>
      {count === undefined ? (
        <Text render={<p />} variant="remark">
          Reading Mates…
        </Text>
      ) : null}
      {count === 0 && onAdd === undefined ? (
        <Card size="sm" variant="slot">
          <div className="grid gap-1">
            <Text render={<p />} variant="label">
              No Mates yet
            </Text>
            <Text render={<p />} variant="remark">
              A Mate writes this project’s code in its own workspace.
            </Text>
          </div>
        </Card>
      ) : null}
      <MateCards>
        {children}
        {onAdd === undefined ? null : (
          <AddMateCard
            alone={false}
            line="Its own workspace and preview"
            onAdd={onAdd}
            why={null}
          />
        )}
      </MateCards>
    </>
  );
}

export function OverviewMateRows<T>({
  entry,
  props,
  keys,
}: {
  readonly entry: ProjectsFlowGroup<T>;
  readonly props: ZeropsProjectsFlowProps<T>;
  readonly keys: ReadonlyArray<{ readonly key: string; readonly projectId: string | null }>;
}) {
  const mates = matesOf(entry);
  return keys.map(({ key, projectId }) => {
    const mate = mates.find((candidate) => candidate.mate.projectId === (projectId ?? key));
    if (mate === undefined) return null;
    return mate.kind === "coming" ? (
      <ComingMate birth={props.renderComingBirth?.(mate.mate.projectId)} key={key} mate={mate} />
    ) : (
      <Fragment key={key}>
        {props.renderMate(mate.item, { layout: "page-card", parts: [], quiet: true })}
      </Fragment>
    );
  });
}

function ComingMate<T>({
  mate,
  birth,
}: {
  readonly mate: Extract<FlowMateEntry<T>, { kind: "coming" }>;
  readonly birth: ComingBirthRow | undefined;
}) {
  return (
    <ComingMateCard
      face={<ComingMateFace coming={mate.coming} size={64} />}
      line={birth?.line ?? comingMateLine(mate.coming)}
      menu={birth?.menu}
      name={mate.mate.name}
      onOpen={birth?.onOpen}
      stopped={birth?.stopped ?? false}
    />
  );
}
