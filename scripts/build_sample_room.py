"""Build the web app's example room and everything derived from it.

Writes to web/public/sample:
  room.glb    the room model
  scenes/     the processed scene, copied into the scene store by the web app
  scene.json  scene graph, summary and the examples shown on the landing page
"""

from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

import numpy as np
import trimesh
from trimesh.visual.material import PBRMaterial

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from scandrop import mcp_tools  # noqa: E402
from scandrop.pipeline.import_gltf import create_scene_from_gltf  # noqa: E402
from scandrop.store import FileSceneStore  # noqa: E402

OUT = ROOT / "web" / "public" / "sample"
SCENE_ID = "sample-room"

# Shown on the landing page: button label, question, tool, its input, and a short version of its output.
# The ones in HERO are also drawn in 3D, so furniture mustn't hide their answers. obs_006 is the pouf.
HERO = {"Piano", "Wheelchair", "Flooring", "Hot tub"}
EXAMPLES = [
    ("Piano", "Will a piano fit?", "find_free_spaces", {"size_m": [1.5, 0.6, 1.2], "item": "piano"}, "best_spot"),
    ("Wheelchair", "Can a wheelchair get to the kitchen?", "find_path", {"start": "obs_006", "end": "kitchen", "width_m": 0.8}, "path"),
    ("Flooring", "How much flooring do I need?", "measure", {}, "floor"),
    ("Robot vacuum", "What will my robot vacuum miss?", "find_reachable_floor", {"width_m": 0.35}, "reach"),
    ("Gap", "How far is the bed from the table?", "measure", {"start": "bed", "end": "table"}, "gap"),
    ("Hot tub", "Will a hot tub fit?", "find_free_spaces", {"size_m": [2.2, 2.2, 0.9], "item": "hot tub"}, "best_spot"),
]


def summarize(kind: str, r: dict) -> str:
    if kind == "best_spot":
        return "best spot: x {0:.2f}, z {2:.2f}".format(*r["candidates"][0]["pos"]) if r["candidates"] else "0 spots found"
    if kind == "path":
        return f"{r['length_m']:.1f} m route, {r['tightest_m']} m at its tightest"
    if kind == "floor":
        return f"floor_area_m2: {r['floor_area_m2']}"
    if kind == "reach":
        return f"{r['reachable_percent']}% reachable, {len(r['missed'])} spot{'s' if len(r['missed']) != 1 else ''} missed"
    return f"distance_m: {r['distance_m']}"

WALL, OAK, WALNUT = "#f4f2ee", "#d9b48a", "#9c6f48"
BLUE, RED, WHITE, GREEN = "#7fa0c9", "#d9694a", "#fdfaf4", "#5d8f62"

parts: dict[str, list[trimesh.Trimesh]] = {}


def add(mesh: trimesh.Trimesh, color: str) -> None:
    # Split vertices so every face keeps its own flat normal.
    mesh.unmerge_vertices()
    parts.setdefault(color, []).append(mesh)


def box(x0, x1, y0, y1, z0, z1, color):
    mesh = trimesh.creation.box(extents=(x1 - x0, y1 - y0, z1 - z0))
    mesh.apply_translation(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
    add(mesh, color)


def cylinder(radius, y0, y1, x, z, color):
    mesh = trimesh.creation.cylinder(radius=radius, height=y1 - y0, sections=24)
    mesh.apply_transform(trimesh.transformations.rotation_matrix(np.pi / 2, (1, 0, 0)))
    mesh.apply_translation((x, (y0 + y1) / 2, z))
    add(mesh, color)


def ball(radius, x, y, z, color):
    mesh = trimesh.creation.icosphere(subdivisions=1, radius=radius)
    mesh.apply_translation((x, y, z))
    add(mesh, color)


def legs(x0, x1, z0, z1, top, color, w=0.05):
    for x in (x0, x1 - w):
        for z in (z0, z1 - w):
            box(x, x + w, 0, top, z, z + w, color)


def build_room() -> trimesh.Scene:
    # A single quad: a slab's underside would be detected as a lower floor.
    add(trimesh.Trimesh([[-2.6, 0, -2.1], [2.6, 0, -2.1], [2.6, 0, 2.1], [-2.6, 0, 2.1]], [[0, 2, 1], [0, 3, 2]]), "#e6cfae")
    # Left wall, then back wall around a window.
    box(-2.65, -2.6, 0, 2.4, -2.15, 2.1, WALL)
    box(-2.6, -0.75, 0, 2.4, -2.15, -2.1, WALL)
    box(0.45, 2.6, 0, 2.4, -2.15, -2.1, WALL)
    box(-0.75, 0.45, 0, 1.0, -2.15, -2.1, WALL)
    box(-0.75, 0.45, 2.1, 2.4, -2.15, -2.1, WALL)
    box(-0.17, -0.13, 1.0, 2.1, -2.14, -2.11, WHITE)
    # Wardrobe
    box(-2.5, -1.4, 0, 2.0, -2.05, -1.45, OAK)
    box(-1.96, -1.94, 0.1, 1.9, -1.45, -1.44, WALNUT)
    # Bed
    box(0.6, 2.2, 0.08, 0.3, -2.0, 0.05, OAK)
    box(0.6, 2.2, 0.08, 0.95, -2.08, -2.0, WALNUT)
    box(0.64, 2.16, 0.3, 0.5, -1.99, 0.02, WHITE)
    box(0.62, 2.18, 0.32, 0.53, -1.25, 0.04, BLUE)
    box(0.75, 1.3, 0.5, 0.64, -1.93, -1.53, WHITE)
    box(1.5, 2.05, 0.5, 0.64, -1.93, -1.53, WHITE)
    # Kitchenette: counter, sink, tap, hob
    box(-2.58, -1.98, 0, 0.86, -0.83, 1.13, WHITE)
    box(-2.6, -1.95, 0.86, 0.9, -0.85, 1.15, WALNUT)
    for z in (-0.35, 0.15, 0.65):
        box(-1.98, -1.975, 0.05, 0.82, z - 0.005, z + 0.005, WALNUT)
    box(-2.45, -2.1, 0.9, 0.905, -0.6, -0.15, "#b9c3c8")
    box(-2.52, -2.49, 0.9, 1.15, -0.39, -0.36, "#b9c3c8")
    box(-2.52, -2.36, 1.12, 1.15, -0.39, -0.36, "#b9c3c8")
    box(-2.48, -2.08, 0.9, 0.91, 0.15, 0.65, "#3c4650")
    # Table with two stools
    box(-1.05, 0.15, 0.7, 0.74, -0.9, -0.2, OAK)
    legs(-1.02, 0.12, -0.87, -0.23, 0.7, WALNUT)
    for x in (-0.78, -0.12):
        cylinder(0.16, 0.42, 0.46, x, -0.3, RED)
        cylinder(0.025, 0, 0.42, x, -0.3, WALNUT)
    # Rug
    box(-0.6, 1.5, 0.002, 0.015, 0.55, 1.75, "#d8dfe6")
    # Pouf
    cylinder(0.32, 0.02, 0.4, 1.55, 1.2, BLUE)
    # Plant and picture
    cylinder(0.15, 0, 0.3, -2.25, 1.65, "#c9744f")
    ball(0.24, -2.25, 0.62, 1.65, GREEN)
    ball(0.17, -2.12, 0.44, 1.72, GREEN)
    ball(0.18, -2.33, 0.47, 1.54, GREEN)
    box(-2.6, -2.57, 1.2, 1.8, -0.35, 0.45, RED)
    box(-2.57, -2.56, 1.25, 1.75, -0.3, 0.4, WHITE)

    scene = trimesh.Scene()
    for color, meshes in parts.items():
        mesh = trimesh.util.concatenate(meshes)
        rgb = [int(color[i : i + 2], 16) / 255 for i in (1, 3, 5)]
        # glTF factors are linear; the palette is sRGB.
        linear = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb]
        mesh.visual = trimesh.visual.TextureVisuals(
            material=PBRMaterial(baseColorFactor=[*linear, 1.0], metallicFactor=0.0, roughnessFactor=0.9)
        )
        mesh.vertex_normals  # export normals
        scene.add_geometry(mesh, geom_name=color)
    return scene


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    glb = OUT / "room.glb"
    glb.write_bytes(build_room().export(file_type="glb", include_normals=True))

    shutil.rmtree(OUT / "scenes", ignore_errors=True)
    store = FileSceneStore(OUT / "scenes")
    store._generate_scene_id = lambda: SCENE_ID  # type: ignore[method-assign]
    scene_id, version = create_scene_from_gltf(path=str(glb), store=store)
    graph = store.load_scene_graph(scene_id)
    # Don't commit this machine's paths.
    store._save_manifest(store._load_manifest(scene_id).model_copy(update={"source_path": None}))

    # Run the real MCP tools, and keep what each one would have drawn in the viewer.
    checks: list[dict] = []
    mcp_tools.store = store
    mcp_tools.viewer.url = lambda _: "viewer"  # type: ignore[method-assign]
    mcp_tools.viewer.add_check = lambda _, check: checks.append(check)  # type: ignore[method-assign]
    for label, question, tool, args, kind in EXAMPLES:
        result = getattr(mcp_tools, f"tool_{tool}")(scene_id=scene_id, question=question, **args)
        check = checks[-1]
        check["placements"] = check["placements"][:1]
        shown = {k: v for k, v in args.items() if k != "item"}
        check.update(label=label, hero=label in HERO, input=", ".join(f"{k}: {v}" for k, v in shown.items()), output=summarize(kind, result))

    payload = {
        "scene_id": scene_id,
        "version": version,
        "summary": store.get_summary(scene_id).model_dump(mode="json"),
        "graph": graph.model_dump(mode="json"),
        "examples": checks,
    }
    (OUT / "scene.json").write_text(json.dumps(payload, indent=2) + "\n")
    for o in graph.obstacles:
        xs, zs = zip(*o.footprint_xz)
        print(o.semantic.label, [round(v, 2) for v in (min(xs), max(xs), min(zs), max(zs))])
    print(payload["summary"], *(f"\n{c['question']} {c['answer']}" for c in checks))


if __name__ == "__main__":
    main()
