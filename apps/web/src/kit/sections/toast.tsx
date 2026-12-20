import { useRef } from "react";

import { Button } from "~/components/ui/button";
import { anchoredToastManager, toastManager } from "~/lib/toasts";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";
import { specimenLabel } from "../specimenLabel";

const TYPES = ["success", "error", "info", "warning", "loading"] as const;

const COPY: Record<(typeof TYPES)[number], { title: string; description: string }> = {
  success: { title: "storefront deployed", description: "The build from 18:02 is live." },
  error: { title: "The deploy failed", description: "npm could not resolve a peer dependency." },
  info: { title: "Lark's run ended", description: "It changed 3 files in storefront." },
  warning: { title: "The disk is 90% full", description: "db keeps 1.8 GB free." },
  loading: { title: "Deploying storefront", description: "Building, step 3 of 5." },
};

const LONG_ERROR =
  "npm could not resolve a peer dependency: react-dom@19 needs react@19, and the lockfile pins react@18.3.1 for storefront, api and the shared ui package. Update react in each package, or install with --legacy-peer-deps until the packages move together; the build stopped before any service changed.";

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
      <SpecimenBlock note="Each press adds a real toast." title="Actions and anchors">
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
            label='toastManager.add({ type: "error", description })'
            note="A long error opens"
          >
            <Button
              onClick={() =>
                toastManager.add({
                  type: "error",
                  title: "The deploy failed",
                  description: LONG_ERROR,
                })
              }
              variant="secondary"
            >
              long error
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
