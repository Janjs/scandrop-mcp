"use client";

import { useMemo } from "react";
import { DoubleSide, Shape, Vector2 } from "three";

import type { Marks } from "@/lib/types";

const COLORS = { good: "#1f5fd6", bad: "#c23a2b" };

function Strip({ from, to, across, opacity, y, color, order }: {
  from: number[];
  to: number[];
  across: number;
  opacity: number;
  y: number;
  color: string;
  order: number;
}) {
  const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
  return (
    <mesh
      position={[(from[0] + to[0]) / 2, y, (from[1] + to[1]) / 2]}
      rotation={[0, -Math.atan2(dz, dx), 0]}
      renderOrder={order}
    >
      <boxGeometry args={[Math.hypot(dx, dz) + across, 0.01, across]} />
      <meshBasicMaterial color={color} transparent opacity={opacity} depthWrite={false} depthTest={opacity < 1} />
    </mesh>
  );
}

/** Routes, dimension lines and floor areas, drawn just above the floor. */
export function FloorMarks({ marks, floorY = 0 }: { marks: Marks; floorY?: number }) {
  const color = marks.ok ? COLORS.good : COLORS.bad;
  const y = floorY + 0.04;
  const shapes = useMemo(
    () => marks.areas.map((area) => new Shape(area.map(([x, z]) => new Vector2(x, -z)))),
    [marks.areas]
  );

  return (
    <group>
      {shapes.map((shape, i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[0, floorY + 0.025, 0]}>
          <shapeGeometry args={[shape]} />
          <meshBasicMaterial color={color} transparent opacity={0.35} side={DoubleSide} depthWrite={false} depthTest={marks.ok} />
        </mesh>
      ))}
      {marks.lines.flatMap((line, l) =>
        line.slice(1).map((to, i) => {
          const from = line[i];
          const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
          const tick = [(-(to[1] - from[1]) / length) * 0.12, ((to[0] - from[0]) / length) * 0.12];
          return (
            <group key={`${l}-${i}`}>
              {marks.lineWidth ? <Strip from={from} to={to} across={marks.lineWidth} opacity={0.3} y={y} color={color} order={1} /> : null}
              <Strip from={from} to={to} across={0.04} opacity={1} y={y} color={color} order={2} />
              {marks.lineWidth
                ? null
                : [from, to].map(([x, z], end) => (
                    <Strip
                      key={end}
                      from={[x + tick[0], z + tick[1]]}
                      to={[x - tick[0], z - tick[1]]}
                      across={0.04}
                      opacity={1}
                      y={y}
                      color={color}
                      order={2}
                    />
                  ))}
            </group>
          );
        })
      )}
    </group>
  );
}
