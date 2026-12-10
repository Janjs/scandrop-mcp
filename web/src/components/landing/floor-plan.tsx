import { type Example, floor, obstacles, tagPoint } from "./sample";

const path = (points: number[][]) => `M${points.map(([x, z]) => `${x.toFixed(3)} ${z.toFixed(3)}`).join("L")}Z`;

const xs = floor.map(([x]) => x);
const zs = floor.map(([, z]) => z);
const [minX, maxX, minZ, maxZ] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];

/** Scandrop's own view of the sample room: the detected floor outline and objects, seen from above. */
export function FloorPlan({ example }: { example: Example }) {
  const [w, d] = example.size_m ?? [0, 0];
  const placement = example.placements[0];
  const sideways = Math.abs(Math.sin(placement?.yaw_rad ?? 0)) > 0.5;
  const [tagX, , tagZ] = tagPoint(example);
  const tagNearLeft = tagX < minX + 1;
  // Labels wider than the item go above it, and stay inside the right-hand wall.
  const labelFits = (sideways ? d : w) > 0.7;
  return (
    <svg
      viewBox={`${minX - 0.55} ${minZ - 0.5} ${maxX - minX + 0.8} ${maxZ - minZ + 0.75}`}
      className="h-auto w-full"
      role="img"
      aria-label={`Floor plan. ${example.answer}`}
      fontSize={0.15}
    >
      <path d={path(floor)} className="fill-card stroke-foreground" strokeWidth={0.04} strokeLinejoin="round" />
      <g className="stroke-muted-foreground" strokeWidth={0.012}>
        <path d={`M${minX} ${minZ - 0.18}H${maxX}M${minX} ${minZ - 0.24}v.12M${maxX} ${minZ - 0.24}v.12`} />
        <path d={`M${minX - 0.18} ${minZ}V${maxZ}M${minX - 0.24} ${minZ}h.12M${minX - 0.24} ${maxZ}h.12`} />
      </g>
      <g className="fill-muted-foreground" textAnchor="middle">
        <text x={(minX + maxX) / 2} y={minZ - 0.26}>{(maxX - minX).toFixed(2)} m</text>
        <text transform={`translate(${minX - 0.26} ${(minZ + maxZ) / 2}) rotate(-90)`}>{(maxZ - minZ).toFixed(2)} m</text>
      </g>
      {obstacles.map((o) => {
        const [cx, , cz] = o.obb.center;
        return (
          <g key={o.id}>
            <path d={path(o.footprint_xz)} className="fill-muted stroke-muted-foreground" strokeWidth={0.015} />
            <text x={cx} y={cz + 0.05} textAnchor="middle" className="fill-muted-foreground">
              {o.semantic.label === "unknown" ? "object" : o.semantic.label}
            </text>
          </g>
        );
      })}
      <g className={example.ok ? "fill-brand stroke-brand" : "fill-destructive stroke-destructive"} strokeLinejoin="round">
        {example.areas.map((area, i) => <path key={i} d={path(area)} fillOpacity={0.2} strokeWidth={0.02} />)}
        {example.lines.map((line, i) => {
          const points = line.map((point) => point.join(",")).join(" ");
          return (
            <g key={i} fill="none">
              {example.line_width_m ? <polyline points={points} strokeWidth={example.line_width_m} strokeOpacity={0.18} strokeLinecap="round" /> : null}
              <polyline points={points} strokeWidth={0.04} strokeLinecap="round" />
            </g>
          );
        })}
        {example.size_m ? null : (
          <text
            x={tagNearLeft ? minX + 0.95 : tagX}
            y={tagZ - 0.1}
            textAnchor={tagNearLeft ? "start" : "middle"}
            className="stroke-card font-semibold"
            strokeWidth={0.06}
            paintOrder="stroke"
          >
            {example.tag}
          </text>
        )}
      </g>
      {placement ? (
        <g
          style={{ transform: `translate(${placement.pos[0]}px, ${placement.pos[2]}px)` }}
          className="transition-transform duration-500 ease-out motion-reduce:transition-none"
        >
          <rect
            x={-w / 2}
            y={-d / 2}
            width={w}
            height={d}
            transform={`rotate(${(placement.yaw_rad * 180) / Math.PI})`}
            className="fill-brand/20 stroke-brand"
            strokeWidth={0.03}
          />
          <text
            textAnchor={labelFits ? "middle" : "end"}
            x={labelFits ? 0 : 0.2}
            y={labelFits ? 0.05 : -(sideways ? w : d) / 2 - 0.08}
            className="fill-brand font-semibold">{example.label.toLowerCase()}</text>
        </g>
      ) : null}
    </svg>
  );
}
