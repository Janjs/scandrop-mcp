from __future__ import annotations

import functools
import os
from collections.abc import Callable
from typing import Any

import anyio.to_thread
from mcp.server.fastmcp import FastMCP

from scandrop.pipeline.import_gltf import create_scene_from_gltf
from scandrop.pipeline.placement import check_fit, closest_obstacle, find_free_spaces
from scandrop.pipeline.space import Target, find_path, find_reachable_floor, measure
from scandrop.schemas import (
    CheckFitRequest,
    CreateSceneFromGltfRequest,
    FindFreeSpacesRequest,
    PoseModel,
    SceneGraphModel,
)
from scandrop.store import FileSceneStore
from scandrop.viewer import Viewer

# Set on the hosted server, where scans are uploaded instead of read from disk.
PUBLIC_URL = os.environ.get("SCANDROP_PUBLIC_URL", "").rstrip("/")

store = FileSceneStore()
viewer = Viewer(store, PUBLIC_URL or None)
mcp = FastMCP(
    "scandrop",
    instructions=(
        "Scandrop answers questions about 3D room scans. "
        + ("Call upload_scan to load one. " if PUBLIC_URL else "")
        + "Results include viewer_url, a page that shows the room and draws each answer. "
        "Give the user that link the first time you "
        "get it. The page updates itself, so don't repeat the link after that. Pass "
        "question, and item where there is one, so the page can label what it shows. Doors aren't detected, so "
        "ask the user where one is if it matters."
    ),
)


def _tool(name: str, local_only: bool = False) -> Callable[[Callable], Callable]:
    """Register a tool. Local-only tools read this computer's disk or list its scenes, so they're never hosted."""

    def register(function: Callable) -> Callable:
        @functools.wraps(function)
        async def run(*args: Any, **kwargs: Any) -> Any:
            # On a thread, so one slow question doesn't hold up everyone else's.
            return await anyio.to_thread.run_sync(functools.partial(function, *args, **kwargs))

        if not (local_only and PUBLIC_URL):
            mcp.tool(name=name)(run)
        return function

    return register


def scene_overview(scene_id: str, version: int) -> dict[str, Any]:
    """What the model needs to know about a scan that was just imported."""
    status = store.get_status(scene_id=scene_id)
    summary = store.get_summary(scene_id=scene_id, version=version)
    return {
        "scene_id": scene_id,
        "version": version,
        "status": status.model_dump(mode="json"),
        "summary": summary.model_dump(mode="json"),
        **({"viewer_url": url} if (url := viewer.url(scene_id)) else {}),
    }


def _show(scene_id: str, **check: Any) -> dict[str, str]:
    """Draw a result in the viewer and return the link to it."""
    url = viewer.url(scene_id)
    if url is None:
        return {}
    viewer.add_check(scene_id, {"hits": [], "placements": [], "lines": [], "areas": [], "ok": True, **check})
    return {"viewer_url": url}


def _thing(label: str) -> str:
    return {"unknown": "nearest object", "storage": "storage unit"}.get(label, label)


def _between(labels: list[str]) -> str:
    names = ["another object" if label == "unknown" else f"the {_thing(label)}" for label in labels]
    if len(set(names)) == 1 and len(names) == 2:
        return f"two {_thing(labels[0])}s" if labels[0] != "unknown" else "two objects"
    return " and ".join(names)


def _distance(meters: float) -> str:
    return f"{meters:.2f} m" if meters >= 1 else f"{meters * 100:.0f} cm"


def _show_placement(
    tool: str,
    scene_id: str,
    scene_graph: SceneGraphModel,
    item: str,
    question: str | None,
    size_m: tuple[float, float, float],
    poses: list[PoseModel],
    reasons: list[str],
) -> dict[str, str]:
    """Draw an item in the spots it was tried in."""
    ok = bool(poses) and not reasons
    name = item[:1].upper() + item[1:]
    hits = [reason.split(":", 1)[1] for reason in reasons if reason.startswith("collides_obstacle:")]
    size = f"{size_m[0] * 100:.0f} × {size_m[1] * 100:.0f} cm"
    tag = "Fits" if ok else "Doesn't fit"
    if ok:
        answer = f"{name} fits. It takes up {size} of floor."
        closest = closest_obstacle(scene_graph, size_m, poses[0])
        if closest:
            label, gap = closest
            thing = _thing(label)
            tag = f"Fits, {gap * 100:.0f} cm from the {thing}"
            answer += f" The {thing} is {gap * 100:.0f} cm away."
    elif not poses:
        answer = f"{name} doesn't fit anywhere. It needs {size} of clear floor."
    else:
        labels = {o.id: o.semantic.label if o.semantic else "unknown" for o in scene_graph.obstacles}
        blockers = [f"hits the {labels.get(h, 'unknown')}".replace("the unknown", "another object") for h in hits]
        if "out_of_bounds" in reasons:
            blockers.append("goes past the edge of the floor")
        answer = f"{name} doesn't fit there. It {' and '.join(blockers)}."
    return _show(
        scene_id,
        tool=tool,
        question=question,
        answer=answer,
        tag=tag,
        ok=ok,
        hits=hits,
        size_m=size_m,
        placements=[pose.model_dump(mode="json") for pose in poses],
    )


@_tool("create_scene_from_gltf", local_only=True)
def tool_create_scene_from_gltf(path: str) -> dict[str, Any]:
    request = CreateSceneFromGltfRequest(path=path)
    scene_id, version = create_scene_from_gltf(path=request.path, store=store)
    return {"scene_id": scene_id, "version": version}


@_tool("onboard_scene", local_only=True)
def tool_onboard_scene(path: str) -> dict[str, Any]:
    """
    One-step scene onboarding for chat UX.
    Input only needs the local GLB/GLTF path.
    """
    request = CreateSceneFromGltfRequest(path=path)
    scene_id, version = create_scene_from_gltf(path=request.path, store=store)
    return scene_overview(scene_id, version)


if PUBLIC_URL:

    @_tool("upload_scan")
    def tool_upload_scan() -> dict[str, str]:
        """
        How to load a .glb scan. Start here unless you already have a scene_id.
        If you can run commands on the user's computer, run the command with the path to their scan.
        Otherwise give the user the upload page, and ask for the scene ID it shows them.
        """
        return {
            "command": f"curl -T /path/to/scan.glb {PUBLIC_URL}/scenes",
            "upload_page": f"{PUBLIC_URL}/upload",
            "privacy": "The scan is uploaded, measured and deleted. The room's outline and furniture sizes are kept for up to 7 days, and anyone with the scene ID can see them.",
        }


@_tool("get_processing_status")
def tool_get_processing_status(scene_id: str) -> dict[str, Any]:
    status = store.get_status(scene_id=scene_id)
    return status.model_dump(mode="json")


@_tool("get_scene_summary")
def tool_get_scene_summary(scene_id: str, version: int | None = None) -> dict[str, Any]:
    summary = store.get_summary(scene_id=scene_id, version=version)
    return summary.model_dump(mode="json")


@_tool("get_scene_graph")
def tool_get_scene_graph(scene_id: str, version: int | None = None) -> dict[str, Any]:
    scene_graph = store.load_scene_graph(scene_id=scene_id, version=version)
    return scene_graph.model_dump(mode="json")


@_tool("find_free_spaces")
def tool_find_free_spaces(
    scene_id: str,
    size_m: tuple[float, float, float],
    version: int | None = None,
    clearance_m: float = 0.05,
    yaw_steps: int = 4,
    grid_step_m: float = 0.1,
    max_results: int = 5,
    near: str | None = None,
    item: str = "item",
    question: str | None = None,
) -> dict[str, Any]:
    """
    Find places where an item fits, and draw them in the viewer.
    size_m is [width, depth, height]. Set near to an object's id or label, such as "bed", to look next to it.
    item is what is being placed, such as "bedside table". question is what the user asked, in their words.
    """
    request = FindFreeSpacesRequest(
        scene_id=scene_id,
        version=version,
        size_m=size_m,
        clearance_m=clearance_m,
        yaw_steps=yaw_steps,
        grid_step_m=grid_step_m,
        max_results=max_results,
        near=near,
    )
    scene_graph = store.load_scene_graph(scene_id=request.scene_id, version=request.version)
    result = find_free_spaces(
        scene_graph=scene_graph,
        size_m=request.size_m,
        clearance_m=request.clearance_m,
        yaw_steps=request.yaw_steps,
        grid_step_m=request.grid_step_m,
        max_results=request.max_results,
        near=request.near,
    )
    poses = [PoseModel(pos=c.pos, yaw_rad=c.yaw_rad) for c in result.candidates]
    link = _show_placement("find_free_spaces", scene_id, scene_graph, item, question, request.size_m, poses, [])
    return {**result.model_dump(mode="json"), **link}


@_tool("check_fit")
def tool_check_fit(
    scene_id: str,
    size_m: tuple[float, float, float],
    pose: dict[str, Any],
    version: int | None = None,
    clearance_m: float = 0.0,
    item: str = "item",
    question: str | None = None,
) -> dict[str, Any]:
    """
    Check whether an item fits at one exact spot, and draw it in the viewer.
    pose is {"pos": [x, y, z], "yaw_rad": 0}, where pos is the center of the item.
    item is what is being placed, such as "bedside table". question is what the user asked, in their words.
    """
    request = CheckFitRequest(
        scene_id=scene_id,
        version=version,
        size_m=size_m,
        pose=pose,
        clearance_m=clearance_m,
    )
    scene_graph = store.load_scene_graph(scene_id=request.scene_id, version=request.version)
    result = check_fit(
        scene_graph=scene_graph,
        size_m=request.size_m,
        pose=request.pose,
        clearance_m=request.clearance_m,
    )
    link = _show_placement(
        "check_fit", scene_id, scene_graph, item, question, request.size_m, [request.pose], result.reasons
    )
    return {**result.model_dump(mode="json"), **link}


@_tool("measure")
def tool_measure(
    scene_id: str,
    start: Target | None = None,
    end: Target | None = None,
    version: int | None = None,
    question: str | None = None,
) -> dict[str, Any]:
    """
    Measure the room, or the gap between two things in it. Leave out start and end for the room's area and size.
    start and end are each an object's id or label, "wall", or a floor point [x, z].
    question is what the user asked, in their words.
    """
    scene_graph = store.load_scene_graph(scene_id=scene_id, version=version)
    result = measure(scene_graph, start, end)
    if result.distance_m is not None:
        answer = f"The gap is {_distance(result.distance_m)}."
        tag, lines, areas = _distance(result.distance_m), [result.points_xz], []
    else:
        answer = (
            f"The floor is {result.floor_area_m2:.1f} m². The room is {result.length_m:.2f} × {result.width_m:.2f} m, "
            f"and {result.height_m:.2f} m high."
        )
        tag, lines, areas = f"{result.floor_area_m2:.1f} m²", [], [scene_graph.room.floor_polygon_xz]
    link = _show(scene_id, tool="measure", question=question, answer=answer, tag=tag, lines=lines, areas=areas)
    return {**result.model_dump(mode="json", exclude_none=True), **link}


@_tool("find_path")
def tool_find_path(
    scene_id: str,
    start: Target,
    end: Target,
    width_m: float = 0.6,
    version: int | None = None,
    question: str | None = None,
) -> dict[str, Any]:
    """
    Check whether something width_m wide can get from start to end, and draw the route.
    A person needs about 0.6, a wheelchair about 0.8, a robot vacuum about 0.35.
    start and end are each an object's id or label, or a floor point [x, z].
    question is what the user asked, in their words.
    """
    if width_m <= 0:
        raise ValueError("width_m must be > 0")
    scene_graph = store.load_scene_graph(scene_id=scene_id, version=version)
    result = find_path(scene_graph, start, end, width_m)
    if result.ok:
        answer = f"Yes. The route is {result.length_m:.1f} m." if result.length_m else "Yes. They're already within reach."
        tag = "Gets through"
        if result.tightest_m is not None:
            answer += f" The tightest spot is about {_distance(result.tightest_m)}, between {_between(result.tightest_between)}."
    elif result.widest_m:
        answer = f"No. It needs {_distance(width_m)}, and the widest thing that gets through is about {_distance(result.widest_m)}."
        tag = f"Only {_distance(result.widest_m)} wide"
        if result.tightest_between:
            answer += f" The tightest spot is between {_between(result.tightest_between)}."
    else:
        answer, tag = "No. There's no way through.", "No way through"
    link = _show(
        scene_id,
        tool="find_path",
        question=question,
        answer=answer,
        tag=tag,
        ok=result.ok,
        lines=[result.path_xz] if len(result.path_xz) > 1 else [],
        line_width_m=width_m if result.ok else result.widest_m,
        tag_at=None if result.ok else result.tightest_xz,
    )
    return {**result.model_dump(mode="json", exclude_none=True), **link}


@_tool("find_reachable_floor")
def tool_find_reachable_floor(
    scene_id: str,
    width_m: float = 0.35,
    start: Target | None = None,
    version: int | None = None,
    question: str | None = None,
) -> dict[str, Any]:
    """
    Work out how much of the floor something width_m wide can reach, and draw the spots it misses.
    Good for robot vacuums (about 0.35) and wheelchairs (about 0.8). Space under furniture counts as blocked.
    start is where it begins, as an object's id or label, or a floor point [x, z].
    question is what the user asked, in their words.
    """
    if width_m <= 0:
        raise ValueError("width_m must be > 0")
    scene_graph = store.load_scene_graph(scene_id=scene_id, version=version)
    result = find_reachable_floor(scene_graph, width_m, start)
    percent = f"{result.reachable_percent:.0f}%"
    answer = f"It reaches {percent} of the open floor."
    if result.missed:
        count = len(result.missed)
        places = sorted({_thing(spot.near) for spot in result.missed if spot.near != "unknown"})
        answer += f" It misses {count} spot{'s' if count > 1 else ''}"
        answer += f", by the {' and the '.join(places)}." if places else "."
    link = _show(
        scene_id,
        tool="find_reachable_floor",
        question=question,
        answer=answer,
        tag=f"Misses {sum(spot.area_m2 for spot in result.missed):.1f} m²" if result.missed else f"Reaches {percent}",
        ok=not result.missed,
        areas=[spot.outline_xz for spot in result.missed] or [scene_graph.room.floor_polygon_xz],
    )
    return {**result.model_dump(mode="json"), **link}


@_tool("list_scenes", local_only=True)
def tool_list_scenes() -> list[dict[str, Any]]:
    scenes = store.list_scenes()
    return [entry.model_dump(mode="json") for entry in scenes]
