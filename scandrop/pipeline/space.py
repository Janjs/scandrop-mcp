"""Distances, routes and reachable floor, worked out on the floor plan."""

from __future__ import annotations

import heapq
import math
from dataclasses import dataclass

import numpy as np
import shapely
from scipy import ndimage
from shapely.geometry import LineString, Point, Polygon
from shapely.geometry.base import BaseGeometry
from shapely.ops import nearest_points, unary_union

from scandrop.pipeline.placement import objects_called
from scandrop.schemas import (
    FindPathResponse,
    MeasureResponse,
    MissedSpot,
    ReachableFloorResponse,
    SceneGraphModel,
    Vec2,
)

# An object's id or label, "wall", or a point on the floor.
Target = str | Vec2

GRID_M = 0.05
MAX_GRID_CELLS = 60_000
# How close something must get to an object to have arrived at it.
REACH_M = 0.15
WIDTH_STEP_M = 0.05
MAX_WIDTH_M = 2.0
# Gaps this small count as touching the wall.
TOUCHING_M = 0.05
MIN_WALL_M = 0.5
MIN_MISSED_M2 = 0.05


def _floor(scene: SceneGraphModel) -> Polygon:
    return Polygon(scene.room.floor_polygon_xz)


def _objects(scene: SceneGraphModel) -> list[tuple[str, Polygon]]:
    return [(o.semantic.label if o.semantic else "unknown", Polygon(o.footprint_xz)) for o in scene.obstacles]


def _xz(point: Point) -> Vec2:
    return (round(point.x, 3), round(point.y, 3))


def _resolve(scene: SceneGraphModel, target: Target) -> list[BaseGeometry]:
    if not isinstance(target, str):
        return [Point(target)]
    if target.lower() == "wall":
        corners = list(_floor(scene).simplify(0.15).exterior.coords)
        walls = [LineString(pair) for pair in zip(corners, corners[1:])]
        return [wall for wall in walls if wall.length >= MIN_WALL_M]
    return [Polygon(o.footprint_xz) for o in objects_called(scene, target)]


def measure(scene: SceneGraphModel, start: Target | None = None, end: Target | None = None) -> MeasureResponse:
    if (start is None) != (end is None):
        raise ValueError("Give both start and end to measure a gap, or neither to measure the room")
    if start is None or end is None:
        floor = _floor(scene)
        corners = np.asarray(floor.minimum_rotated_rectangle.exterior.coords)
        sides = np.linalg.norm(np.diff(corners, axis=0), axis=1)
        normal, d = scene.room.floor_plane.normal, scene.room.floor_plane.d
        floor_y = (-d - normal[0] * floor.centroid.x - normal[2] * floor.centroid.y) / normal[1]
        return MeasureResponse(
            floor_area_m2=round(floor.area, 2),
            perimeter_m=round(floor.length, 2),
            length_m=round(float(sides.max()), 2),
            width_m=round(float(sides.min()), 2),
            height_m=round(scene.room.bounds_aabb.max[1] - floor_y, 2),
        )

    pairs = [(a, b) for a in _resolve(scene, start) for b in _resolve(scene, end) if not a.equals(b)]
    if not pairs:
        raise ValueError("start and end are the same thing")
    pairs.sort(key=lambda pair: pair[0].distance(pair[1]))
    best = pairs[0]
    if "wall" in (start, end):
        # Furniture usually touches one wall. The gap people ask about is the next one.
        best = next((pair for pair in pairs if pair[0].distance(pair[1]) > TOUCHING_M), best)
    a, b = nearest_points(*best)
    return MeasureResponse(distance_m=round(a.distance(b), 2), points_xz=[_xz(a), _xz(b)])


@dataclass
class _Grid:
    """The floor as square cells. clearance is the distance from each cell to the closest wall or object."""

    step: float
    xs: np.ndarray
    zs: np.ndarray
    points: np.ndarray
    open_floor: np.ndarray
    clearance: np.ndarray
    blockers: BaseGeometry

    def passable(self, width_m: float) -> np.ndarray:
        # Half a cell of slack, since a cell's center rarely lands on the middle of a gap.
        return self.open_floor & (self.clearance >= width_m / 2 - self.step / 2)

    def point(self, cell: tuple[int, int]) -> Vec2:
        return (float(self.xs[cell[1]]), float(self.zs[cell[0]]))

    def outline(self, mask: np.ndarray) -> BaseGeometry:
        half = self.step / 2
        rows, cols = np.nonzero(mask)
        x, z = self.xs[cols], self.zs[rows]
        return shapely.union_all(shapely.box(x - half, z - half, x + half, z + half)).simplify(self.step / 2)


def _grid(scene: SceneGraphModel) -> _Grid:
    floor = _floor(scene)
    objects = unary_union([polygon for _, polygon in _objects(scene)])
    blockers = unary_union([floor.exterior, objects])
    min_x, min_z, max_x, max_z = floor.bounds
    step = max(GRID_M, math.sqrt((max_x - min_x) * (max_z - min_z) / MAX_GRID_CELLS))
    xs = np.arange(min_x + step / 2, max_x, step)
    zs = np.arange(min_z + step / 2, max_z, step)
    x, z = np.meshgrid(xs, zs)
    points = shapely.points(x, z)
    open_floor = shapely.contains_xy(floor, x, z) & ~shapely.contains_xy(objects, x, z)
    return _Grid(step, xs, zs, points, open_floor, shapely.distance(points, blockers), blockers)


def _regions(mask: np.ndarray) -> np.ndarray:
    return ndimage.label(mask, structure=np.ones((3, 3)))[0]


def _shortest(grid: _Grid, mask: np.ndarray, starts: np.ndarray, ends: np.ndarray) -> list[Vec2]:
    cost = np.full(mask.shape, np.inf)
    previous: dict[tuple[int, int], tuple[int, int]] = {}
    queue: list[tuple[float, tuple[int, int]]] = []
    for cell in map(tuple, np.argwhere(starts & mask).tolist()):
        cost[cell] = 0.0
        heapq.heappush(queue, (0.0, cell))
    while queue:
        distance, cell = heapq.heappop(queue)
        if distance > cost[cell]:
            continue
        if ends[cell]:
            path = [cell]
            while cell in previous:
                cell = previous[cell]
                path.append(cell)
            return [grid.point(c) for c in reversed(path)]
        for dr in (-1, 0, 1):
            for dc in (-1, 0, 1):
                r, c = cell[0] + dr, cell[1] + dc
                if not (0 <= r < mask.shape[0] and 0 <= c < mask.shape[1]) or not mask[r, c]:
                    continue
                total = distance + math.hypot(dr, dc)
                if total < cost[r, c]:
                    cost[r, c] = total
                    previous[(r, c)] = cell
                    heapq.heappush(queue, (total, (r, c)))
    return []


def _straighten(path: list[Vec2], blockers: BaseGeometry, gap: float) -> list[Vec2]:
    """Drop corners wherever a straight line keeps the same distance from everything."""
    result = path[:1]
    i = 0
    while i < len(path) - 1:
        j = len(path) - 1
        while j > i + 1 and LineString([path[i], path[j]]).distance(blockers) < gap:
            j -= 1
        result.append(path[j])
        i = j
    return result


def find_path(scene: SceneGraphModel, start: Target, end: Target, width_m: float) -> FindPathResponse:
    grid = _grid(scene)
    start_shape = unary_union(_resolve(scene, start))
    end_shape = unary_union(_resolve(scene, end))
    to_start = shapely.distance(grid.points, start_shape)
    to_end = shapely.distance(grid.points, end_shape)

    def route(width: float) -> tuple[np.ndarray, np.ndarray, np.ndarray] | None:
        mask = grid.passable(width)
        regions = _regions(mask)
        arrived = width / 2 + REACH_M
        starts, ends = mask & (to_start <= arrived), mask & (to_end <= arrived)
        shared = np.intersect1d(regions[starts], regions[ends])
        if shared.size == 0:
            return None
        return np.isin(regions, shared), starts, ends

    widths = np.arange(WIDTH_STEP_M, MAX_WIDTH_M + WIDTH_STEP_M / 2, WIDTH_STEP_M)
    widest = 0.0
    for width in widths:
        if route(float(width)) is None:
            break
        widest = float(width)
    found = route(width_m)
    ok = found is not None
    if ok:
        widest = max(widest, width_m)
    used = width_m if ok else widest
    found = found or (route(widest) if widest else None)
    if found is None:
        return FindPathResponse(ok=False, widest_m=0.0)

    path = _straighten(_shortest(grid, *found), grid.blockers, used / 2 - grid.step)
    line = LineString(path if len(path) > 1 else path * 2)

    # The tightest spot, ignoring the ends, which touch the start and end objects by design.
    ends_zone = unary_union([start_shape, end_shape]).buffer(used / 2 + REACH_M + grid.step)
    along = [line.interpolate(d) for d in np.arange(0, line.length + grid.step, grid.step)]
    middle = [point for point in along if not ends_zone.contains(point)]
    tightest, tightest_m, between = None, None, []
    if middle:
        things = [(label, p) for label, p in _objects(scene) if not p.equals(start_shape) and not p.equals(end_shape)]
        things.append(("wall", _floor(scene).exterior))

        def sides_of(point: Point) -> list[tuple[float, str]]:
            return sorted((shape.distance(point), label) for label, shape in things)[:2]

        spot = min(middle, key=lambda point: sum(distance for distance, _ in sides_of(point)))
        tightest = _xz(spot)
        sides = sides_of(spot)
        between = [label for _, label in sides]
        # A route that exists is at least as wide as what was asked for.
        tightest_m = round(max(sum(distance for distance, _ in sides), used), 2)
    return FindPathResponse(
        ok=ok,
        widest_m=round(widest, 2),
        length_m=round(line.length, 2),
        path_xz=[(round(x, 3), round(z, 3)) for x, z in path],
        tightest_m=tightest_m,
        tightest_xz=tightest,
        tightest_between=between,
    )


def find_reachable_floor(scene: SceneGraphModel, width_m: float, start: Target | None = None) -> ReachableFloorResponse:
    grid = _grid(scene)
    regions = _regions(grid.passable(width_m))
    if start is None:
        sizes = np.bincount(regions.ravel())
        sizes[0] = 0
        reached = regions == sizes.argmax() if sizes.any() else np.zeros_like(grid.open_floor)
    else:
        near = shapely.distance(grid.points, unary_union(_resolve(scene, start))) <= width_m / 2 + REACH_M
        reached = np.isin(regions, np.setdiff1d(regions[near], [0]))
    # Everything under the machine counts as reached, not only where its center goes.
    swept = ndimage.distance_transform_edt(~reached) * grid.step <= (width_m + grid.step) / 2 if reached.any() else reached
    swept &= grid.open_floor

    cell_m2 = grid.step**2
    missed_regions = _regions(grid.open_floor & ~swept)
    things = [*_objects(scene), ("wall", _floor(scene).exterior)]
    missed = []
    for i in range(1, missed_regions.max() + 1):
        mask = missed_regions == i
        area = float(mask.sum()) * cell_m2
        if area < MIN_MISSED_M2:
            continue
        outline = grid.outline(mask)
        if not isinstance(outline, Polygon):
            outline = max(outline.geoms, key=lambda part: part.area)
        near_thing = min(things, key=lambda thing: thing[1].distance(outline.representative_point()))[0]
        missed.append(
            MissedSpot(
                area_m2=round(area, 2),
                near=near_thing,
                outline_xz=[(round(x, 3), round(z, 3)) for x, z in outline.exterior.coords[:-1]],
            )
        )
    missed.sort(key=lambda spot: -spot.area_m2)
    open_cells = int(grid.open_floor.sum())
    return ReachableFloorResponse(
        reachable_m2=round(float(swept.sum()) * cell_m2, 2),
        reachable_percent=round(100 * float(swept.sum()) / open_cells, 1) if open_cells else 0.0,
        missed=missed,
    )
