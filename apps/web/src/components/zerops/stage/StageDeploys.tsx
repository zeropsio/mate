import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";
import type { StageDeployRow } from "~/zerops/stage.logic";
import { ChangeAge } from "../system/ChangeRow";

/**
 * A branch Stage's Deploys: what it runs of each repository, as HQ's selection records it (the
 * commit, what put it there, who and when). HQ keeps the newest per repository, not a list of the
 * earlier ones.
 */
export function StageDeploys({ rows }: { readonly rows: ReadonlyArray<StageDeployRow> }) {
  if (rows.length === 0)
    return (
      <Text render={<p />} variant="description">
        Nothing deployed here yet.
      </Text>
    );
  return (
    <ul data-zerops-surface="stage-deploys">
      {rows.map((row) => (
        <li key={row.key}>
          <Row
            line={row.line}
            meta={row.at === null ? undefined : <ChangeAge at={row.at} />}
            size="sm"
            title={row.title}
          />
        </li>
      ))}
    </ul>
  );
}
