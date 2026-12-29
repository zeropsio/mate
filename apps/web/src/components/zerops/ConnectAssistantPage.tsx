/**
 * Where a person lets an app outside Mate use it (`/connect-assistant?request=…`), sent here by HQ
 * from the app's sign-in: signed in first, then back here. One calm card: the app's mark beside
 * Mate's, the question, the host its sign-in returns to, what it may do, Connect and Not now.
 * Connect waits inside its press, then the page leaves for where HQ says; Not now leaves for the
 * app's own way back. Only `https:` and this computer's `http:` addresses are followed
 * (`followedAddress`). One answer per document: the page opened again shows it.
 */
import { useNavigate } from "@tanstack/react-router";
import { LinkIcon } from "lucide-react";
import { useState } from "react";

import { type ConnectRequest, useAssistantConnect, useAssistantRequest } from "~/zerops/assistants";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";

import { AssistantMark } from "../assistants/AssistantMark";
import { MateMark } from "../MateMark";
import { Button } from "../ui/button";
import { Failure } from "../ui/failure";
import { LogoTile } from "../ui/logo-tile";
import { RadioCard, RadioGroup } from "../ui/radio-group";
import { Spinner, SpinnerOver } from "../ui/spinner";
import { StatusPage } from "../ui/status-page";
import { Text } from "../ui/text";
import { type AssistantNamed, assistantNamed, followedAddress } from "./connectAssistant.logic";

/** What the page shows. */
export type ConnectAssistantShown =
  | { readonly kind: "opening" }
  | {
      readonly kind: "ask";
      readonly request: ConnectRequest;
      /** Connect was pressed: it waits inside its press until the page leaves. */
      readonly connecting: boolean;
      readonly failure: string | null;
    }
  /** HQ took it, and gave an address the page does not follow. */
  | { readonly kind: "connected"; readonly request: ConnectRequest }
  /** HQ does not take the request: not its own, or too old. `request` where it was read before. */
  | { readonly kind: "stale"; readonly request: ConnectRequest | null }
  | { readonly kind: "off" }
  | { readonly kind: "away" };

/** This document's last answer, by request, for every mount of the page. */
let answer: { readonly request: string; readonly shown: ConnectAssistantShown } | null = null;

const GENERIC_APP = "the app you came from";

export function ConnectAssistantPage({ request }: { readonly request: string | null }) {
  const organization = useZeropsSession().activeOrganization;
  const connectAs = useAssistantConnect(request);
  const navigate = useNavigate();
  const { read, again } = useAssistantRequest(request);
  const [said, setSaid] = useState(answer?.request === request ? answer.shown : null);
  const [connecting, setConnecting] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const say = (shown: ConnectAssistantShown) => {
    if (request !== null) answer = { request, shown };
    setSaid(shown);
  };

  const shown: ConnectAssistantShown =
    said ??
    (request === null
      ? { kind: "stale", request: null }
      : read.state === "known"
        ? { kind: "ask", request: read.request, connecting, failure }
        : read.state === "stale"
          ? { kind: "stale", request: null }
          : read.state === "off"
            ? { kind: "off" }
            : read.state === "failed"
              ? { kind: "away" }
              : { kind: "opening" });

  const connect = async (mayAsk: boolean) => {
    if (connectAs === null || read.state !== "known") return;
    setConnecting(true);
    setFailure(null);
    const answered = await connectAs(mayAsk);
    if (answered.kind === "connected") {
      const to = followedAddress(answered.returnUrl);
      // The press keeps waiting while the page leaves.
      if (to !== null) return window.location.assign(to);
    }
    setConnecting(false);
    switch (answered.kind) {
      case "connected":
        return say({ kind: "connected", request: read.request });
      case "stale":
        return say({ kind: "stale", request: read.request });
      case "off":
        return say({ kind: "off" });
      case "failed":
        return setFailure(answered.words);
    }
  };

  const notNow = () => {
    const to = read.state === "known" ? followedAddress(read.request.declineUrl) : null;
    if (to !== null) window.location.assign(to);
    else void navigate({ to: "/" });
  };

  return (
    <ConnectAssistantView
      onAgain={again}
      onConnect={(mayAsk) => void connect(mayAsk)}
      onNotNow={notNow}
      organization={organization?.name ?? null}
      shown={shown}
    />
  );
}

/** The app's mark beside Mate's. */
function Marks({ named }: { readonly named: AssistantNamed }) {
  return (
    <span className="flex items-center gap-3">
      <AssistantMark backed={named.backed} name={named.lead} size="xl" />
      <LinkIcon aria-hidden="true" className="size-4 text-muted-foreground" />
      <LogoTile size="xl">
        <MateMark />
      </LogoTile>
    </span>
  );
}

export function ConnectAssistantView({
  shown,
  organization,
  onConnect,
  onNotNow,
  onAgain,
}: {
  readonly shown: ConnectAssistantShown;
  readonly organization: string | null;
  readonly onConnect: (mayAsk: boolean) => void;
  readonly onNotNow: () => void;
  readonly onAgain: () => void;
}) {
  switch (shown.kind) {
    case "opening":
      return (
        <StatusPage
          data-connect-assistant="opening"
          mark={<Spinner size="md" />}
          title="Opening…"
        />
      );
    case "ask":
      return (
        <AskCard
          // A request read again starts from its own wish.
          key={`${shown.request.returnHost}:${String(shown.request.mayAsk)}`}
          onConnect={onConnect}
          onNotNow={onNotNow}
          organization={organization}
          shown={shown}
        />
      );
    case "connected": {
      const named = assistantNamed(shown.request);
      return (
        <StatusPage
          data-connect-assistant="connected"
          mark={<Marks named={named} />}
          title={`${named.lead} is connected`}
        >
          <p>Go back to {named.lead}.</p>
        </StatusPage>
      );
    }
    case "stale":
      return (
        <StatusPage data-connect-assistant="stale" title="This link is too old">
          <p>
            Start again in{" "}
            {shown.request === null ? GENERIC_APP : assistantNamed(shown.request).lead}.
          </p>
        </StatusPage>
      );
    case "off":
      return (
        <StatusPage
          data-connect-assistant="off"
          title={`${organization ?? "Your organization"} has turned off connected apps`}
        >
          <p>An Owner or Admin can turn them on again.</p>
        </StatusPage>
      );
    case "away":
      return (
        <StatusPage
          actions={<Button onClick={onAgain}>Try again</Button>}
          data-connect-assistant="away"
          title="Mate's servers aren't reachable"
        />
      );
  }
}

function AskCard({
  shown,
  organization,
  onConnect,
  onNotNow,
}: {
  readonly shown: Extract<ConnectAssistantShown, { readonly kind: "ask" }>;
  readonly organization: string | null;
  readonly onConnect: (mayAsk: boolean) => void;
  readonly onNotNow: () => void;
}) {
  const { request, connecting, failure } = shown;
  const named = assistantNamed(request);
  const [mayAsk, setMayAsk] = useState(request.mayAsk);
  return (
    <StatusPage
      actions={
        <>
          <Button disabled={connecting} onClick={() => onConnect(mayAsk)}>
            <SpinnerOver waitsFor={connecting ? "Connecting" : undefined}>Connect</SpinnerOver>
          </Button>
          <Button disabled={connecting} onClick={onNotNow} variant="ghost">
            Not now
          </Button>
        </>
      }
      data-connect-assistant="ask"
      footer={failure === null ? null : <Failure cause={failure} size="line" />}
      mark={<Marks named={named} />}
      title={`Let ${named.lead} use Mate${organization === null ? "" : ` in ${organization}`}?`}
    >
      {named.line === null ? null : <p>{named.line}</p>}
      {request.mayAsk ? (
        <RadioGroup
          className="w-full"
          disabled={connecting}
          onValueChange={(value) => setMayAsk(value === "ask")}
          value={mayAsk ? "ask" : "look"}
        >
          <RadioCard title="See my projects and ask my Mates" value="ask" />
          <RadioCard title="Only see my projects" value="look" />
        </RadioGroup>
      ) : (
        <p>It only asks to see your projects.</p>
      )}
      <Text render={<p />} variant="remark">
        It gets what your Mates answer, with their pictures. It can't accept, merge or release.
      </Text>
    </StatusPage>
  );
}
