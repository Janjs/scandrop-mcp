"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Braces, Loader2, Plus, RefreshCcw, UploadCloud } from "lucide-react";

import type { Marks, PlacementCandidate, SceneGraph, SceneSummary } from "@/lib/types";
import { ChatPanel } from "@/components/chat-panel";
import { ModelViewer } from "@/components/model-viewer";
import { SpatialViewer } from "@/components/spatial-viewer";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type ImportResponse = {
  scene_id: string;
  version: number;
};

type SampleResponse = {
  scene_id: string;
  version: number;
  summary: SceneSummary;
  graph: SceneGraph;
};

type ProcessingStage = "idle" | "uploading" | "processing" | "loading_scene" | "ready" | "error";

function isSupportedModelFile(file: File): boolean {
  const lowerName = file.name.toLowerCase();
  return lowerName.endsWith(".glb") || lowerName.endsWith(".gltf");
}

export function SceneWorkbench() {
  const [chatResetToken, setChatResetToken] = useState(0);
  const [sceneId, setSceneId] = useState<string | null>(null);
  const [modelUrl, setModelUrl] = useState<string | undefined>();
  const [fileName, setFileName] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [summary, setSummary] = useState<SceneSummary | null>(null);
  const [sceneGraph, setSceneGraph] = useState<SceneGraph | null>(null);
  const [placementCandidates, setPlacementCandidates] = useState<PlacementCandidate[] | null>(null);
  const [marks, setMarks] = useState<Marks | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [processingStage, setProcessingStage] = useState<ProcessingStage>("loading_scene");
  const [viewMode, setViewMode] = useState<"model" | "spatial">("model");
  const [jsonOpen, setJsonOpen] = useState(false);

  useEffect(() => {
    void loadSample();
  }, []);

  useEffect(() => {
    if (modelUrl?.startsWith("blob:")) return () => URL.revokeObjectURL(modelUrl);
  }, [modelUrl]);

  const hasScene = Boolean(sceneId && modelUrl && sceneGraph && processingStage === "ready");

  async function loadSample(): Promise<void> {
    setBusy(true);
    setError(null);
    setProcessingStage("loading_scene");
    try {
      const response = await fetch("/api/scenes/sample", { method: "POST" });
      if (!response.ok) {
        throw new Error("Couldn't load the sample room. Upload a scan instead.");
      }
      const sample = (await response.json()) as SampleResponse;
      setSummary(sample.summary);
      setSceneGraph(sample.graph);
      setSceneId(sample.scene_id);
      setFileName("sample room");
      setModelUrl("/sample/room.glb");
      setProcessingStage("ready");
    } catch (err) {
      setProcessingStage("error");
      setError(err instanceof Error ? err.message : "Couldn't load the sample room.");
    } finally {
      setBusy(false);
    }
  }

  function setFile(file: File | null): void {
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (!isSupportedModelFile(file)) {
      setError("Unsupported file type. Upload a .glb or .gltf file.");
      return;
    }
    setError(null);
    setSelectedFile(file);
    void uploadSceneFile(file);
  }

  function resetScene(): void {
    setChatResetToken((value) => value + 1);
    setPlacementCandidates(null);
    setMarks(null);
    setSceneId(null);
    setModelUrl(undefined);
    setSelectedFile(null);
    setSummary(null);
    setSceneGraph(null);
    setBusy(false);
    setError(null);
    setDragActive(false);
    setProcessingStage("idle");
  }

  async function loadScene(sceneIdToLoad: string): Promise<void> {
    const [summaryResponse, graphResponse] = await Promise.all([
      fetch(`/api/scenes/${sceneIdToLoad}/summary`, { cache: "no-store" }),
      fetch(`/api/scenes/${sceneIdToLoad}/graph`, { cache: "no-store" })
    ]);
    if (!summaryResponse.ok || !graphResponse.ok) {
      throw new Error("Failed to load scene context.");
    }
    const summaryJson = (await summaryResponse.json()) as SceneSummary;
    const graphJson = (await graphResponse.json()) as SceneGraph;
    setSummary(summaryJson);
    setSceneGraph(graphJson);
  }

  async function uploadSceneFile(fileArg?: File): Promise<void> {
    const file = fileArg ?? selectedFile;
    if (!file) {
      setError("Choose a GLB/GLTF file first.");
      return;
    }

    setBusy(true);
    setError(null);
    setProcessingStage("uploading");
    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch("/api/scenes/import", {
        method: "POST",
        body: formData
      });
      if (!response.ok) {
        const payload = (await response.json()) as { error?: string };
        throw new Error(payload.error ?? "Scene upload failed.");
      }
      setProcessingStage("processing");
      const payload = (await response.json()) as ImportResponse;
      setSceneId(payload.scene_id);
      setPlacementCandidates(null);
    setMarks(null);
      setModelUrl(URL.createObjectURL(file));
      setFileName(file.name);
      setProcessingStage("loading_scene");
      await loadScene(payload.scene_id);
      setProcessingStage("ready");
    } catch (err) {
      setProcessingStage("error");
      setError(err instanceof Error ? err.message : "Unknown upload error");
    } finally {
      setBusy(false);
    }
  }

  async function refreshScene(): Promise<void> {
    if (!sceneId) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setProcessingStage("loading_scene");
      await loadScene(sceneId);
      setProcessingStage("ready");
    } catch (err) {
      setProcessingStage("error");
      setError(err instanceof Error ? err.message : "Refresh failed");
    } finally {
      setBusy(false);
    }
  }

  const stageItems: Array<{ id: ProcessingStage; label: string }> = [
    { id: "uploading", label: "Uploading the scan" },
    { id: "processing", label: "Finding the floor and furniture" },
    { id: "loading_scene", label: "Loading the result" }
  ];

  function isStageDone(stage: ProcessingStage): boolean {
    const order: ProcessingStage[] = ["idle", "uploading", "processing", "loading_scene", "ready", "error"];
    return order.indexOf(processingStage) > order.indexOf(stage);
  }

  return (
    <main className="paper flex h-dvh flex-col gap-3 overflow-hidden p-3 md:gap-4 md:p-5">
      <header className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="" className="h-6 w-6" />
            Scandrop
          </Link>
          <span className="truncate text-sm text-muted-foreground">Demo</span>
        </div>
        {hasScene ? (
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" className="bg-card" onClick={resetScene}>
              <Plus className="h-4 w-4" />
              Upload a scan
            </Button>
            <Button size="icon-sm" variant="outline" className="bg-card" aria-label="Reload scene" disabled={busy} onClick={() => void refreshScene()}>
              <RefreshCcw className="h-4 w-4" />
            </Button>
          </div>
        ) : null}
      </header>

      <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,9fr)_minmax(0,11fr)] overflow-hidden rounded-xl border bg-card shadow-[0_24px_60px_-30px_rgb(20_32_31/0.35)] lg:grid-cols-[minmax(0,1fr)_25rem] lg:grid-rows-1">
        <section className="flex min-h-0 min-w-0 flex-col" aria-label="Room">
          <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b px-4 text-sm">
            <span className="truncate font-medium">{hasScene ? fileName : "No room loaded"}</span>
            {hasScene && summary ? (
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {summary.floor_area_m2.toFixed(1)} m², {summary.obstacle_count} objects found
              </span>
            ) : null}
          </div>

          <div className="relative flex min-h-0 flex-1 flex-col">
            {hasScene ? (
              <>
                  {/* Active viewer */}
                  {viewMode === "model" ? (
                    <ModelViewer modelUrl={modelUrl} placements={placementCandidates} marks={marks} floorY={sceneGraph ? -sceneGraph.room.floor_plane.d / sceneGraph.room.floor_plane.normal[1] : 0} className="h-full w-full rounded-none border-0" />
                  ) : (
                    <SpatialViewer sceneGraph={sceneGraph} className="h-full w-full rounded-none border-0" />
                  )}

                  {/* Overlay toggle */}
                  <div className="absolute left-3 bottom-3 z-10 flex items-center gap-1 rounded-lg border bg-card/90 p-1 shadow-md backdrop-blur">
                    <button
                      onClick={() => setViewMode("model")}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${viewMode === "model"
                          ? "bg-foreground text-background shadow-sm"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted"
                        }`}
                    >
                      3D Model
                    </button>
                    <button
                      onClick={() => setViewMode("spatial")}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${viewMode === "spatial"
                          ? "bg-foreground text-background shadow-sm"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted"
                        }`}
                    >
                      Floor Plan
                    </button>
                    <div className="mx-0.5 h-4 w-px bg-border" />
                    <button
                      onClick={() => setJsonOpen(true)}
                      className="rounded-md px-2 py-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      title="View scene graph" aria-label="View scene graph"
                    >
                      <Braces className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* JSON modal */}
                  <Dialog open={jsonOpen} onOpenChange={setJsonOpen}>
                    <DialogContent className="max-w-3xl max-h-[80vh] flex flex-col">
                      <DialogHeader>
                        <DialogTitle>Scene graph</DialogTitle>
                        <DialogDescription>What the model sees instead of the 3D file.</DialogDescription>
                      </DialogHeader>
                      <div className="min-h-0 flex-1 overflow-auto rounded-md border bg-muted/30 p-4">
                        <pre className="text-xs leading-5 text-foreground">{JSON.stringify(sceneGraph, null, 2)}</pre>
                      </div>
                    </DialogContent>
                  </Dialog>
              </>
            ) : (
              <div className="flex min-h-0 flex-1 p-4">
                <div
                  className={`relative flex min-h-0 flex-1 flex-col items-center justify-center rounded-lg border border-dashed p-6 text-center ${dragActive ? "border-brand bg-brand/5" : "border-input bg-muted"}`}
                  onDragOver={(event) => {
                    event.preventDefault();
                    if (!busy) setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(event) => {
                    event.preventDefault();
                    setDragActive(false);
                    const dropped = event.dataTransfer.files?.[0];
                    if (dropped && !busy) setFile(dropped);
                  }}
                >
                  {busy ? (
                    <div className="space-y-2 text-left text-sm" role="status">
                      {selectedFile ? (
                        stageItems.map((item) => {
                          const active = processingStage === item.id;
                          return (
                            <div className="flex items-center gap-2" key={item.id}>
                              <Loader2 className={active ? "h-4 w-4 animate-spin text-brand" : "h-4 w-4 opacity-0"} />
                              <span className={active ? "font-medium" : "text-muted-foreground"}>
                                {item.label}
                                {isStageDone(item.id) ? ", done" : ""}
                              </span>
                            </div>
                          );
                        })
                      ) : (
                        <div className="flex items-center gap-2">
                          <Loader2 className="h-4 w-4 animate-spin text-brand" />
                          Loading the sample room
                        </div>
                      )}
                    </div>
                  ) : (
                    <>
                      <input
                        type="file"
                        accept=".glb,.gltf,model/gltf-binary,model/gltf+json"
                        aria-label="Choose a GLB or glTF scan"
                        className="absolute inset-0 cursor-pointer opacity-0"
                        onChange={(event) => {
                          setFile(event.target.files?.[0] ?? null);
                          event.currentTarget.value = "";
                        }}
                      />
                      <UploadCloud className="mb-3 h-7 w-7 text-muted-foreground" />
                      <p className="font-medium">Drop a .glb or .gltf scan here</p>
                      <p className="mt-1 text-sm text-muted-foreground">or click to choose one</p>
                      {error ? (
                        <p role="alert" className="mt-4 rounded-md border border-destructive/30 bg-card px-3 py-2 text-sm text-destructive">
                          {error}
                        </p>
                      ) : null}
                      <Button size="sm" variant="outline" className="relative mt-5 bg-card" onClick={() => void loadSample()}>
                        Use the sample room
                      </Button>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>

        <section className="min-h-0 border-t lg:border-l lg:border-t-0" aria-label="Chat">
          <ChatPanel
            sceneId={sceneId}
            chatResetToken={chatResetToken}
            onFindFreeSpacesCandidates={setPlacementCandidates}
            onMarks={setMarks}
          />
        </section>
      </div>
    </main>
  );
}
