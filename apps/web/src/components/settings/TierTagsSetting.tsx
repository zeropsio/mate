/**
 * Settings → Zerops: whether HQ tags the stages and productions it creates with their tier, and the
 * word for each (`@t3tools/shared/hqTierTags`).
 */
import { useId, useState } from "react";

import { useOrgTierTags, type TierTagsShown } from "~/zerops/useOrgTierTags";

import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Switch } from "../ui/switch";
import { SettingsRow } from "./settingsLayout";
import { searchableSetting } from "./settingsSearch";

const TITLE = "Tag new stage and production projects";

export function TierTagsSetting({ admin }: { readonly admin: boolean }) {
  const { row, save, again, wordsRequest } = useOrgTierTags(admin);
  return (
    <SettingsRow
      {...searchableSetting("zerops-tier-tags")}
      title={TITLE}
      description="Zerops tags only the stages and productions HQ creates from now on. A tag someone removes in Zerops stays removed."
      status={
        row.kind === "shown" ? (
          <>
            {row.note === null ? null : <span>{row.note}</span>}
            {row.alert === null ? null : (
              <span role="alert">
                {row.note === null ? null : " · "}
                {row.alert}
              </span>
            )}
          </>
        ) : row.kind === "failed" ? (
          <span role="alert">{row.words}</span>
        ) : (
          "Waiting for HQ…"
        )
      }
      control={
        row.kind === "shown" && row.keeper ? (
          <Switch
            aria-label={TITLE}
            checked={row.tags.auto}
            disabled={!row.editable}
            onCheckedChange={(auto) => {
              if (row.editable) save({ ...row.tags, auto });
            }}
          />
        ) : row.kind === "failed" ? (
          <Button size="sm" variant="secondary" onClick={again}>
            Retry read
          </Button>
        ) : null
      }
    >
      {row.kind === "shown" ? (
        <TierWords
          // A new answer from HQ starts the words afresh.
          key={`${row.tags.setAt ?? ""}\u0000${row.tags.stage}\u0000${row.tags.production}`}
          held={row.tags}
          editable={row.editable}
          saving={row.saving}
          onSave={save}
          wordsRequest={wordsRequest}
        />
      ) : null}
    </SettingsRow>
  );
}

function TierWords({
  held,
  editable,
  saving,
  onSave,
  wordsRequest,
}: {
  readonly held: TierTagsShown["tags"];
  readonly editable: boolean;
  readonly saving: boolean;
  readonly onSave: ReturnType<typeof useOrgTierTags>["save"];
  readonly wordsRequest: ReturnType<typeof useOrgTierTags>["wordsRequest"];
}) {
  const id = useId();
  const [stage, setStage] = useState(held.stage);
  const [production, setProduction] = useState(held.production);
  const request = wordsRequest(held, { stage, production });
  return (
    <form
      className="flex flex-wrap items-end gap-3 px-3 pb-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (editable && request !== null && "request" in request) onSave(request.request);
      }}
    >
      <div className="grid min-w-0 flex-1 basis-40 gap-1.5">
        <Label htmlFor={`${id}-stage`}>Stage tag</Label>
        <Input
          autoComplete="off"
          id={`${id}-stage`}
          maxLength={50}
          onChange={(event) => setStage(event.currentTarget.value)}
          readOnly={!editable}
          size="sm"
          value={stage}
        />
      </div>
      <div className="grid min-w-0 flex-1 basis-40 gap-1.5">
        <Label htmlFor={`${id}-production`}>Production tag</Label>
        <Input
          autoComplete="off"
          id={`${id}-production`}
          maxLength={50}
          onChange={(event) => setProduction(event.currentTarget.value)}
          readOnly={!editable}
          size="sm"
          value={production}
        />
      </div>
      {editable && request !== null ? (
        <Button size="sm" type="submit" disabled={"problem" in request}>
          Save
        </Button>
      ) : saving ? (
        <Button size="sm" disabled>
          Saving…
        </Button>
      ) : null}
      {request !== null && "problem" in request ? (
        <p className="basis-full text-muted-foreground text-2xs" role="status">
          {request.problem}
        </p>
      ) : null}
    </form>
  );
}
