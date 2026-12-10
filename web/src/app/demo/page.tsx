import type { Metadata } from "next";

import { SceneWorkbench } from "@/components/scene-workbench";

export const metadata: Metadata = { title: "Scandrop demo" };

export default function DemoPage() {
  return <SceneWorkbench />;
}
