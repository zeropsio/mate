/**
 * Settings › Coding agents, its first level: the person's Mates, those whose sign-in waits on them
 * first, each its face, its project and itself, and the agent it runs on. A row opens that Mate's
 * coding agents (`ProviderSettingsPanel`); Sign in opens the Mate's own page, where its agents are
 * signed in.
 */
import { Link } from "@tanstack/react-router";
import { ChevronRightIcon, MonitorIcon } from "lucide-react";

import { OpenCodeIcon } from "../Icons";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { EmptyState } from "../ui/empty";
import { Loading } from "../ui/loading";
import { LogoTile } from "../ui/logo-tile";
import { Row } from "../ui/row";
import { MateFace } from "../zerops/primitives/MateFace";
import { ZeropsAgentLogo } from "../zerops/ZeropsAgentLogo";
import type { CodingAgentMates, CodingAgentName, CodingAgentPlace } from "./codingAgentMates.logic";
import { SettingsGroup, SettingsLines, useSettingsSearchTarget } from "./settingsLayout";
import { searchableSetting } from "./settingsSearch";
import { useCodingAgentMates } from "./useCodingAgentMates";

export function CodingAgentsList() {
  return <CodingAgentsListView state={useCodingAgentMates()} />;
}

/** The page's first level, as its flow draws it. */
export function CodingAgentsListView({ state }: { readonly state: CodingAgentMates }) {
  const anchor = useSettingsSearchTarget<HTMLDivElement>(searchableSetting("providers").id);
  if (state.kind === "finding") {
    return (
      <div id={searchableSetting("providers").id} ref={anchor} tabIndex={-1}>
        <Card size="rows">
          <Loading height={240} label="Finding your Mates" shape="area" />
        </Card>
      </div>
    );
  }
  if (state.waiting.length === 0 && state.signedIn.length === 0) {
    return (
      <div id={searchableSetting("providers").id} ref={anchor} tabIndex={-1}>
        <Card size="rows">
          <EmptyState size="row">Your Mates’ coding agents will appear here.</EmptyState>
        </Card>
      </div>
    );
  }
  return (
    <>
      {state.waiting.length === 0 ? null : (
        <SettingsGroup
          bare
          count={state.waiting.length}
          id={searchableSetting("providers").id}
          title="Waiting for your sign-in"
        >
          <Places places={state.waiting} />
        </SettingsGroup>
      )}
      {state.signedIn.length === 0 ? null : (
        <SettingsGroup
          bare
          count={state.signedIn.length}
          id={state.waiting.length === 0 ? searchableSetting("providers").id : undefined}
          title="Signed in"
        >
          <Places places={state.signedIn} />
        </SettingsGroup>
      )}
    </>
  );
}

function Places({ places }: { readonly places: ReadonlyArray<CodingAgentPlace> }) {
  return (
    <SettingsLines>
      {places.map((place) => (
        <PlaceRow key={place.environmentId} place={place} />
      ))}
    </SettingsLines>
  );
}

/** A Mate's line: its face, its project and itself, its agent; the whole line opens its agents. */
function PlaceRow({ place }: { readonly place: CodingAgentPlace }) {
  // The person's Chief works on every project: its own is no name for it.
  const [first, second] =
    place.kind === "device"
      ? [place.label, undefined]
      : place.chief
        ? [place.name, "Every project"]
        : place.project === undefined
          ? [place.name, undefined]
          : [place.project, place.name];
  const named = second === undefined ? first : `${first} · ${second}`;
  const agent = place.kind === "device" ? undefined : place.agent;
  const more = place.kind === "device" ? 0 : place.moreAgents;
  return (
    <div className="px-2.5 py-1">
      <Row
        control={
          <>
            {place.kind === "mate" && place.signIn !== null ? (
              <Button
                aria-label={`Sign in ${named}’s coding agent`}
                className="relative"
                render={<Link {...place.signIn} />}
                size="sm"
                variant="secondary"
              >
                Sign in
              </Button>
            ) : null}
            {agent === undefined ? null : (
              <span className="flex w-36 items-center gap-2 text-body max-sm:w-auto">
                <AgentLogo agent={agent} />
                <span className="truncate max-sm:sr-only">{agent.name}</span>
                {more > 0 ? <Badge count>{`+${String(more)}`}</Badge> : null}
              </span>
            )}
            <ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />
          </>
        }
        controlStays
        lead={
          place.kind === "device" ? (
            <LogoTile size="md">
              <MonitorIcon aria-hidden="true" />
            </LogoTile>
          ) : (
            <MateFace
              mark={place.chief}
              shape={place.shape}
              size={32}
              state={place.asleep ? "sleep" : "idle"}
              tint={place.tint}
            />
          )
        }
        line={
          place.kind === "device"
            ? undefined
            : place.automated
              ? "The organization’s API key"
              : place.asleep
                ? "Asleep"
                : undefined
        }
        pressable
        size="md"
        title={
          // The words are the row's one link; its press reaches over the whole row, under Sign in.
          <Link
            aria-label={`${named}’s coding agents`}
            className="outline-none after:absolute after:inset-0 after:rounded-card focus-visible:after:ring-2 focus-visible:after:ring-ring"
            search={{ environmentId: place.environmentId }}
            to="/settings/providers"
          >
            {first}
            {second === undefined ? null : (
              <span className="font-normal text-muted-foreground"> · {second}</span>
            )}
          </Link>
        }
      />
    </div>
  );
}

function AgentLogo({ agent }: { readonly agent: CodingAgentName }) {
  return agent.id === "opencode" ? (
    <OpenCodeIcon aria-hidden="true" className="size-4 shrink-0" />
  ) : (
    <ZeropsAgentLogo
      agentId={agent.id}
      className="size-4 shrink-0"
      fallback={agent.name.charAt(0)}
    />
  );
}
