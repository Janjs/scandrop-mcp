import fs from "node:fs/promises";
import path from "node:path";

import { NextResponse } from "next/server";

import sample from "../../../../../public/sample/scene.json";

export const runtime = "nodejs";

let installed: Promise<void> | null = null;

/** Copy the pre-processed sample into the scene store so the chat tools can query it. */
async function installSample(): Promise<void> {
  const repoRoot = process.env.SCANDROP_REPO_ROOT ?? path.resolve(process.cwd(), "..");
  const store = path.resolve(repoRoot, process.env.SCANDROP_DATA_DIR ?? "data/scenes");
  await fs.mkdir(store, { recursive: true });
  await fs.cp(path.join(process.cwd(), "public/sample/scenes"), store, { recursive: true });
}

export async function POST(): Promise<NextResponse> {
  try {
    installed ??= installSample();
    await installed;
    return NextResponse.json(sample);
  } catch (error) {
    installed = null;
    console.error("Failed to install the sample scene", error);
    return NextResponse.json({ error: "Failed to load the sample room" }, { status: 500 });
  }
}
