import type { ProjectTopologySnapshot } from "@t3tools/client-runtime/data";
import { serviceDashboardUrl } from "@t3tools/client-runtime/zerops/gui";
import {
  serviceStatusNeedsWord,
  serviceStatusTone,
  zeropsServiceMetrics,
  zeropsStatusWord,
  zeropsTypeShort,
} from "@t3tools/client-runtime/zerops/serviceMap";
import { servicePairs, type PoolPair } from "@t3tools/client-runtime/zerops/servicePairs";
import {
  isPoolServiceType,
  type ZeropsTopologyService,
} from "@t3tools/client-runtime/zerops/topology";
import type { McpServerEntry } from "@t3tools/contracts";

import { meterFill } from "~/components/zerops/system/ServiceRow.logic";

export function enabledMateToolNames(servers: ReadonlyArray<McpServerEntry>): string[] {
  return servers
    .filter(
      (server) =>
        !server.managed &&
        server.scope !== "project" &&
        server.agents.some(({ state }) => state !== "disabled"),
    )
    .map(({ name }) => name);
}

interface ServiceNotice {
  readonly word: string;
  readonly tone: "danger" | "warning" | "neutral";
}

interface WorkspaceService {
  readonly id: string;
  readonly name: string;
  readonly type: string;
  readonly notice?: ServiceNotice;
  readonly href?: string;
}

export type MateServices =
  | { readonly kind: "reading" }
  | { readonly kind: "unavailable"; readonly names: ReadonlyArray<string> | undefined }
  | { readonly kind: "failed"; readonly rows: ReadonlyArray<WorkspaceService> }
  | { readonly kind: "ready"; readonly rows: ReadonlyArray<WorkspaceService> };

function serviceNotice(
  service: ZeropsTopologyService,
  preview: boolean,
): ServiceNotice | undefined {
  if (serviceStatusNeedsWord(service)) {
    const tone = serviceStatusTone(service);
    const status = zeropsStatusWord(service.status.replace(/^SERVICE_/u, ""));
    return {
      word: preview ? `Preview: ${status.toLowerCase()}` : status,
      tone: tone === "error" ? "danger" : tone === "warning" ? "warning" : "neutral",
    };
  }
  const ram = meterFill(zeropsServiceMetrics(service.usage).find(({ id }) => id === "memory"));
  if (ram?.high !== true) return undefined;
  return {
    word: `${preview ? "Preview: " : ""}RAM ${Math.round(ram.fraction * 100)} %`,
    tone: "warning",
  };
}

/** Workspace keeps the list's last answer and distinguishes its failure from usage failures. */
export function mateServices(
  topology: ProjectTopologySnapshot,
  {
    connected,
    computerServiceId,
    platformLinks,
    poolPairs,
  }: {
    readonly connected: boolean;
    readonly computerServiceId?: string | undefined;
    readonly platformLinks: boolean;
    readonly poolPairs?: ReadonlyArray<PoolPair> | undefined;
  },
): MateServices {
  const services = topology.view?.services.filter(
    ({ serviceId }) => serviceId !== computerServiceId,
  );
  if (!connected) return { kind: "unavailable", names: services?.map(({ hostname }) => hostname) };
  const failed = topology.servicesFailure !== undefined;
  if (!failed && services === undefined) return { kind: "reading" };
  const held = services ?? [];
  const { devOf } = servicePairs({
    services: held,
    poolPairs,
    pools: held.filter(({ type }) => isPoolServiceType(type)).map(({ hostname }) => hostname),
  });
  const rows = held.map((service) => {
    const notice = serviceNotice(service, devOf.has(service.hostname));
    return {
      id: service.serviceId,
      name: service.hostname,
      type: zeropsTypeShort(service),
      ...(notice === undefined ? {} : { notice }),
      ...(platformLinks && !failed ? { href: serviceDashboardUrl(service.serviceId) } : {}),
    };
  });
  return { kind: failed ? "failed" : "ready", rows };
}
