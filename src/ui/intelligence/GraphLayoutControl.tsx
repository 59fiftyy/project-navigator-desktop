import type { GraphLayout } from "./graphLayout";

export function GraphLayoutControl({
  value,
  onChange,
}: {
  value: GraphLayout;
  onChange: (layout: GraphLayout) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-xs text-muted-foreground">
      Layout
      <select
        aria-label="Graph layout"
        value={value}
        onChange={(event) => onChange(event.target.value as GraphLayout)}
        className="h-8 rounded-md border border-border bg-surface px-2 text-foreground"
      >
        <option value="horizontal">Horizontal</option>
        <option value="vertical">Vertical</option>
        <option value="compact">Compact grid</option>
      </select>
    </label>
  );
}
