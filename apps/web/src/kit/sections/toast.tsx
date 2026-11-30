import { useRef } from "react";

import { Button } from "~/components/ui/button";
import { NEW_VERSION_WORDS } from "~/lib/newVersion";
import { anchoredToastManager, toastManager } from "~/lib/toasts";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";
import { specimenLabel } from "../specimenLabel";

const TYPES = ["success", "error", "info", "warning", "loading"] as const;

const COPY: Record<(typeof TYPES)[number], { title: string; description: string }> = {
  success: { title: "storefront deployed", description: "The build from 18:02 is live." },
  error: { title: "The deploy failed", description: "npm could not resolve a peer dependency." },
  info: NEW_VERSION_WORDS,
  warning: { title: "The disk is 90% full", description: "db keeps 1.8 GB free." },
  loading: { title: "Deploying storefront", description: "Building, step 3 of 5." },
};

const SLOW_REQUESTS = (
  <ul className="m-0 ps-4 text-caption">
    <li>project.list</li>
    <li>service.logs</li>
    <li>deploy.status</li>
  </ul>
);

function AnchoredOpener() {
  const anchor = useRef<HTMLButtonElement>(null);
  return (
    <Button
      onClick={() =>
        anchoredToastManager.add({
          data: { tooltipStyle: true },
          positionerProps: { anchor: anchor.current },
          timeout: 1500,
          title: "Copied",
        })
      }
      ref={anchor}
      variant="secondary"
    >
      Copy
    </Button>
  );
}

function ToastSpecimens() {
  return (
    <Specimens>
      <SpecimenBlock note="Each press adds a real toast, top right." title="Types">
        <SpecimenGrid size="md">
          {TYPES.map((type) => (
            <Specimen key={type} label={`toastManager.add({ ${specimenLabel({ type })} })`}>
              <Button onClick={() => toastManager.add({ type, ...COPY[type] })} variant="secondary">
                {type}
              </Button>
            </Specimen>
          ))}
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock note="Each press adds a real toast." title="Actions, details and anchors">
        <SpecimenGrid size="md">
          <Specimen label="toastManager.add({ actionProps })" note="A way to undo it">
            <Button
              onClick={() =>
                toastManager.add({
                  type: "success",
                  title: "Project archived",
                  actionProps: { children: "Undo" },
                })
              }
              variant="secondary"
            >
              with action
            </Button>
          </Specimen>
          <Specimen
            label="toastManager.add({ data: { expandableContent } })"
            note="Details that open"
          >
            <Button
              onClick={() =>
                toastManager.add({
                  type: "error",
                  title: "Three requests are slow",
                  description: "The server has not answered for 20 seconds.",
                  data: { expandableContent: SLOW_REQUESTS },
                })
              }
              variant="secondary"
            >
              with details
            </Button>
          </Specimen>
          <Specimen
            label="anchoredToastManager.add({ data: { tooltipStyle: true } })"
            note="A word beside its press"
          >
            <AnchoredOpener />
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  );
}

export default defineKitSection({
  id: "toast",
  title: "Toast",
  purpose: "A passing word about something that just happened; it leaves by itself.",
  group: "Kit",
  kind: "Feedback",
  source: "apps/web/src/components/ui/toast.tsx",
  render: () => <ToastSpecimens />,
});
