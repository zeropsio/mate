import { formatUsd } from "@t3tools/shared/usageFormat";

/** Money as a card's figure: "$64" at the figure's size, ".30" smaller and quiet. */
export function MoneyFigure({ usd }: { readonly usd: number }) {
  const [whole, cents = "00"] = usd.toFixed(2).split(".");
  return (
    <span className="text-title font-semibold tabular-nums tracking-tight text-foreground">
      ${whole}
      <span className="text-emphasis font-medium text-muted-foreground">.{cents}</span>
    </span>
  );
}

/** Money in a row: the row's own size, its figures aligned with the rows around it. */
export function MoneyRow({ usd }: { readonly usd: number }) {
  return <span className="tabular-nums text-foreground">{formatUsd(usd)}</span>;
}
