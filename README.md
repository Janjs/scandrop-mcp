# scandrop

Scandrop is an MCP server that lets any LLM answer questions about a 3D scan of a room, like "Where can I fit a bedside table by the bed?"

Give it a `.glb` or `.gltf` scan, for example one captured with [Polycam](https://poly.cam/). Scandrop finds the floor and the furniture, then gives the model tools to check what fits where. Scandrop does the geometry in code, so the model never has to guess at measurements.

**Live demo:** [scandrop.janjs.dev](https://scandrop.janjs.dev/)

<p>
  <img src="docs/screenshots/claude-ingest-pipeline.png" alt="Claude Desktop ingest pipeline" width="49%" />
  <img src="docs/screenshots/claude-bedside-placement.png" alt="Claude Desktop bedside placement result" width="49%" />
</p>

## Get started

You need [uv](https://docs.astral.sh/uv/) and an app that can run local MCP servers over stdio.

1. Clone this repo and install the dependencies:

   ```bash
   uv sync --python 3.12
   ```

2. Add Scandrop to your MCP client, using the path to your clone. In Claude Desktop, this goes in `claude_desktop_config.json`:

   ```json
   {
     "mcpServers": {
       "scandrop": {
         "command": "uv",
         "args": ["run", "--project", "/absolute/path/to/scandrop-mcp", "python", "-m", "scandrop.main"]
       }
     }
   }
   ```

   Other clients may use a different config format, but the `command` and `args` stay the same.

3. Restart the client and give it the path to a scan. The repo includes [`test.glb`](test.glb) if you don't have one:

   ```text
   Please onboard this 3D model: /absolute/path/to/scandrop-mcp/test.glb
   ```

4. Ask about the room:

   ```text
   Where do I fit a bedside table by the bed?
   ```

Scandrop reads the scan from your disk, so you don't need to attach it or set up a filesystem server.

## How it works

1. **Import.** Scandrop loads the scan and samples points from its surfaces.
2. **Find the room.** It detects the floor, traces its outline, and groups the points above it into obstacles. Each obstacle gets a bounding box and a guessed label: `bed`, `kitchen`, `table`, `storage`, or `unknown`.
3. **Save.** It writes the result, called the scene graph, to `data/scenes/{scene_id}/v{version}/scene_graph.json`. Set `SCANDROP_DATA_DIR` to store scenes elsewhere.
4. **Answer.** The placement tools test an object's footprint against the floor outline and the obstacles.

Labels come from size and position rules, so they can be wrong. Placement checks ignore height, so they won't tell you that a tall shelf hits a low ceiling.

[How the server works](docs/how-scandrop-mcp-works.md) covers each step in detail.

## Web app

The `web` folder has a UI that shows the scan, the detected floor and obstacles, and a chat panel.

![Scandrop web bedside table placement](docs/screenshots/web-bedside-placement.png)

After running `uv sync` in the repo root:

```bash
cd web
pnpm install
pnpm dev
```

Then open `http://localhost:3000`. The chat uses Gemini, so set `GOOGLE_GENERATIVE_AI_API_KEY` in `web/.env.local`. See [web/README.md](web/README.md) for a walkthrough.

## MCP tools

All distances are in meters and Y is up. `size_m` is `[width, depth, height]`, positions are `[x, y, z]`, and `yaw_rad` is the rotation around Y in radians.

### `onboard_scene`

Imports a scan and returns its ID, status, and summary. Start here.

Input:

```json
{ "path": "/absolute/path/to/scan.glb" }
```

Output:

```json
{
  "scene_id": "ab12cd34ef56",
  "version": 1,
  "status": { "status": "ready", "message": null },
  "summary": {
    "bounds_aabb": { "min": [0.0, -0.1, -2.0], "max": [5.2, 2.8, 4.4] },
    "floor_area_m2": 17.42,
    "obstacle_count": 6
  }
}
```

### `create_scene_from_gltf`

Imports a scan and returns only its ID and version.

Input:

```json
{ "path": "/absolute/path/to/scan.glb" }
```

Output:

```json
{ "scene_id": "ab12cd34ef56", "version": 1 }
```

### `list_scenes`

Lists every imported scan, newest first.

Input:

```json
{}
```

Output:

```json
[
  {
    "scene_id": "ab12cd34ef56",
    "created_at": "2026-02-18T20:00:00Z",
    "latest_version": 1
  }
]
```

### `get_processing_status`

Returns `ready`, `processing`, or `error`, with the error message if the import failed.

Input:

```json
{ "scene_id": "ab12cd34ef56" }
```

Output:

```json
{ "status": "ready", "message": null }
```

### `get_scene_summary`

Returns the room bounds, floor area, and obstacle count. Uses the latest version if you omit `version`.

Input:

```json
{ "scene_id": "ab12cd34ef56", "version": 1 }
```

Output:

```json
{
  "bounds_aabb": { "min": [0.0, -0.1, -2.0], "max": [5.2, 2.8, 4.4] },
  "floor_area_m2": 17.42,
  "obstacle_count": 6
}
```

### `get_scene_graph`

Returns the full scene graph: floor plane, floor outline, and obstacles.

Input:

```json
{ "scene_id": "ab12cd34ef56", "version": 1 }
```

Output:

```json
{
  "units": "meters",
  "room": {
    "floor_plane": { "normal": [0.0, 1.0, 0.0], "d": -0.02 },
    "floor_polygon_xz": [[0.0, 0.0], [5.0, 0.0], [5.0, 4.0], [0.0, 4.0]],
    "bounds_aabb": { "min": [0.0, -0.1, 0.0], "max": [5.0, 2.7, 4.0] }
  },
  "obstacles": [
    {
      "id": "obs_001",
      "footprint_xz": [[1.0, 1.0], [1.8, 1.0], [1.8, 1.7], [1.0, 1.7]],
      "obb": {
        "center": [1.4, 0.5, 1.35],
        "extent": [0.8, 1.0, 0.7],
        "rotation": [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]]
      },
      "semantic": { "label": "table", "confidence": 0.56 }
    }
  ]
}
```

### `find_free_spaces`

Searches a grid of positions and rotations for places where an object fits. Returns the best matches first, favoring spots near the walls.

Input:

```json
{
  "scene_id": "ab12cd34ef56",
  "size_m": [2.0, 0.9, 0.8],
  "clearance_m": 0.5,
  "yaw_steps": 4,
  "grid_step_m": 0.2,
  "max_results": 3
}
```

Output:

```json
{
  "candidates": [
    {
      "pos": [4.0, 0.4, 1.2],
      "yaw_rad": 1.57,
      "score": 1.246,
      "notes": ["wall_distance_m=0.184", "center_distance_m=1.430"]
    }
  ]
}
```

### `check_fit`

Checks one exact position. If the object does not fit, `reasons` says whether it leaves the floor (`out_of_bounds`) or hits an obstacle (`collides_obstacle:<id>`).

Input:

```json
{
  "scene_id": "ab12cd34ef56",
  "size_m": [2.0, 0.9, 0.8],
  "pose": { "pos": [1.2, 0.4, -0.8], "yaw_rad": 1.57 },
  "clearance_m": 0.3
}
```

Output:

```json
{
  "ok": false,
  "reasons": ["collides_obstacle:obs_002"]
}
```

## Command line and HTTP API

Import a scan without an MCP client:

```bash
uv run python scripts/ingest.py path/to/scan.glb
```

Run the optional debug API on `http://127.0.0.1:8000`:

```bash
uv run python scripts/run_api.py --reload
```

- `POST /scenes/import` takes a multipart `file` upload or a JSON body like `{ "path": "/abs/path.glb" }`
- `GET /scenes/{scene_id}/summary`
- `GET /scenes/{scene_id}/scene_graph`
- `GET /health`
