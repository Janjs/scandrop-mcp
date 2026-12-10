"use client";

import { useState } from "react";

import { Code } from "@/components/landing/install";
import { Button } from "@/components/ui/button";

type State =
  | { step: "idle" }
  | { step: "uploading" }
  | { step: "failed"; error: string }
  | { step: "done"; sceneId: string };

export function Upload() {
  const [file, setFile] = useState<File | null>(null);
  const [state, setState] = useState<State>({ step: "idle" });
  const uploading = state.step === "uploading";

  async function upload(event: React.FormEvent) {
    event.preventDefault();
    if (!file) return;
    if (file.size > 100 * 1024 * 1024) return setState({ step: "failed", error: "The scan must be under 100 MB." });
    setState({ step: "uploading" });
    try {
      const response = await fetch("/scenes", { method: "PUT", body: file });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error);
      setState({ step: "done", sceneId: result.scene_id });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      setState({ step: "failed", error: message || "Couldn't upload the scan. Try again." });
    }
  }

  if (state.step === "done") {
    return (
      <div className="space-y-4" role="status">
        <p>Your scan is ready. Paste this into your chat, and ask away.</p>
        <Code>{`My room is Scandrop scene ${state.sceneId}. Where can I fit a bookshelf?`}</Code>
        <Button asChild variant="outline"><a href={`/scenes/${state.sceneId}`}>See it in 3D</a></Button>
      </div>
    );
  }

  return (
    <form onSubmit={upload} className="space-y-4">
      <input
        type="file"
        accept=".glb"
        required
        aria-label="Scan"
        disabled={uploading}
        onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        className="block w-full rounded-md border bg-muted p-3 text-sm file:mr-4 file:rounded-md file:border-0 file:bg-card file:px-3 file:py-1.5 file:font-medium"
      />
      <Button type="submit" size="lg" disabled={!file || uploading}>{uploading ? "Uploading" : "Upload"}</Button>
      <p role="status" className="text-sm text-destructive">{state.step === "failed" ? state.error : ""}</p>
    </form>
  );
}
