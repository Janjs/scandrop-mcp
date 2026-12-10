# Scandrop web app

The site at [scandrop.janjs.dev](https://scandrop.janjs.dev/), built with Next.js.

- `/` is the landing page.
- `/demo` shows a sample room with a chat panel. You can also upload your own `.glb` or `.gltf` scan.
- `/upload` is where people using the remote MCP server upload a scan.
- `/mcp` and `/scenes` go to the remote MCP server. [The main README](../README.md#web-app) has the command to run it locally.

## Run it

Run `uv sync --python 3.12` in the repo root first. The app starts the Scandrop MCP server from that environment to answer questions.

```bash
cd web
pnpm install
pnpm dev
```

Then open `http://localhost:3000`.

The chat uses Gemini, so set `GOOGLE_GENERATIVE_AI_API_KEY` in `web/.env.local`. If the repo or Python environment is somewhere else, set `SCANDROP_REPO_ROOT` or `SCANDROP_PYTHON`.

## The sample room

`scripts/build_sample_room.py` builds the room, runs Scandrop's tools on it, and saves everything to `web/public/sample`. The landing page's answers come from there, so run it again after changing how the tools work:

```bash
uv run python scripts/build_sample_room.py
```
