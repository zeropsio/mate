/**
 * A harness state in which something comes back while one looks: the view is drawn with `back`
 * false, then once with `back` true, `ms` after it stands. `ms` null: it never comes.
 */
import { useEffect, useState, type ComponentType } from "react";

export function AfterAWhile<P extends object>(props: {
  readonly ms: number | null;
  readonly view: ComponentType<P & { readonly back: boolean }>;
  readonly props: P;
}) {
  const { ms, view: View } = props;
  const [back, setBack] = useState(false);
  useEffect(() => {
    if (ms === null) return;
    const timer = setTimeout(() => setBack(true), ms);
    return () => clearTimeout(timer);
  }, [ms]);
  return <View {...props.props} back={back} />;
}
