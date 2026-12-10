import type { Marks } from "@/lib/types";

import scene from "../../../public/sample/scene.json";

/** Real tool output for the sample room, written by scripts/build_sample_room.py. */
export type Example = {
  label: string;
  question: string;
  tool: string;
  input: string;
  output: string;
  answer: string;
  tag: string;
  ok: boolean;
  /** Clear enough to draw in the 3D hero. */
  hero: boolean;
  size_m?: number[];
  placements: Array<{ pos: number[]; yaw_rad: number }>;
  lines: number[][][];
  line_width_m?: number;
  areas: number[][][];
};

export const examples = scene.examples as Example[];
export const heroExamples = examples.filter((example) => example.hero);
export const floor = scene.graph.room.floor_polygon_xz;
export const obstacles = scene.graph.obstacles;

export const marksOf = (example: Example): Marks => ({
  ok: example.ok,
  lines: example.lines,
  areas: example.areas,
  lineWidth: example.line_width_m
});

/** Middle of the first thing drawn, where its label goes. */
export function tagPoint(example: Example): [number, number, number] {
  const points = example.lines[0] ?? example.areas[0] ?? [[0, 0]];
  const mean = (axis: number) => points.reduce((sum, point) => sum + point[axis], 0) / points.length;
  return [mean(0), 0.6, mean(1)];
}
