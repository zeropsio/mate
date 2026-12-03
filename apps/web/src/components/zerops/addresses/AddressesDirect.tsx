/**
 * The sheet's *Direct connections*: the ports a place opens straight to the internet, for
 * connections that aren't web pages, each with the service it reaches, where a client connects
 * and who may, in plain words; *Open a port* and *Change who can connect* as one inline form,
 * closing one asking first. Who may connect is checked before
 * anything is sent: an IPv6 port takes only IPv6 ranges, a bare address is that address alone.
 */
import type { DirectPort, PlaceAddresses, ServicePortChoice } from "@t3tools/client-runtime/data";
import { EllipsisIcon, PlusIcon, ShieldIcon, XIcon } from "lucide-react";
import { useId, useState } from "react";

import { useMediaQuery } from "~/hooks/useMediaQuery";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { EmptyState } from "../../ui/empty";
import { Failure } from "../../ui/failure";
import { Input } from "../../ui/input";
import { Loading } from "../../ui/loading";
import { Label } from "../../ui/label";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../../ui/menu";
import { Radio, RadioGroup } from "../../ui/radio-group";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../../ui/select";
import { Spinner } from "../../ui/spinner";
import {
  firewallWords,
  normalizeRange,
  portFaceWords,
  portProblem,
  type IpType,
} from "./addresses.logic";
import {
  Confirm,
  Face,
  GroupBody,
  RealName,
  RowMeta,
  SheetGroup,
  SheetRow,
  SheetSection,
  Trouble,
  useRevealed,
  type SheetContext,
} from "./AddressesSheetBits";
import { CopyButton } from "~/components/ui/copy-button";
import { Text } from "~/components/ui/text";

export type DirectMode =
  | { readonly kind: "list" }
  | { readonly kind: "open-port" }
  | { readonly kind: "change-port"; readonly portId: string }
  | { readonly kind: "close-port"; readonly portId: string };

type Who = "only" | "except" | "everyone";

/** Where a port opens: one per IP type and number, ours before Zerops lists it and after. */
export const portKey = (port: DirectPort) => `${port.publicIpType}:${port.publicPort}`;

const whoOf = (port: DirectPort): Who =>
  port.firewallPolicy === "WHITELIST" ? "only" : port.ranges.length === 0 ? "everyone" : "except";

interface DirectControls {
  readonly ctx: SheetContext;
  readonly place: PlaceAddresses;
  readonly mode: DirectMode;
  readonly setMode: (mode: DirectMode) => void;
}

export function openPortControls({ ctx, place, mode, setMode }: DirectControls) {
  const opening = ctx.canWrite && mode.kind === "open-port";
  const read = place.portsState === "ready";
  const action =
    !ctx.canWrite || !read || opening || place.portTargets.length === 0 ? null : (
      <Button
        disabled={ctx.hold}
        onClick={() => setMode({ kind: "open-port" })}
        size="sm"
        variant="secondary"
      >
        <PlusIcon />
        Open a port
      </Button>
    );
  const lead = opening ? (
    <PortForm
      ctx={ctx}
      onDone={() => setMode({ kind: "list" })}
      onTaken={() => ctx.settle(mode)}
      ownV4={place.ips.ownV4 !== undefined}
      port={undefined}
      ports={place.ports}
      targets={place.portTargets}
    />
  ) : (
    <Trouble text={ctx.trouble.get("open-port")} />
  );
  return { action, lead, opening };
}

export function PortsReadNotice({
  state,
  placeName,
}: {
  readonly state: PlaceAddresses["portsState"];
  readonly placeName: string;
}) {
  if (state === "failed") return <Failure cause={`You can't see ${placeName}'s open ports.`} />;
  if (state === "reading")
    return <Loading count={1} label={`${placeName}'s open ports`} shape="rows" />;
  return null;
}

export function AddressesDirect(controls: DirectControls) {
  const { ctx, place } = controls;
  const { action, lead, opening } = openPortControls(controls);
  return (
    <SheetSection
      action={action}
      caption="For database tools and other apps that connect straight to a service, not through a web address."
      lead={lead}
      part="direct"
      title="Direct connections"
    >
      {place.portsState !== "ready" ? (
        <PortsReadNotice placeName={ctx.placeName} state={place.portsState} />
      ) : (
        <>
          {place.ports.map((port) => (
            <PortRow {...controls} key={portKey(port)} port={port} />
          ))}
          {place.ports.length > 0 || opening ? null : (
            <EmptyState size="row">
              {place.portTargets.length === 0
                ? `None of ${ctx.placeName}'s services can open a port directly.`
                : ctx.canWrite
                  ? "No open ports. Open one to connect a database tool from your computer."
                  : "No open ports."}
            </EmptyState>
          )}
        </>
      )}
    </SheetSection>
  );
}

export function PortRow({
  ctx,
  port,
  place,
  mode,
  setMode,
  byService,
}: DirectControls & {
  readonly port: DirectPort;
  readonly byService?: boolean;
}) {
  const key = `port:${port.id}`;
  const asking = ctx.canWrite && mode.kind === "close-port" && mode.portId === port.id;
  const own = port.id.startsWith("own:");
  const face = portFaceWords(port.face);
  const udp = port.internalProtocol === "udp" ? " · UDP" : "";
  const trouble = ctx.trouble.get(key);
  // A phone's row has no room for a service and where a client connects side by side: the address
  // goes under the name there and in the place's service groups, where it reads whole.
  const phone = useMediaQuery("max-sm");
  const addressBelow = phone || byService === true;
  if (ctx.canWrite && mode.kind === "change-port" && port.id === mode.portId) {
    return (
      <SheetGroup>
        <div className="p-3">
          <PortForm
            ctx={ctx}
            onDone={() => setMode({ kind: "list" })}
            onTaken={() => ctx.settle(mode)}
            ownV4={place.ips.ownV4 !== undefined}
            port={port}
            ports={place.ports}
            targets={place.portTargets}
          />
        </div>
      </SheetGroup>
    );
  }
  const where = (
    <span className="inline-flex min-w-0 items-center gap-1.5 font-normal text-muted-foreground">
      <span className="truncate font-mono text-caption">
        {port.address ?? `port ${port.publicPort}`}
      </span>
      {port.address === undefined ? null : <CopyButton label={port.address} value={port.address} />}
      {port.internalPort === port.publicPort && udp === "" ? null : (
        <RowMeta>
          {port.internalPort === port.publicPort ? "" : `→ port ${port.internalPort}`}
          {udp}
        </RowMeta>
      )}
    </span>
  );
  return (
    <SheetGroup data={`port:${port.publicPort}`}>
      <SheetRow
        data={`port:${port.publicPort}`}
        end={
          port.face === "live" ? (
            <Text className="inline-flex items-center gap-1.5 whitespace-nowrap" variant="note">
              <ShieldIcon aria-hidden="true" className="size-3.5" />
              {firewallWords(port.firewallPolicy, port.ranges)}
            </Text>
          ) : (
            <Face {...face} />
          )
        }
        more={
          !ctx.canWrite || own || port.face === "removing" ? null : (
            <Menu>
              <MenuTrigger
                render={
                  <Button
                    aria-label={`More for port ${port.publicPort}`}
                    size="icon-sm"
                    variant="ghost"
                  />
                }
              >
                <EllipsisIcon />
              </MenuTrigger>
              <MenuPopup align="end">
                <MenuItem
                  disabled={ctx.hold}
                  onClick={() => setMode({ kind: "change-port", portId: port.id })}
                >
                  Change who can connect
                </MenuItem>
                <MenuItem
                  disabled={ctx.hold}
                  onClick={() => setMode({ kind: "close-port", portId: port.id })}
                  variant="destructive"
                >
                  Close port {port.publicPort}
                </MenuItem>
              </MenuPopup>
            </Menu>
          )
        }
        name={
          <>
            {byService ? "Direct access" : <RealName>{port.serviceName}</RealName>}
            {addressBelow ? null : where}
          </>
        }
        sub={addressBelow ? where : undefined}
      />
      {trouble === undefined && !asking ? null : (
        <GroupBody>
          <Trouble text={trouble} />
          {asking ? (
            <Confirm
              busy={ctx.busy.has(key)}
              disabled={ctx.hold}
              cancel="Keep it open"
              confirm={`Close port ${port.publicPort}`}
              destructive
              onCancel={() => setMode({ kind: "list" })}
              onConfirm={() => {
                void ctx
                  .onWrite({ kind: "close-port", projectId: ctx.projectId, portRoutingId: port.id })
                  .then((taken) => {
                    if (taken) ctx.settle(mode);
                  });
              }}
              title={`Close port ${port.publicPort}?`}
            >
              <p>Anything connecting through it gets nothing from now on.</p>
            </Confirm>
          ) : null}
        </GroupBody>
      )}
    </SheetGroup>
  );
}

const targetValue = (target: Pick<ServicePortChoice, "serviceId" | "port"> | undefined) =>
  target === undefined ? "" : `${target.serviceId}:${target.port}`;

/** *Open a port*, or — given one — *Change who can connect* to it. */
function PortForm({
  ctx,
  port,
  ports,
  targets,
  ownV4,
  onDone,
  onTaken,
}: {
  readonly ctx: SheetContext;
  readonly port: DirectPort | undefined;
  readonly ports: ReadonlyArray<DirectPort>;
  readonly targets: ReadonlyArray<ServicePortChoice>;
  readonly ownV4: boolean;
  readonly onDone: () => void;
  readonly onTaken: () => void;
}) {
  const revealed = useRevealed<HTMLFormElement>();
  const id = useId();
  const [target, setTarget] = useState(() =>
    targetValue(
      port === undefined ? targets[0] : { serviceId: port.serviceId, port: port.internalPort },
    ),
  );
  const chosen = targets.find((each) => targetValue(each) === target) ?? targets[0];
  // A change keeps the port's own IP type: the form offers no other.
  const [ipType, setIpType] = useState<IpType>(
    port === undefined ? "IP_V6" : port.publicIpType === "IP_V4" ? "IP_V4" : "IP_V6",
  );
  // The service's own port where it is free on IPv6, else the person picks one.
  const [publicPort, setPublicPort] = useState(() => {
    const proposed = port?.publicPort ?? chosen?.port;
    return proposed === undefined || portProblem(String(proposed), "IP_V6", ports, port?.publicPort)
      ? ""
      : String(proposed);
  });
  const [who, setWho] = useState<Who>(port === undefined ? "only" : whoOf(port));
  const [ranges, setRanges] = useState<ReadonlyArray<string>>(
    port === undefined || port.ranges.length === 0 ? [""] : port.ranges,
  );
  const [problems, setProblems] = useState<ReadonlyArray<string>>([]);
  const key = port === undefined ? "open-port" : `port:${port.id}`;
  const busy = ctx.busy.has(key);

  const submit = () => {
    const found: string[] = [];
    const portWords = portProblem(publicPort, ipType, ports, port?.publicPort);
    if (portWords !== null) found.push(portWords);
    const typed = who === "everyone" ? [] : ranges.filter((range) => range.trim() !== "");
    const read = typed.map((range) => normalizeRange(range, ipType));
    for (const each of read) if (!each.ok) found.push(each.problem);
    if (who === "only" && typed.length === 0)
      found.push("Add at least one address, or choose Everyone.");
    const internal = port?.internalPort ?? chosen?.port;
    const serviceId = port?.serviceId ?? chosen?.serviceId;
    if (internal === undefined || serviceId === undefined) found.push("Choose a service.");
    setProblems(found);
    if (found.length > 0 || internal === undefined || serviceId === undefined) return;
    const write = {
      projectId: ctx.projectId,
      serviceId,
      publicIpType: ipType,
      publicPort: Number(publicPort.trim()),
      internalPort: internal,
      internalProtocol:
        (port?.internalProtocol ?? chosen?.protocol ?? "tcp") === "udp"
          ? ("udp" as const)
          : ("tcp" as const),
      firewallPolicy: who === "only" ? ("WHITELIST" as const) : ("BLACKLIST" as const),
      firewallIpRanges: read.flatMap((each) => (each.ok ? [each.range] : [])),
    };
    void ctx
      .onWrite(
        port === undefined
          ? { kind: "open-port", ...write }
          : { kind: "change-port", portRoutingId: port.id, ...write },
      )
      .then((taken) => {
        if (taken) onTaken();
      });
  };

  // Who is named sits under the choice that names them: only them, or everyone but them.
  const rangesList = (
    <div className="grid gap-1.5 ps-6">
      {ranges.map((range, index) => (
        // The list is the person's own, edited in place: its order is its identity.
        // oxlint-disable-next-line react/no-array-index-key
        <div className="flex items-center gap-1.5" key={index}>
          <Input
            aria-label={`Address ${index + 1}`}
            font="mono"
            onChange={(event) => {
              const next = [...ranges];
              next[index] = event.target.value;
              setRanges(next);
              ctx.forget(key);
            }}
            placeholder={ipType === "IP_V6" ? "e.g. 2001:db8::1" : "e.g. 198.51.100.20"}
            spellCheck={false}
            value={range}
          />
          <Button
            aria-label={`Remove address ${index + 1}`}
            onClick={() => setRanges(ranges.filter((_, at) => at !== index))}
            size="icon-sm"
            type="button"
            variant="ghost"
          >
            <XIcon />
          </Button>
        </div>
      ))}
      <div>
        <Button onClick={() => setRanges([...ranges, ""])} size="sm" type="button" variant="ghost">
          <PlusIcon />
          Add an address
        </Button>
      </div>
      <Text render={<p />} variant="note">
        {ipType === "IP_V6"
          ? "IPv6 addresses only. A bare address means that address alone (/128)."
          : "IPv4 addresses only. A bare address means that address alone (/32)."}
      </Text>
    </div>
  );
  const number = publicPort.trim() === "" ? "" : ` ${publicPort.trim()}`;
  const press = port === undefined ? `Open port${number}` : "Save";
  return (
    <Card
      data-addresses-form={port === undefined ? "open-port" : "change-port"}
      render={
        <form
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
          ref={revealed}
        />
      }
      size="md"
      variant={port === undefined ? "flat" : "inset"}
    >
      <div className="font-medium text-body">
        {port === undefined ? "Open a port" : `Who can connect to port ${port.publicPort}`}
      </div>
      {port === undefined ? (
        <div className="grid grid-cols-[minmax(0,1fr)_auto_7rem] items-end gap-3">
          <div className="grid gap-1.5">
            <Label>Service</Label>
            <Select
              items={targets.map((each) => ({
                value: targetValue(each),
                label: `${each.serviceName} · port ${each.port}`,
              }))}
              onValueChange={(value) => {
                if (typeof value !== "string") return;
                setTarget(value);
                const next = targets.find((each) => targetValue(each) === value);
                if (next !== undefined) setPublicPort(String(next.port));
              }}
              value={target}
            >
              <SelectTrigger aria-label="Service">
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {targets.map((each) => (
                  <SelectItem key={targetValue(each)} value={targetValue(each)}>
                    {each.serviceName} · port {each.port}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label>On</Label>
            <RadioGroup
              aria-label="On"
              className="flex-row"
              onValueChange={(value) => setIpType(value === "IP_V4" ? "IP_V4" : "IP_V6")}
              value={ipType}
            >
              <label className="inline-flex cursor-pointer items-center gap-2 text-body h-8">
                <Radio value="IP_V6" />
                IPv6 · free
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2 text-body h-8">
                <Radio disabled={!ownV4} value="IP_V4" />
                IPv4 · needs your own
              </label>
            </RadioGroup>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-port`}>Public port</Label>
            <Input
              id={`${id}-port`}
              inputMode="numeric"
              onChange={(event) => setPublicPort(event.target.value)}
              value={publicPort}
            />
          </div>
        </div>
      ) : null}
      {port === undefined ? (
        <Text render={<p />} variant="note">
          {ipType === "IP_V6" ? "An IPv6 port is reachable only from networks with IPv6. " : ""}
          {ownV4 ? "" : `IPv4 needs ${ctx.placeName}'s own IPv4. `}
          80 and 443 are kept for web addresses.
        </Text>
      ) : null}
      <div className="grid gap-2">
        <Label>Who can connect</Label>
        <RadioGroup
          aria-label="Who can connect"
          onValueChange={(value) =>
            setWho(value === "except" ? "except" : value === "everyone" ? "everyone" : "only")
          }
          value={who}
        >
          <label className="inline-flex cursor-pointer items-center gap-2 text-body">
            <Radio value="only" />
            <span>
              <b className="font-medium">Only these addresses</b>{" "}
              <Text variant="note">Recommended for a database.</Text>
            </span>
          </label>
          {who === "only" ? rangesList : null}
          <label className="inline-flex cursor-pointer items-center gap-2 text-body">
            <Radio value="except" />
            <b className="font-medium">Everyone except these addresses</b>
          </label>
          {who === "except" ? rangesList : null}
          <label className="inline-flex cursor-pointer items-center gap-2 text-body">
            <Radio value="everyone" />
            <span>
              <b className="font-medium">Everyone</b>{" "}
              <Text variant="note">Anyone on the internet can try to connect.</Text>
            </span>
          </label>
        </RadioGroup>
      </div>
      {problems.length === 0 ? null : (
        <Text className="grid gap-0.5" render={<ul />} variant="error" role="alert">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </Text>
      )}
      <Trouble text={ctx.trouble.get(key)} />
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={busy || ctx.hold} size="sm" type="submit">
          {busy ? <Spinner aria-hidden="true" /> : null}
          {press}
        </Button>
        <Button onClick={onDone} size="sm" type="button" variant="ghost">
          Cancel
        </Button>
      </div>
    </Card>
  );
}
