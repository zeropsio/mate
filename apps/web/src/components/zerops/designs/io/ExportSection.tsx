/**
 * Export, the inspector's last section, as in Figma: a row per file to make (its format, its scale
 * for a picture), + adds one, and one press makes them all for what is selected. The rows stay as
 * the person left them from one selection to the next, the whole design's apart from those of
 * what is chosen (`exportRows`).
 */
import { DownloadIcon, MinusIcon, PlusIcon } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

import { Button } from "~/components/ui/button";
import { FieldBar } from "~/components/ui/field-bar";
import { Kbd } from "~/components/ui/kbd";
import { Spinner } from "~/components/ui/spinner";

import { useDesignSession, useDesignSessionStore } from "../designSession";
import {
  ChoiceSelect,
  IconPress,
  InspectorLooksOnly,
  InspectorRow,
  InspectorSection,
} from "../inspector/InspectorParts";
import {
  EXPORT_ACTS,
  exportedWords,
  exportRowsOf,
  exportSelection,
  FORMAT_NAMES,
  formatsFor,
  isPictureFormat,
  readExportRows,
  setExportRows,
  watchExportRows,
  type ExportFormat,
  type ExportSetting,
} from "./exportActs";

const SCALES = ["1", "2", "3"] as const;

/** The export act's key, as ⌘P and the shortcuts sheet say it. */
const EXPORT_KEYS = EXPORT_ACTS.find((act) => act.id === "export")?.keys ?? null;

export function ExportSection() {
  const store = useDesignSessionStore();
  // The design's own rows with nothing chosen, else those of what is chosen: each kept as it was.
  const of = useDesignSession(exportRowsOf);
  const settings = useSyncExternalStore(watchExportRows, () => readExportRows(of));
  const words = useDesignSession(exportedWords);
  const offered = useDesignSession(formatsFor);
  const [busy, setBusy] = useState(false);
  const change = (index: number, next: Partial<ExportSetting>) =>
    setExportRows(
      of,
      settings.map((row, at) => (at === index ? { ...row, ...next } : row)),
    );
  // What is exported and how is the person's own, never the design's: one who only looks
  // chooses it as anybody does.
  return (
    <InspectorLooksOnly value={false}>
      <InspectorSection
        actions={
          <IconPress
            icon={<PlusIcon />}
            name="Add an export"
            onPress={() => setExportRows(of, [...settings, { format: "png", scale: 1 }])}
          />
        }
        title="Export"
      >
        {settings.map((row, index) => (
          // oxlint-disable-next-line react/no-array-index-key -- a row is its place in the list
          <InspectorRow key={index}>
            {/* One export is one bar: its scale, its format, and its own remove at the bar's end. */}
            <FieldBar>
              {/* A drawing has no scale: its seat stays, so the formats stand in one column. */}
              <span className="w-16 shrink-0">
                {isPictureFormat(row.format) ? (
                  <ChoiceSelect
                    bare
                    choices={SCALES.map((scale) => ({ value: scale, label: `${scale}×` }))}
                    name="Scale"
                    onChoose={(scale) => change(index, { scale: Number(scale) })}
                    value={String(row.scale) as (typeof SCALES)[number]}
                  />
                ) : null}
              </span>
              <span className="min-w-0 flex-1">
                <ChoiceSelect<ExportFormat>
                  bare
                  choices={offered.map((format) => ({
                    value: format,
                    label: FORMAT_NAMES[format],
                  }))}
                  name="Format"
                  onChoose={(format) => change(index, { format })}
                  value={row.format}
                />
              </span>
              {/* Under a finger the press keeps a target of its own after the format. */}
              <span className="flex shrink-0 pointer-coarse:mx-2.5">
                <IconPress
                  icon={<MinusIcon />}
                  name="Remove this export"
                  onPress={() =>
                    setExportRows(
                      of,
                      settings.filter((_, at) => at !== index),
                    )
                  }
                />
              </span>
            </FieldBar>
          </InspectorRow>
        ))}
        {settings.length > 0 ? (
          // Under a finger its 28 px press keeps 8 px to either side: its target ends at the row above.
          <div className="grid pointer-coarse:py-2">
            <Button
              aria-busy={busy || undefined}
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void exportSelection(store, settings).finally(() => setBusy(false));
              }}
              size="xs"
              variant="secondary"
            >
              {busy ? <Spinner /> : <DownloadIcon />}
              <span className="min-w-0 truncate">
                {words === null ? "Export" : `Export ${words}`}
              </span>
              {EXPORT_KEYS === null ? null : <Kbd size="sm">{EXPORT_KEYS}</Kbd>}
            </Button>
          </div>
        ) : null}
      </InspectorSection>
    </InspectorLooksOnly>
  );
}
