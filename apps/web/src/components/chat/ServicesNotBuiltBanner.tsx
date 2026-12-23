import { zeropsProjectUrl, serviceDashboardUrl } from "@t3tools/client-runtime/zerops/gui";
import {
  serviceNotBuiltWhy,
  serviceNotBuiltWords,
} from "@t3tools/client-runtime/zerops/serviceNotBuilt";
import type { MateServiceNotBuilt } from "@t3tools/client-runtime/data/projections/mate";
import { listWords } from "@t3tools/shared/listWords";
import { ArrowUpRightIcon, TriangleAlertIcon } from "lucide-react";

import { Button } from "../ui/button";
import type { ComposerBannerStackItem } from "./ComposerBannerStack";
import { FixAction } from "./FixAction";

/**
 * Which services of the Mate's project never built, why and the one step: the reader's own Mate is
 * asked to fix it, else the service opens in Platform. `null` while every one was built.
 */
export function servicesNotBuiltBannerItem(
  projectId: string,
  services: ReadonlyArray<MateServiceNotBuilt>,
): ComposerBannerStackItem | null {
  const [first] = services;
  if (first === undefined) return null;
  const only = services.length === 1 ? first : undefined;
  return {
    id: "services-not-built",
    variant: "error",
    icon: <TriangleAlertIcon />,
    title: `${only?.name ?? `${services.length} services`} didn’t build`,
    description:
      only === undefined
        ? services.map((service) => (
            <span key={service.serviceId}>{serviceNotBuiltWords(service)}</span>
          ))
        : serviceNotBuiltWhy(only),
    actions: (
      <FixAction
        mate={{ projectId, groupId: undefined }}
        otherwise={
          <Button
            render={
              <a
                href={
                  only === undefined
                    ? zeropsProjectUrl(projectId)
                    : serviceDashboardUrl(only.serviceId)
                }
                rel="noreferrer"
                target="_blank"
              />
            }
            className="max-w-full"
            size="sm"
            variant="secondary"
          >
            <span className="truncate">Open {only?.name ?? "the project"} in Platform</span>
            <ArrowUpRightIcon aria-hidden="true" />
          </Button>
        }
        problem={{
          what: `Zerops did not build ${listWords(services.map(({ name }) => name))}`,
          error: services
            .map(({ name, code }) => (code === "" ? name : `${name}: ${code}`))
            .join(", "),
          ask: "Find out why, fix it, and deploy it.",
        }}
        variant="secondary"
      />
    ),
  };
}
