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
import { useEffect, useId, useRef } from "react";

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
import { listWords, oneOrMany } from "@t3tools/shared/listWords";
import {
  atCloudflare,
  dnsProvider,
  domainFaceWords,
  domainProblem,
  domainsToAdd,
  normalizeDomain,
  recordsFound,
  registeredDomain,
  removeWaitsFor,
  needsRecords,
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

/** What the person types in the add form: theirs until they cancel or Zerops takes the add. */
export interface DomainDraft {
  readonly typed: string;
  readonly twin: boolean;
  /** The service they chose among several (`targetValue`); empty until they do. */
  readonly target: string;
}

export const EMPTY_DRAFT: DomainDraft = { typed: "", twin: true, target: "" };

/** Our own add, drawn before the routings hold it. */
const isOwn = (domain: AddressDomain) => domain.routingId.startsWith("own:");

export function AddressesDomains({
  adding: formOpen,
  ctx,
  domain,
  draft,
  place,
  mode,
  opened,
  removed,
  setAdding,
  setDraft,
  setMode,
  setOpen,
  onOwnIpv4,
  inviting,
}: {
  /** The person opened the add form; it is drawn while the place can take a domain. */
  readonly adding: boolean;
  readonly ctx: AddressesContext;
  readonly domain: string | undefined;
  readonly draft: DomainDraft;
  readonly place: PlaceAddresses;
  readonly mode: WebMode;
  /** The domains the person holds open, by name: only their presses change it. */
  readonly opened: ReadonlySet<string>;
  readonly removed: ReadonlyArray<{ readonly control: string; readonly domainName: string }>;
  readonly setAdding: (adding: boolean) => void;
  readonly setDraft: (draft: DomainDraft) => void;
  readonly setMode: (mode: WebMode) => void;
  readonly setOpen: (domainName: string, open: boolean) => void;
  readonly onOwnIpv4: (() => void) | undefined;
  readonly inviting: boolean;
}) {
  const serves = place.webTargets.length > 0;
  const adding = ctx.canWrite && serves && formOpen;
  // The add the form is sending is the form's: its row is drawn once Zerops took it, not beside it.
  const domains = adding ? place.domains.filter((each) => !isOwn(each)) : place.domains;
  const none = domains.length === 0;
  // The form alone, over no domain yet, draws no card of rows under it.
  const holds = !none || !serves || removed.length > 0 || (inviting && !adding);
  return (
    <AddressesSection
      action={
        ctx.canWrite && serves ? (
          <Button
            disabled={ctx.hold || adding}
            onClick={() => setAdding(true)}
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
            draft={draft}
            existing={place.domains
              .filter((domain) => !isOwn(domain))
              .map((domain) => domain.domainName)}
            onDone={() => {
              setAdding(false);
              setDraft(EMPTY_DRAFT);
            }}
            onTaken={(name) => {
              // Taken: the form gives way to the domain's row, open on what to set at the DNS.
              setOpen(name, true);
              setAdding(false);
              setDraft(EMPTY_DRAFT);
            }}
            setDraft={setDraft}
            targets={place.webTargets}
          />
        ) : undefined
      }
      part="domains"
      title="Your domains"
    >
      {holds ? (
        <>
          {removed.map(({ control, domainName }) => (
            <Row
              control={
                <Button onClick={() => ctx.forget(control)} size="sm" variant="ghost">
                  Dismiss
                </Button>
              }
              controlStays
              data-addresses-removed={domainName}
              key={control}
              line="Zerops removed it. Delete its DNS records at your DNS provider."
              size="sm"
              title={`${domainName} removed`}
            />
          ))}
          {none ? (
            !serves ? (
              <Row size="sm" title={`Nothing in ${ctx.placeName} serves web pages yet`} />
            ) : inviting && !adding && removed.length === 0 ? (
              <Row
                line={`Point a domain you own at ${ctx.placeName}`}
                size="sm"
                title="No domain yet"
              />
            ) : null
          ) : (
            byRouting(domains).flatMap((group) =>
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
                  open={opened.has(entry.domainName)}
                  setMode={setMode}
                  setOpen={(open) => setOpen(entry.domainName, open)}
                />
              )),
            )
          )}
        </>
      ) : null}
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
  open: held,
  setMode,
  setOpen,
}: {
  readonly ctx: AddressesContext;
  readonly domain: AddressDomain;
  readonly focus: boolean;
  readonly group: ReadonlyArray<AddressDomain>;
  readonly ips: PlaceAddresses["ips"];
  readonly mode: WebMode;
  readonly onOwnIpv4: (() => void) | undefined;
  /** The person holds it open (`opened`): a read never closes it. */
  readonly open: boolean;
  readonly setMode: (mode: WebMode) => void;
  readonly setOpen: (open: boolean) => void;
}) {
  const own = isOwn(domain);
  const live = domain.face === "live";
  const opening = domain.face === "adding";
  const removing = domain.face === "removing";
  const asking =
    ctx.canWrite && !removing && mode.kind === "remove" && mode.domainName === domain.domainName;
  const waitsFor = removeWaitsFor(domain, group);
  const face = domainFaceWords(domain.face);
  const removeControl = `remove:${domain.domainName}`;
  const checkControl = `check:${domain.routingId}`;
  // How this row's last press ended where it did not do what it was for, said here.
  const stopped = [removeControl, checkControl].flatMap((control) => {
    const words = ctx.trouble.get(control);
    return words === undefined ? [] : [{ control, words }];
  });
  // A domain on its way out holds nothing under its name to open.
  const bare = removing && stopped.length === 0;
  const open = !bare && (held || asking);
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focus) row.current?.scrollIntoView({ block: "nearest" });
  }, [focus]);

  return (
    <AddressesGroup data={domain.routingId} ref={row}>
      <Collapsible onOpenChange={setOpen} open={open}>
        <CollapsibleTrigger
          disabled={bare}
          render={
            <Row
              holdLine
              data-addresses-row={domain.domainName}
              line={
                (live && stopped.length === 0) || (open && !removing) ? undefined : (
                  <span className="inline-flex items-center gap-1.5">
                    <Dot
                      size="sm"
                      tone={
                        stopped.length > 0 || face.tone === "fail"
                          ? "danger"
                          : face.tone === "warn"
                            ? "warning"
                            : "neutral"
                      }
                    />
                    {stopped.length > 0 && !open ? "Needs a look" : face.word}
                  </span>
                )
              }
              meta={
                bare ? undefined : (
                  <ChevronDownIcon
                    aria-hidden="true"
                    className={open ? "size-4 rotate-180" : "size-4"}
                  />
                )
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
                line={listWords([...new Set(domain.targets.map(({ serviceName }) => serviceName))])}
                url={domain.url}
              />
            </div>
          ) : null}
          <GroupBody>
            {live || removing ? null : (
              <DomainJourney ctx={ctx} domain={domain} ips={ips} onOwnIpv4={onOwnIpv4} />
            )}
            {stopped.map(({ control, words }) => (
              <div className="flex min-w-0 flex-wrap items-center gap-2" key={control}>
                <Text role="alert" variant="error">
                  {words}
                </Text>
                <Button onClick={() => ctx.forget(control)} size="sm" variant="ghost">
                  Dismiss
                </Button>
              </div>
            ))}
            {asking ? (
              <Confirm
                busy={false}
                cancel="Cancel"
                confirm="Remove domain"
                destructive
                disabled={ctx.hold || waitsFor !== null}
                onCancel={() => setMode({ kind: "list" })}
                onConfirm={() => {
                  // The press is the confirmation's end: from here the row says only how the
                  // removal stands (Removing…, then gone, or why Zerops refused it).
                  const removing = group.filter((entry) => entry.face === "removing");
                  setMode({ kind: "list" });
                  ctx.forget(removeControl);
                  void ctx.onWrite(removeWrite(domain, ctx.projectId, removing));
                }}
                title={`Remove ${domain.domainName}?`}
              >
                <p>
                  It stops answering once Zerops removes it. Then delete its DNS records at your DNS
                  provider.
                </p>
              </Confirm>
            ) : ctx.canWrite && !own && !removing ? (
              <div className="flex flex-wrap items-center gap-2">
                {live || opening ? null : <CheckNow ctx={ctx} domain={domain} group={group} />}
                <Button
                  disabled={ctx.hold || waitsFor !== null}
                  onClick={() => {
                    setOpen(true);
                    setMode({ kind: "remove", domainName: domain.domainName });
                  }}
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
  const waiting = domain.face === "adding" || needsRecords(domain.face);
  const failed = domain.face === "certificate-failed";
  const cloudflare = atCloudflare(dnsProvider(domain.nameServers));
  return (
    <Journey>
      {waiting ? (
        <RecordsStage ctx={ctx} domain={domain} ips={ips} onOwnIpv4={onOwnIpv4} />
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
      ) : domain.sslEnabled ? (
        <Stage
          state={waiting ? "next" : "busy"}
          title={waiting ? "Zerops adds free HTTPS" : "Zerops is getting its HTTPS certificate"}
        />
      ) : null}
      <Stage state="next" title="Domain goes live" />
    </Journey>
  );
}

/**
 * The stage that waits for the person: where the domain's DNS is kept, the records to add there,
 * and what Zerops's last look found. Zerops looks again by itself; Check now asks it at once.
 */
function RecordsStage({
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
  const domains = [domain];
  const { records, bothRequired, cnames, certificates } = domain.dns;
  const first = domain;
  const own = isOwn(first);
  const beside = domains.map((domain) => domain.domainName);
  const root = listWords([...new Set(beside.map((name) => registeredDomain(name, beside)))]);
  const provider = dnsProvider(first.nameServers);
  const elsewhere = domains.filter((domain) => domain.face === "elsewhere");
  const count = records.length + certificates.length;
  const found = recordsFound(domains, records);
  const busy = ctx.busy.has(`check:${first.routingId}`);
  const checkedAgo = agoWords(first.checkedAt, ctx.nowMs, { style: "sentence" });
  const checked = checkedAgo === undefined ? undefined : `Checked ${checkedAgo}`;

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
      title={oneOrMany(
        count,
        `Add this record to ${root}'s DNS`,
        `Add these records to ${root}'s DNS`,
      )}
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
          {ctx.placeName}.{" "}
          {atCloudflare(provider)
            ? "Cloudflare's proxy answers for it: set each record's Proxy status to DNS only."
            : "Replace the records it has with these."}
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
          {busy || first.face === "checking"
            ? "Zerops is looking them up…"
            : first.face === "setting-up"
              ? "Zerops is putting it in place. You can add the records now."
              : checked === undefined
                ? "Not looked up yet."
                : elsewhere.length > 0
                  ? `${checked}: it points elsewhere.`
                  : found.size === 0
                    ? `${checked}: not found yet.`
                    : `${checked}: ${found.size} of ${records.length} address records found.`}
        </Text>
      )}
    </Stage>
  );
}

/** The latest look of the platform at a routing's domains, as its rows say it. */
function lastCheckedAt(group: ReadonlyArray<AddressDomain>): string | undefined {
  let latest: string | undefined;
  for (const { checkedAt } of group)
    if (
      checkedAt !== undefined &&
      (latest === undefined || Date.parse(checkedAt) > Date.parse(latest))
    )
      latest = checkedAt;
  return latest;
}

/**
 * The press that has the platform look a routing's domains up again: under way until the
 * routing's rows carry a look newer than the one they had when pressed.
 */
function CheckNow({
  ctx,
  domain,
  group,
}: {
  readonly ctx: AddressesContext;
  readonly domain: AddressDomain;
  readonly group: ReadonlyArray<AddressDomain>;
}) {
  const control = `check:${domain.routingId}`;
  const busy = ctx.busy.has(control);
  return (
    <Button
      disabled={busy || ctx.hold}
      onClick={() => {
        ctx.forget(control);
        const before = lastCheckedAt(group);
        void ctx.onWrite({
          kind: "check-domain-dns",
          projectId: ctx.projectId,
          routingId: domain.routingId,
          ...(before === undefined ? {} : { lastCheckedAt: before }),
        });
      }}
      size="sm"
      variant="secondary"
    >
      {busy ? <Spinner aria-hidden="true" /> : null}
      {busy ? "Checking…" : "Check now"}
    </Button>
  );
}

function AddDomainForm({
  ctx,
  draft,
  existing,
  targets,
  onDone,
  onTaken,
  setDraft,
}: {
  readonly ctx: AddressesContext;
  /** What the person typed and chose: the page's, so no read or answer takes it away. */
  readonly draft: DomainDraft;
  /** The place's domains, our own add under way not among them. */
  readonly existing: ReadonlyArray<string>;
  readonly targets: ReadonlyArray<ServicePortChoice>;
  readonly onDone: () => void;
  /** Zerops took the add of these domains: the form is done, the first one's row opens. */
  readonly onTaken: (domainName: string) => void;
  readonly setDraft: (draft: DomainDraft) => void;
}) {
  const revealed = useRevealed<HTMLFormElement>();
  const id = useId();
  const { typed, twin, target } = draft;
  const busy = ctx.busy.has("add-domain");
  const name = normalizeDomain(typed);
  // While it is sent, the routing Zerops lists may be the form's own: never called a duplicate.
  const problem = busy ? null : domainProblem(name, existing, ctx.placeName);
  const offered = wwwTwin(name);
  const domains = domainsToAdd(name, twin, existing);
  // The service the person chose stays theirs: one that left is no longer chosen, and another is
  // never put in its place (a domain put on the wrong service shows the wrong pages to everyone).
  // A lone service is the one only while the person chose none.
  const chosen =
    target !== ""
      ? targets.find((each) => targetValue(each) === target)
      : targets.length === 1
        ? targets[0]
        : undefined;
  const choiceLeft = target !== "" && chosen === undefined;
  const choosing = targets.length > 1 || choiceLeft;
  const ready = name !== "" && problem === null && chosen !== undefined;
  const refused = ctx.trouble.get("add-domain");
  // Why the last add failed is this form's: it goes with the form, and once the person edits.
  const { forget } = ctx;
  useEffect(() => () => forget("add-domain"), [forget]);
  const add = () => {
    if (!ready || busy) return;
    void ctx
      .onWrite({
        kind: "add-domain",
        projectId: ctx.projectId,
        domains,
        serviceId: chosen.serviceId,
        port: chosen.port,
      })
      .then((taken) => {
        if (taken) onTaken(domains[0] ?? name);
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
          choosing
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
            disabled={busy}
            id={`${id}-domain`}
            onChange={(event) => {
              setDraft({ ...draft, typed: event.target.value });
              forget("add-domain");
            }}
            placeholder="yourshop.com"
            spellCheck={false}
            value={typed}
          />
        </div>
        {choosing ? (
          <div className="grid gap-1.5">
            <Label>Opens</Label>
            <Select
              disabled={busy}
              items={targets.map((each) => ({
                value: targetValue(each),
                label: targetLabel(each, targets),
              }))}
              onValueChange={(value) => {
                if (typeof value === "string") setDraft({ ...draft, target: value });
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
            {choiceLeft ? (
              <Text render={<p />} variant="error">
                The service you chose no longer serves web pages. Choose another.
              </Text>
            ) : null}
          </div>
        ) : null}
      </div>
      {problem !== null ? (
        <Text render={<p />} variant="error" role="alert">
          {problem}
        </Text>
      ) : offered === null || existing.includes(offered) ? null : (
        <label className="inline-flex cursor-pointer items-center gap-2 text-body">
          <Checkbox
            checked={twin}
            disabled={busy}
            onCheckedChange={(on) => setDraft({ ...draft, twin: on === true })}
          />
          Also {offered}
        </label>
      )}
      {refused === undefined ? null : (
        <Text render={<p />} variant="error" role="alert">
          {refused}
        </Text>
      )}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <Button disabled={!ready || busy || ctx.hold} size="sm" type="submit">
          {busy ? <Spinner aria-hidden="true" /> : null}
          {busy
            ? `Adding ${name}…`
            : name === "" || problem !== null
              ? "Add domain"
              : `Add ${name}`}
        </Button>
        <Button disabled={busy} onClick={onDone} size="sm" type="button" variant="ghost">
          Cancel
        </Button>
      </div>
    </Card>
  );
}

const targetValue = (target: ServicePortChoice | undefined) =>
  target === undefined ? "" : `${target.serviceId}:${target.port}`;
