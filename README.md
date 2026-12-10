# scandrop

Scandrop is an MCP server that lets any LLM answer questions about a 3D scan of a room, like "Where can I fit a bedside table?", "Can a wheelchair get to the kitchen?", or "How much flooring do I need?"

Give it a `.glb` or `.gltf` scan, for example one captured with [Polycam](https://poly.cam/). Scandrop finds the floor and the furniture, then gives the model tools to check what fits, measure distances, and find routes. Scandrop does the geometry in code, so the model never has to guess at measurements.

**Live demo:** [scandrop.janjs.dev](https://scandrop.janjs.dev/)

![Asking about a room and seeing each answer drawn in 3D](docs/screenshots/viewer.gif)

## How it works

Your agent sends Scandrop a 3D scan and gets back a graph of the room. The graph holds the floor outline and each piece of furniture, with positions and sizes in meters. When you ask a question, Scandrop's tools measure on that graph and your agent answers from the result.

```mermaid
flowchart LR
    agent["Your computer<br/>where your agent runs"]
    server["Scandrop MCP server<br/>measures the floor and furniture"]
    agent -- "You send a 3D scan" --> server
    server -- "You get back a graph of the room" --> agent
```

You can run the server locally or use the remote one.

| | Local | Remote |
|---|---|---|
| Install | One command, needs [uv](https://docs.astral.sh/uv/) | One command, or paste a URL |
| Your scan | Stays on your disk | Uploaded, measured, then deleted |
| File types | `.glb`, `.gltf` | `.glb` up to 100 MB |
| 3D page | Shows your scan | Shows furniture as plain boxes |
| Graph is kept | Until you delete it | Up to 7 days |

## Get started

### Local

Install [uv](https://docs.astral.sh/uv/) first.

In Claude Code:

```bash
uv tool install --python 3.12 git+https://github.com/Janjs/scandrop-mcp && claude mcp add scandrop -- scandrop-mcp
```

In Codex:

```bash
uv tool install --python 3.12 git+https://github.com/Janjs/scandrop-mcp && codex mcp add scandrop -- scandrop-mcp
```

For Claude Desktop, Cursor, and other clients with a config file, add this and restart the client. The first start takes a minute to download everything.

```json
{
  "mcpServers": {
    "scandrop": {
      "command": "uvx",
      "args": ["--python", "3.12", "--from", "git+https://github.com/Janjs/scandrop-mcp", "scandrop-mcp"]
    }
  }
}
```

Then give your agent the path to a scan. If you don't have one, download [`test.glb`](test.glb).

```text
Onboard /path/to/test.glb. Where can I fit a bookshelf?
```

### Remote

In Claude Code:

```bash
claude mcp add --transport http scandrop https://scandrop.janjs.dev/mcp
```

In Codex:

```bash
codex mcp add scandrop --url https://scandrop.janjs.dev/mcp
```

On claude.ai or in Claude Desktop, open Settings, then Connectors, and add a custom connector with the address `https://scandrop.janjs.dev/mcp`. Other clients that support remote MCP servers use the same address.

Then ask your agent to load your scan.

```text
Load /path/to/my-room.glb into Scandrop. Where can I fit a bookshelf?
```

If your agent can't upload the file, it sends you to [the upload page](https://scandrop.janjs.dev/upload), which gives you a message to paste into the chat.

The remote server has no accounts. Anyone with a room's ID or link can see its graph, but nobody can list rooms or download your scan. Updating the server can delete graphs before the 7 days are up.

## See it in 3D

Your agent gives you a link to a page that shows the room and draws each answer in it. Blue means an item fits or a route works. Red means it doesn't, or marks a spot that can't be reached. Measurements show as dimension lines.

The page updates as you ask more questions. Click an earlier question to see its answer again.

Locally, the page is at `http://127.0.0.1:7373/scenes/<scene_id>`, or on another port if 7373 is taken. It works while your MCP client is running, and only on your computer. It loads its 3D library and font from the internet. To turn it off, set `SCANDROP_VIEWER=off`.

On the remote server, it's at `https://scandrop.janjs.dev/scenes/<scene_id>`.

## From scan to graph

1. Scandrop loads the scan and samples points from its surfaces.
2. It finds the floor and traces its outline.
3. It groups the points above the floor into objects. Each one gets a bounding box and a guessed label: `bed`, `kitchen`, `table`, `storage`, or `unknown`.
4. It saves the graph to `~/.scandrop/scenes/{scene_id}/v{version}/scene_graph.json`. If you run Scandrop from a clone, the folder is `data/scenes` instead. Set `SCANDROP_DATA_DIR` to use another one.

Some limits to know about:

- Labels come from size and position rules, so they can be wrong.
- Placement checks ignore height. They won't tell you that a tall shelf hits a low ceiling.
- Routes treat the space under furniture as blocked.
- Scandrop doesn't detect doors, so a route can't start from one unless you give your agent a point.

[How the server works](docs/how-scandrop-mcp-works.md) covers each step in detail.

## Web app

The `web` folder has the site at [scandrop.janjs.dev](https://scandrop.janjs.dev/): a landing page, a demo at `/demo` with a sample room and a chat panel, and the upload page for the remote server at `/upload`.

You can upload your own scan in the demo. The server deletes it after measuring the room, and keeps the graph.

After running `uv sync --python 3.12` in the repo root:

```bash
cd web
pnpm install
pnpm dev
```

Then open `http://localhost:3000`. To run the remote MCP server with it, at `http://localhost:3000/mcp`, use this in another terminal:

```bash
SCANDROP_PUBLIC_URL=http://localhost:3000 SCANDROP_DATA_DIR=data/hosted/scenes uv run python -m scandrop.remote
```

The chat uses Gemini, so set `GOOGLE_GENERATIVE_AI_API_KEY` in `web/.env.local`. See [web/README.md](web/README.md) for a walkthrough.

## MCP tools

All distances are in meters and Y is up. `size_m` is `[width, depth, height]`, positions are `[x, y, z]`, and `yaw_rad` is the rotation around Y in radians.

### `onboard_scene`

Imports a scan from your disk and returns its ID, status, summary, and a link to the 3D page. Start here. Local only.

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
  },
  "viewer_url": "http://127.0.0.1:7373/scenes/ab12cd34ef56"
}
```

### `upload_scan`

Says how to upload a scan: a `curl` command, or a page to do it on. Both give you a scene ID. Remote only.

Input:

```json
{}
```

Output:

```json
{
  "command": "curl -T /path/to/scan.glb https://scandrop.janjs.dev/scenes",
  "upload_page": "https://scandrop.janjs.dev/upload",
  "privacy": "The scan is uploaded, measured and deleted. The room's outline and furniture sizes are kept for up to 7 days, and anyone with the scene ID can see them."
}
```

### `create_scene_from_gltf`

Imports a scan and returns only its ID and version. Local only.

Input:

```json
{ "path": "/absolute/path/to/scan.glb" }
```

Output:

```json
{ "scene_id": "ab12cd34ef56", "version": 1 }
```

### `list_scenes`

Lists every imported scan, newest first. Local only.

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

Set `near` to an object's ID or label, such as `bed`, to look next to it. `item` and `question` label the result on the 3D page.

Input:

```json
{
  "scene_id": "ab12cd34ef56",
  "size_m": [2.0, 0.9, 0.8],
  "clearance_m": 0.05,
  "max_results": 3,
  "near": "table",
  "item": "sofa",
  "question": "Where can I put a sofa near the table?"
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
      "notes": ["wall_distance_m=0.184", "center_distance_m=1.430", "near_distance_m=0.150"]
    }
  ],
  "viewer_url": "http://127.0.0.1:7373/scenes/ab12cd34ef56"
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

### `measure`

Measures the gap between two things. Leave out `start` and `end` to get the room's floor area and size instead.

`start` and `end` are each an object's ID or label, `wall`, or a floor point like `[1.2, -0.8]`. For furniture against a wall, `wall` means the next nearest wall.

Input:

```json
{ "scene_id": "ab12cd34ef56", "start": "bed", "end": "table" }
```

Output:

```json
{
  "distance_m": 0.45,
  "points_xz": [[0.6, -0.6], [0.15, -0.6]],
  "viewer_url": "http://127.0.0.1:7373/scenes/ab12cd34ef56"
}
```

### `find_path`

Checks whether something `width_m` wide can get from one place to another. A person needs about 0.6 m, and a wheelchair about 0.8 m. If it can't, `widest_m` is the widest thing that could.

Input:

```json
{ "scene_id": "ab12cd34ef56", "start": "bed", "end": "kitchen", "width_m": 0.8 }
```

Output:

```json
{
  "ok": true,
  "widest_m": 1.95,
  "length_m": 1.5,
  "path_xz": [[0.077, -1.025], [-1.423, -1.025]],
  "tightest_m": 0.91,
  "tightest_xz": [-1.223, -1.025],
  "tightest_between": ["storage", "table"],
  "viewer_url": "http://127.0.0.1:7373/scenes/ab12cd34ef56"
}
```

### `find_reachable_floor`

Works out how much of the floor something `width_m` wide can reach, such as a robot vacuum (about 0.35 m). `missed` lists the spots it can't.

Input:

```json
{ "scene_id": "ab12cd34ef56", "width_m": 0.35 }
```

Output:

```json
{
  "reachable_m2": 14.14,
  "reachable_percent": 97.1,
  "missed": [
    { "area_m2": 0.13, "near": "kitchen", "outline_xz": [[-2.6, 1.35], [-2.0, 1.35], [-2.0, 1.15], [-2.6, 1.15]] }
  ],
  "viewer_url": "http://127.0.0.1:7373/scenes/ab12cd34ef56"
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
