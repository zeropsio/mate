/**
 * The mark after a Mate's name while a service its project came with never built: a red triangle,
 * the same in the menu, on its cards and in its header. The Mate's own line, dot and time say what
 * they say without it. Under the pointer, on a tap or a key it opens which service and why, with the
 * one step: the reader's own Mate is asked to fix it, else the service opens in Platform.
 */
import { zeropsProjectUrl, serviceDashboardUrl } from "@t3tools/client-runtime/zerops/gui";
import { mateServicesNotBuilt } from "@t3tools/client-runtime/data/projections/mate";
import { serviceNotBuiltWords } from "@t3tools/client-runtime/zerops/serviceNotBuilt";
import type { HqMateFailedService } from "@t3tools/shared/hqStream";
import { listWords } from "@t3tools/shared/listWords";
import { Atom } from "effect/reactivity";
import { ArrowUpRightIcon, TriangleAlertIcon } from "lucide-react";
import { useId, useRef, useState, type MouseEvent, type ReactNode } from "react";

import { FixAction } from "~/components/chat/FixAction";
import { cn } from "~/lib/utils";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { Button } from "../ui/button";
import { Popover, PopoverCreateHandle, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Text } from "../ui/text";

const NONE = Atom.make<ReadonlyArray<HqMateFailedService>>([]);

/** The mark in the two parts a row that is itself a press needs: no press stands inside another. */
export interface ServicesNotBuiltMark {
  /** The triangle, after the Mate's name; read out by `press`. */
  readonly mark: ReactNode;
  /** Beside the row's own press: the one Tab stop, and what opens. */
  readonly press: ReactNode;
  /** Whether a finger's tap on the row was the mark's, which then opens: 44 px around it. */
  readonly takes: (event: MouseEvent<HTMLElement>) => boolean;
}

/** Mate `projectId`'s mark; `null` while every service of its project was built. */
export function useMateServicesNotBuilt(
  projectId: string | undefined,
): ServicesNotBuiltMark | null {
  const orgId = useAccountOrgId();
  const services = useProjection(
    mateServicesNotBuilt,
    orgId === null || projectId === undefined ? null : { orgId, projectId },
    NONE,
  );
  return useServicesNotBuiltMark(projectId, services);
}

/** Half of a finger's 44 px. */
const FINGER = 22;

export function useServicesNotBuiltMark(
  projectId: string | undefined,
  services: ReadonlyArray<HqMateFailedService>,
): ServicesNotBuiltMark | null {
  const [handle] = useState(() => PopoverCreateHandle());
  const triggerId = useId();
  const markRef = useRef<HTMLSpanElement>(null);
  const [focused, setFocused] = useState(false);
  if (projectId === undefined || services.length === 0) return null;
  return {
    mark: (
      <PopoverTrigger
        aria-hidden="true"
        className={cn(
          "relative z-1 -ms-1 flex shrink-0 cursor-pointer self-center rounded-control px-1 py-0.5 text-status-failed-text",
          focused && "ring-2 ring-ring ring-inset",
        )}
        data-row-control=""
        data-zerops-surface="mate-services-not-built"
        delay={150}
        handle={handle}
        id={triggerId}
        nativeButton={false}
        // The row under it opens the Mate: this press is the mark's own.
        onClick={(event) => event.stopPropagation()}
        openOnHover
        render={<span ref={markRef} />}
        tabIndex={-1}
      >
        <TriangleAlertIcon className="size-3.5" />
      </PopoverTrigger>
    ),
    press: (
      <>
        <PopoverTrigger
          className="sr-only"
          data-row-control=""
          handle={handle}
          onBlur={() => setFocused(false)}
          onFocus={(event) => setFocused(event.currentTarget.matches(":focus-visible"))}
          render={<Button variant="bare" />}
        >
          {services.map(serviceNotBuiltWords).join(" ")}
        </PopoverTrigger>
        <Popover handle={handle}>
          <PopoverPopup
            align="start"
            anchor={markRef}
            aria-label={NOT_BUILT}
            className="max-w-72"
            collisionPadding={8}
            data-row-control=""
            initialFocus={(openType) => openType === "keyboard"}
            padding="compact"
          >
            <ServicesNotBuilt projectId={projectId} services={services} />
          </PopoverPopup>
        </Popover>
      </>
    ),
    takes: (event) => {
      const pointer = event.nativeEvent as Partial<PointerEvent>;
      const box = markRef.current?.getBoundingClientRect();
      if (pointer.pointerType !== "touch" || box === undefined) return false;
      const off = (at: number, from: number, size: number) => Math.abs(at - (from + size / 2));
      if (
        off(event.clientX, box.left, box.width) > FINGER ||
        off(event.clientY, box.top, box.height) > FINGER
      )
        return false;
      handle.open(triggerId);
      return true;
    },
  };
}

const NOT_BUILT = "Services that didn’t build";

/** What opens at the mark: a sentence a service, then the one step. */
function ServicesNotBuilt({
  projectId,
  services,
}: {
  readonly projectId: string;
  readonly services: ReadonlyArray<HqMateFailedService>;
}) {
  const [only] = services;
  const one = services.length === 1 && only !== undefined ? only : undefined;
  return (
    <div className="grid justify-items-start gap-1.5">
      {services.map((service) => (
        <Text key={service.serviceId} render={<p />} variant="description">
          {serviceNotBuiltWords(service)}
        </Text>
      ))}
      {/* The press's words start where the sentence does. */}
      <div className="-ms-2.5">
        <FixAction
          mate={{ projectId, groupId: undefined }}
          otherwise={
            <Button
              render={
                <a
                  href={
                    one === undefined
                      ? zeropsProjectUrl(projectId)
                      : serviceDashboardUrl(one.serviceId)
                  }
                  rel="noreferrer"
                  target="_blank"
                />
              }
              size="sm"
              variant="link"
            >
              Open {one === undefined ? "the project" : one.name} in Platform
              <ArrowUpRightIcon aria-hidden="true" />
            </Button>
          }
          problem={{
            what: `Zerops did not build ${listWords(services.map(({ name }) => name))}`,
            error: services.map(({ name, code }) => `${name}: ${code}`).join(", "),
            ask: "Find out why, fix it, and deploy it.",
          }}
        />
      </div>
    </div>
  );
}
