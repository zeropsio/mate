/**
 * The page's *Your domains*: the place's own domains, each with where it leads and how far it is
 * from answering. One that is not live yet carries its way there under it, stage by stage: the
 * records to add at the person's DNS provider as that provider's form takes them, ticked off as
 * the platform finds them; the https certificate Zerops gets next; and going live. A place with
 * no domain offers the add form from the section's action. Removing a domain asks first.
 */
import type {
  AddressDomain,
  PlaceAddresses,
  ServicePortChoice,
} from "@t3tools/client-runtime/data/projections/place";
import { agoWords } from "@t3tools/shared/timeWords";
import { ArrowUpRightIcon, ChevronDownIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { Checkbox } from "../../ui/checkbox";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../../ui/collapsible";
import { Dot } from "../../ui/dot";
import { Input } from "../../ui/input";
import { Label } from "../../ui/label";
import { Row } from "../../ui/row";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../../ui/select";
import { Spinner } from "../../ui/spinner";
import { namesWords } from "~/lib/namesWords";
import {
  atCloudflare,
  dnsProvider,
  domainFaceWords,
  domainProblem,
  domainsToAdd,
  normalizeDomain,
  recordsFound,
  recordsOf,
  registeredDomain,
  removeWaitsFor,
  removeWrite,
  wwwTwin,
} from "./addresses.logic";
import {
  AddressHostRow,
  Confirm,
  GroupBody,
  Journey,
  AddressesGroup,
  AddressesSection,
  Stage,
  useRevealed,
  type AddressesContext,
} from "./AddressesBits";
import { DnsRecords } from "./DnsRecords";
import { RealName } from "~/components/ui/real-name";
import { Text } from "~/components/ui/text";

export type WebMode =
  | { readonly kind: "list" }
  | { readonly kind: "add-domain" }
  | { readonly kind: "remove"; readonly domainName: string }
  | { readonly kind: "close-zerops"; readonly serviceId: string };

/** The domains a routing holds, in the order the page lists them: by its first domain. */
function byRouting(domains: ReadonlyArray<AddressDomain>) {
  const groups = new Map<string, AddressDomain[]>();
  for (const domain of domains) {
    const group = groups.get(domain.routingId);
    if (group === undefined) groups.set(domain.routingId, [domain]);
    else group.push(domain);
  }
  return [...groups.values()].map((group) =>
    group.toSorted((left, right) => left.domainName.length - right.domainName.length),
  );
}

/** The service a target names, with its port only where the service serves the web on several. */
function targetLabel(
  target: Pick<ServicePortChoice, "serviceId" | "serviceName" | "port">,
  targets: ReadonlyArray<ServicePortChoice>,
) {
  const several = targets.filter((each) => each.serviceId === target.serviceId).length > 1;
  return several ? `${target.serviceName} · port ${target.port}` : target.serviceName;
}

const NEEDS_RECORDS = new Set<AddressDomain["face"]>(["adding", "dns", "elsewhere"]);

/** Our own add, drawn before the routings hold it. */
const isOwn = (domain: AddressDomain) => domain.routingId.startsWith("own:");

export function AddressesDomains({
  ctx,
  domain,
  place,
  mode,
  setMode,
  onOwnIpv4,
  inviting,
}: {
  readonly ctx: AddressesContext;
  readonly domain: string | undefined;
  readonly place: PlaceAddresses;
  readonly mode: WebMode;
  readonly setMode: (mode: WebMode) => void;
  readonly onOwnIpv4: (() => void) | undefined;
  readonly inviting: boolean;
}) {
  const none = place.domains.length === 0;
  const serves = place.webTargets.length > 0;
  const adding = ctx.canWrite && serves && mode.kind === "add-domain";
  return (
    <AddressesSection
      action={
        ctx.canWrite && serves ? (
          <Button
            disabled={ctx.hold || adding}
            onClick={() => setMode({ kind: "add-domain" })}
            size="sm"
            variant="secondary"
          >
            Add a domain…
          </Button>
        ) : undefined
      }
      lead={
        adding ? (
          <AddDomainForm
            ctx={ctx}
            existing={place.domains
              .filter((domain) => !isOwn(domain))
              .map((domain) => domain.domainName)}
            onDone={() => setMode({ kind: "list" })}
            onTaken={() => ctx.settle(mode)}
            targets={place.webTargets}
          />
        ) : undefined
      }
      part="domains"
      title="Your domains"
    >
      {none ? (
        !serves ? (
          <Row size="sm" title={`Nothing in ${ctx.placeName} serves web pages yet`} />
        ) : inviting && !adding ? (
          <Row
            line={`Point a domain you own at ${ctx.placeName}`}
            size="sm"
            title="No domain yet"
          />
        ) : null
      ) : (
        byRouting(place.domains).flatMap((group) =>
          group.map((entry) => (
            <DomainRow
              ctx={ctx}
              domain={entry}
              focus={domain === entry.domainName}
              group={group}
              ips={place.ips}
              key={entry.domainName}
              mode={mode}
              onOwnIpv4={onOwnIpv4}
              reveal={!adding && isOwn(entry) && group[0] === entry}
              setMode={setMode}
            />
          )),
        )
      )}
    </AddressesSection>
  );
}

function DomainRow({
  ctx,
  domain,
  focus,
  group,
  ips,
  mode,
  onOwnIpv4,
  reveal,
  setMode,
}: {
  readonly ctx: AddressesContext;
  readonly domain: AddressDomain;
  readonly focus: boolean;
  readonly group: ReadonlyArray<AddressDomain>;
  readonly ips: PlaceAddresses["ips"];
  readonly mode: WebMode;
  readonly onOwnIpv4: (() => void) | undefined;
  readonly reveal: boolean;
  readonly setMode: (mode: WebMode) => void;
}) {
  const [opened, setOpened] = useState(focus);
  const own = isOwn(domain);
  const live = domain.face === "live";
  const opening = domain.face === "adding";
  const removing = domain.face === "removing";
  const asking = ctx.canWrite && mode.kind === "remove" && mode.domainName === domain.domainName;
  const open = opened || reveal || asking;
  const waitsFor = removeWaitsFor(domain, group);
  const face = domainFaceWords(domain.face);
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focus || reveal) row.current?.scrollIntoView({ block: "nearest" });
  }, [focus, reveal]);

  return (
    <AddressesGroup data={domain.routingId} ref={row}>
      <Collapsible onOpenChange={setOpened} open={open}>
        <CollapsibleTrigger
          render={
            <Row
              holdLine
              data-addresses-row={domain.domainName}
              line={
                live || open ? undefined : (
                  <span className="inline-flex items-center gap-1.5">
                    <Dot
                      size="sm"
                      tone={
                        face.tone === "fail"
                          ? "danger"
                          : face.tone === "warn"
                            ? "warning"
                            : "neutral"
                      }
                    />
                    {face.word}
                  </span>
                )
              }
              meta={
                <ChevronDownIcon
                  aria-hidden="true"
                  className={open ? "size-4 rotate-180" : "size-4"}
                />
              }
              pressable
              render={<button type="button" />}
              size="sm"
              title={domain.domainName}
            />
          }
        />
        <CollapsiblePanel>
          {live ? (
            <div className="ps-3">
              <AddressHostRow
                host={domain.domainName}
                line={namesWords([
                  ...new Set(domain.targets.map(({ serviceName }) => serviceName)),
                ])}
                url={domain.url}
              />
            </div>
          ) : null}
          <GroupBody>
            {live || removing ? null : (
              <DomainJourney ctx={ctx} domain={domain} ips={ips} onOwnIpv4={onOwnIpv4} />
            )}
            {removing ? <Text variant="note">Removing…</Text> : null}
            {asking ? (
              <Confirm
                busy={ctx.busy.has(`remove:${domain.domainName}`)}
                cancel="Cancel"
                confirm="Remove domain"
                destructive
                disabled={ctx.hold || waitsFor !== null}
                onCancel={() => setMode({ kind: "list" })}
                onConfirm={() => {
                  const removing = group.filter((entry) => entry.face === "removing");
                  void ctx.onWrite(removeWrite(domain, ctx.projectId, removing)).then((taken) => {
                    if (taken) ctx.settle(mode);
                  });
                }}
                title={`Remove ${domain.domainName}?`}
              >
                <p>
                  It stops answering right away. You can remove its DNS records at your registrar.
                </p>
              </Confirm>
            ) : ctx.canWrite && !own && !removing ? (
              <div className="flex flex-wrap items-center gap-2">
                {live || opening ? null : <CheckNow ctx={ctx} domain={domain} />}
                <Button
                  disabled={ctx.hold || waitsFor !== null}
                  onClick={() => setMode({ kind: "remove", domainName: domain.domainName })}
                  size="sm"
                  variant="ghost"
                >
                  Remove…
                </Button>
                {waitsFor === null ? null : (
                  <Text variant="note">Wait until {waitsFor} is removed.</Text>
                )}
              </div>
            ) : null}
          </GroupBody>
        </CollapsiblePanel>
      </Collapsible>
    </AddressesGroup>
  );
}

/** How long the platform's own look counts as the answer still: older, and the page asks again. */
const CHECK_FRESH_MS = 10 * 60_000;

/**
 * A domain setup's way to answering, as three stages on one rail: the records at the person's
 * DNS provider, the https certificate, live. The one it stands at carries what it needs: the
 * records and the check that finds them, the wait for the certificate, or why that was refused.
 */
function DomainJourney({
  ctx,
  domain,
  ips,
  onOwnIpv4,
}: {
  readonly ctx: AddressesContext;
  readonly domain: AddressDomain;
  readonly ips: PlaceAddresses["ips"];
  readonly onOwnIpv4: (() => void) | undefined;
}) {
  const waiting = NEEDS_RECORDS.has(domain.face);
  const failed = domain.face === "certificate-failed";
  const cloudflare = atCloudflare(dnsProvider(domain.nameServers));
  return (
    <Journey>
      {waiting ? (
        <RecordsStage ctx={ctx} domains={[domain]} ips={ips} onOwnIpv4={onOwnIpv4} />
      ) : (
        <Stage state="done" title="DNS records found" />
      )}
      {failed ? (
        <Stage state="failed" title="Zerops couldn't get its HTTPS certificate">
          {domain.sslError === undefined ? null : (
            <Text render={<p />} variant="note">
              {domain.sslError}
            </Text>
          )}
          {cloudflare ? (
            <Text render={<p />} variant="note">
              On Cloudflare, set each record's Proxy status to DNS only, or SSL/TLS to Full
              (strict).
            </Text>
          ) : null}
        </Stage>
      ) : (
        <Stage
          state={waiting ? "next" : "busy"}
          title={waiting ? "Zerops adds free HTTPS" : "Zerops is getting its HTTPS certificate"}
        />
      )}
      <Stage state="next" title="Domain goes live" />
    </Journey>
  );
}

/**
 * The stage that waits for the person: where the domain's DNS is kept, the records to add there,
 * and the check that finds them. Shown for a setup the platform has not looked up for a while,
 * it asks for that look once by itself.
 */
function RecordsStage({
  ctx,
  domains,
  ips,
  onOwnIpv4,
}: {
  readonly ctx: AddressesContext;
  readonly domains: ReadonlyArray<AddressDomain>;
  readonly ips: PlaceAddresses["ips"];
  readonly onOwnIpv4: (() => void) | undefined;
}) {
  const { records, bothRequired, cnames, certificates } = recordsOf(domains, ips);
  const first = domains[0]!;
  const own = isOwn(first);
  const beside = domains.map((domain) => domain.domainName);
  const root = namesWords([...new Set(beside.map((name) => registeredDomain(name, beside)))]);
  const provider = dnsProvider(first.nameServers);
  const elsewhere = domains.filter((domain) => domain.face === "elsewhere");
  const count = records.length + certificates.length;
  const found = recordsFound(domains, records);
  const busy = ctx.busy.has(`check:${first.routingId}`);
  const checkedAgo = agoWords(first.checkedAt, ctx.nowMs, { style: "sentence" });
  const checked = checkedAgo === undefined ? undefined : `Checked ${checkedAgo}`;

  // One look of the platform's per shown setup, where its last is old: the person who added the
  // records and came back sees the answer without pressing. Never for a setup not looked up yet:
  // its first look is the platform's own, right after it is put in place. Asked quietly: nobody
  // pressed, so a refusal (a role that only reads) is not said under the control.
  const asked = useRef(false);
  const at = first.checkedAt === undefined ? Number.NaN : Date.parse(first.checkedAt);
  const stale = !Number.isNaN(at) && ctx.nowMs - at > CHECK_FRESH_MS;
  const { hold, onWrite, projectId } = ctx;
  const routingId = first.routingId;
  useEffect(() => {
    if (own || hold || !stale || asked.current) return;
    asked.current = true;
    void onWrite({ kind: "check-domain-dns", projectId, routingId }, { quiet: true });
  }, [hold, onWrite, own, projectId, routingId, stale]);

  return (
    <Stage
      action={
        provider.kind === "known" ? (
          <Button
            render={<a href={provider.url} rel="noreferrer" target="_blank" />}
            size="sm"
            variant="secondary"
          >
            Open {provider.name}
            <ArrowUpRightIcon />
          </Button>
        ) : null
      }
      state="you"
      title={
        count === 1 ? `Add this record to ${root}'s DNS` : `Add these records to ${root}'s DNS`
      }
    >
      {provider.kind === "known" ? null : (
        <Text render={<p />} variant="note">
          {provider.kind === "other" ? (
            <>
              You do this where {root}'s DNS is kept (its name server is{" "}
              <span className="text-foreground">
                <RealName>{provider.host}</RealName>
              </span>
              ).
            </>
          ) : provider.kind === "registry" ? (
            <>
              {root} has no DNS provider yet. If you haven't bought it, do that first: any domain
              registrar works.
            </>
          ) : (
            <>You do this where you bought {root}, in its DNS settings.</>
          )}
        </Text>
      )}
      {elsewhere.map((domain) => (
        <p className="text-status-attention-text text-caption" key={domain.domainName}>
          {domain.domainName} points at {domain.resolvedIps.join(", ")} now, which isn't{" "}
          {ctx.placeName}. Replace the records it has with these.
        </p>
      ))}
      {records.length === 0 ? (
        <Text render={<p />} variant="note">
          {ctx.placeName}'s IP addresses aren't read yet.
        </Text>
      ) : (
        <DnsRecords
          bothRequired={bothRequired}
          certificates={certificates}
          cloudflare={atCloudflare(provider)}
          cnames={cnames}
          found={found}
          records={records}
          {...(ips.ownV4 === undefined ? { ownIpv4: { onGet: onOwnIpv4 } } : {})}
        />
      )}
      {own ? null : (
        <Text data-addresses-checked="" render={<p />} variant="note">
          {busy
            ? "Looking them up…"
            : checked === undefined
              ? "Not looked up yet."
              : found.size === 0
                ? `${checked}: not found yet.`
                : `${checked}: ${found.size} of ${records.length} address records found.`}
        </Text>
      )}
    </Stage>
  );
}

/** The press that has the platform look a routing's domains up again. */
function CheckNow({
  ctx,
  domain,
}: {
  readonly ctx: AddressesContext;
  readonly domain: AddressDomain;
}) {
  const busy = ctx.busy.has(`check:${domain.routingId}`);
  return (
    <Button
      disabled={busy || ctx.hold}
      onClick={() =>
        void ctx.onWrite({
          kind: "check-domain-dns",
          projectId: ctx.projectId,
          routingId: domain.routingId,
        })
      }
      size="sm"
      variant="secondary"
    >
      {busy ? <Spinner aria-hidden="true" /> : null}
      Check now
    </Button>
  );
}

function AddDomainForm({
  ctx,
  existing,
  targets,
  onDone,
  onTaken,
}: {
  readonly ctx: AddressesContext;
  /** The place's domains, our own add under way not among them. */
  readonly existing: ReadonlyArray<string>;
  readonly targets: ReadonlyArray<ServicePortChoice>;
  readonly onDone: () => void;
  /** Zerops took the add: the form is done. */
  readonly onTaken: () => void;
}) {
  const revealed = useRevealed<HTMLFormElement>();
  const id = useId();
  const [typed, setTyped] = useState("");
  const [twin, setTwin] = useState(true);
  // What the person chose among several services; nothing until they do.
  const [target, setTarget] = useState("");
  const name = normalizeDomain(typed);
  const problem = domainProblem(name, existing, ctx.placeName);
  const offered = wwwTwin(name);
  const domains = domainsToAdd(name, twin, existing);
  // One service to open, and it is the one; of several the person says which, never the first
  // by name: a domain put on the wrong service shows the wrong pages to everyone. Read from the
  // services as they are now, so one that left is no longer chosen and a lone one always is.
  const chosen =
    targets.length === 1 ? targets[0] : targets.find((each) => targetValue(each) === target);
  const busy = ctx.busy.has("add-domain");
  const ready = name !== "" && problem === null && chosen !== undefined;
  // Why the last add failed is this form's: it goes with the form, and once the person edits.
  const { forget } = ctx;
  useEffect(() => () => forget("add-domain"), [forget]);
  const add = () => {
    if (!ready) return;
    void ctx
      .onWrite({
        kind: "add-domain",
        projectId: ctx.projectId,
        domains,
        serviceId: chosen.serviceId,
        port: chosen.port,
      })
      .then((taken) => {
        if (taken) onTaken();
      });
  };
  return (
    <Card
      data-addresses-form="add-domain"
      render={
        <form
          onSubmit={(event) => {
            event.preventDefault();
            add();
          }}
          ref={revealed}
        />
      }
      size="md"
      variant="flat"
    >
      <div
        className={
          targets.length > 1
            ? "grid grid-cols-[minmax(0,1fr)_minmax(0,0.6fr)] gap-3 max-sm:grid-cols-1"
            : "grid max-w-md gap-3"
        }
      >
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-domain`}>Your domain</Label>
          <Input
            aria-invalid={problem === null ? undefined : true}
            autoComplete="off"
            autoFocus
            id={`${id}-domain`}
            onChange={(event) => {
              setTyped(event.target.value);
              forget("add-domain");
            }}
            placeholder="yourshop.com"
            spellCheck={false}
            value={typed}
          />
        </div>
        {targets.length > 1 ? (
          <div className="grid gap-1.5">
            <Label>Opens</Label>
            <Select
              items={targets.map((each) => ({
                value: targetValue(each),
                label: targetLabel(each, targets),
              }))}
              onValueChange={(value) => {
                if (typeof value === "string") setTarget(value);
              }}
              value={chosen === undefined ? null : targetValue(chosen)}
            >
              <SelectTrigger aria-label="Opens">
                <SelectValue placeholder="Choose a service" />
              </SelectTrigger>
              <SelectPopup>
                {targets.map((each) => (
                  <SelectItem key={targetValue(each)} value={targetValue(each)}>
                    {targetLabel(each, targets)}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </div>
        ) : null}
      </div>
      {problem !== null ? (
        <Text render={<p />} variant="error" role="alert">
          {problem}
        </Text>
      ) : offered === null || existing.includes(offered) ? null : (
        <label className="inline-flex cursor-pointer items-center gap-2 text-body">
          <Checkbox checked={twin} onCheckedChange={(on) => setTwin(on === true)} />
          Also {offered}
        </label>
      )}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <Button disabled={!ready || busy || ctx.hold} size="sm" type="submit">
          {busy ? <Spinner aria-hidden="true" /> : null}
          {name === "" || problem !== null ? "Add domain" : `Add ${name}`}
        </Button>
        <Button onClick={onDone} size="sm" type="button" variant="ghost">
          Cancel
        </Button>
      </div>
    </Card>
  );
}

const targetValue = (target: ServicePortChoice | undefined) =>
  target === undefined ? "" : `${target.serviceId}:${target.port}`;
