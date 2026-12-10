import fs from "node:fs/promises";
import path from "node:path";

import { NextResponse } from "next/server";

import { callMcpTool } from "@/lib/mcp";

export const runtime = "nodejs";

function getRepoRoot(): string {
  return process.env.SCANDROP_REPO_ROOT ?? path.resolve(process.cwd(), "..");
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function assertSupportedExtension(fileName: string): void {
  const ext = path.extname(fileName).toLowerCase();
  if (ext !== ".glb" && ext !== ".gltf") {
    throw new Error("Only .glb and .gltf files are supported.");
  }
}

async function saveUpload(file: File): Promise<string> {
  const repoRoot = getRepoRoot();
  const uploadDir = path.join(repoRoot, "data", "uploads");
  await fs.mkdir(uploadDir, { recursive: true });

  const safeName = sanitizeFileName(file.name || "upload.glb");
  assertSupportedExtension(safeName);
  const stampedName = `${Date.now()}-${safeName}`;
  const destinationPath = path.join(uploadDir, stampedName);

  const bytes = Buffer.from(await file.arrayBuffer());
  await fs.writeFile(destinationPath, bytes);
  return destinationPath;
}

export async function POST(request: Request): Promise<NextResponse> {
  let savedPath: string | undefined;
  try {
    const file = (await request.formData()).get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Missing uploaded file." }, { status: 400 });
    }
    savedPath = await saveUpload(file);
    return NextResponse.json(await callMcpTool("create_scene_from_gltf", { path: savedPath }));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to import scene";
    return NextResponse.json({ error: message }, { status: 400 });
  } finally {
    // The browser shows its own copy, so nobody's scan stays here to be found.
    if (savedPath) await fs.rm(savedPath, { force: true });
  }
}
