import type { PlaceAddresses, ZeropsAddress } from "@t3tools/client-runtime/data/projections/place";

import { Row } from "~/components/ui/row";
import { Switch } from "~/components/ui/switch";

import { listWords } from "@t3tools/shared/listWords";
import { keepsWorking, ZEROPS_ADDRESS_WORDS, zeropsSwitch } from "./addresses.logic";
import type { WebMode } from "./AddressesDomains";
import {
  AddressHostRow,
  Confirm,
  GroupBody,
  AddressesGroup,
  AddressesSection,
  type AddressesContext,
} from "./AddressesBits";

export function AddressesZerops({
  ctx,
  place,
  mode,
  setMode,
}: {
  readonly ctx: AddressesContext;
  readonly place: PlaceAddresses;
  readonly mode: WebMode;
  readonly setMode: (mode: WebMode) => void;
}) {
  if (place.zerops.length === 0) return null;
  return (
    <AddressesSection
      caption={ZEROPS_ADDRESS_WORDS.means}
      part="zerops"
      title={ZEROPS_ADDRESS_WORDS.title}
    >
      {place.zerops.map((address) => (
        <ZeropsRow
          address={address}
          ctx={ctx}
          key={address.serviceId}
          mode={mode}
          place={place}
          setMode={setMode}
        />
      ))}
    </AddressesSection>
  );
}

function ZeropsRow({
  ctx,
  address,
  place,
  mode,
  setMode,
}: {
  readonly ctx: AddressesContext;
  readonly address: ZeropsAddress;
  readonly place: PlaceAddresses;
  readonly mode: WebMode;
  readonly setMode: (mode: WebMode) => void;
}) {
  const { serviceId, serviceName } = address;
  const asking = mode.kind === "close-zerops" && mode.serviceId === serviceId;
  const pending = ctx.busy.get(`zerops:${serviceId}`);
  const control = zeropsSwitch(address, pending, asking);
  const label = `${serviceName}'s Zerops address`;
  const keeps = asking ? listWords(keepsWorking(place, serviceId)) : "";
  return (
    <AddressesGroup data={`zerops:${serviceName}`}>
      <Row
        holdLine
        control={
          <Switch
            aria-label={label}
            checked={control.checked}
            disabled={ctx.hold || pending !== undefined || asking}
            onCheckedChange={(on) => {
              if (on) {
                void ctx.onWrite({
                  kind: "enable-subdomain-access",
                  projectId: ctx.projectId,
                  serviceId,
                });
              } else {
                setMode({ kind: "close-zerops", serviceId });
              }
            }}
          />
        }
        controlStays
        data-addresses-row={`zerops:${serviceName}`}
        line={
          control.turning === "on"
            ? ZEROPS_ADDRESS_WORDS.turningOn
            : control.turning === "off"
              ? ZEROPS_ADDRESS_WORDS.turningOff
              : undefined
        }
        size="sm"
        title={serviceName}
      />
      {control.hosts.length === 0 ? null : (
        <div className="ps-3">
          {control.hosts.map(({ host, url }) => (
            <AddressHostRow host={host} key={url} url={url} />
          ))}
        </div>
      )}
      {asking && ctx.canWrite ? (
        <GroupBody>
          <Confirm
            busy={pending !== undefined}
            cancel="Keep it on"
            confirm="Turn it off"
            disabled={ctx.hold}
            onCancel={() => setMode({ kind: "list" })}
            onConfirm={() => {
              void ctx
                .onWrite({
                  kind: "disable-subdomain-access",
                  projectId: ctx.projectId,
                  serviceId,
                })
                .then((taken) => {
                  if (taken) ctx.settle(mode);
                });
            }}
            title={`Turn off ${label}?`}
          >
            <p>
              These Zerops links will stop working.{" "}
              {keeps === "" ? null : `${keeps} will keep working.`}
            </p>
          </Confirm>
        </GroupBody>
      ) : null}
    </AddressesGroup>
  );
}
