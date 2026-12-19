import type { GraphLayout } from "./graphLayout";

export function GraphLayoutControl({
  value,
  onChange,
  spacing,
  onSpacingChange,
}: {
  value: GraphLayout;
  onChange: (layout: GraphLayout) => void;
  spacing: number;
  onSpacingChange: (spacing: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
      <label className="flex items-center gap-2">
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
          <option value="circular">Circular</option>
        </select>
      </label>
      <label className="flex items-center gap-2" title="Changes node spacing, not camera zoom">
        Spacing
        <input
          aria-label="Graph spacing"
          type="range"
          min="85"
          max="200"
          step="5"
          value={spacing}
          onChange={(event) => onSpacingChange(Number(event.target.value))}
          className="w-24 accent-signal"
        />
        <output className="w-9 tabular-nums">{spacing}%</output>
      </label>
    </div>
  );
}
