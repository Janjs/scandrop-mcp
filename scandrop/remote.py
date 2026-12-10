"""The hosted MCP server, for people who don't want to run Scandrop themselves.

Serves the tools over HTTP, takes scan uploads, and serves the 3D page. Anyone can use it, so a scene's
random ID is what keeps it private: nothing here may list scenes. SCANDROP_PUBLIC_URL must be set.
"""

from __future__ import annotations

import shutil
import tempfile
import time
from pathlib import Path

import anyio
import anyio.to_process
import anyio.to_thread
import uvicorn
from mcp.server.transport_security import TransportSecuritySettings
from starlette.requests import Request
from starlette.responses import FileResponse, JSONResponse, PlainTextResponse, Response
from starlette.routing import Route

from scandrop.mcp_tools import PUBLIC_URL, mcp, scene_overview, store, viewer
from scandrop.pipeline.import_gltf import create_scene_from_gltf
from scandrop.viewer import PAGE

PORT = 7374
MAX_UPLOAD_BYTES = 100 * 1024 * 1024
MIN_FREE_BYTES = 2 * 1024**3
IMPORT_TIMEOUT_S = 120
KEEP_S = 7 * 24 * 60 * 60

importing = anyio.Semaphore(1)


def _delete_old() -> None:
    for path in store.base_dir.iterdir():
        try:
            if path.stat().st_mtime < time.time() - KEEP_S:
                shutil.rmtree(path)
        except FileNotFoundError:  # another upload is deleting it too
            pass


def _import(path: str) -> tuple[str, int]:
    return create_scene_from_gltf(path=path, store=store)


async def upload(request: Request) -> Response:
    """Take a .glb as the request body."""
    if int(request.headers.get("content-length", 0)) > MAX_UPLOAD_BYTES:
        return JSONResponse({"error": "The scan must be under 100 MB."}, 413)
    await anyio.to_thread.run_sync(_delete_old)
    if shutil.disk_usage(tempfile.gettempdir()).free < MIN_FREE_BYTES:
        return JSONResponse({"error": "The server is full. Try again later."}, 503)

    try:
        # The scan is deleted as soon as it's been measured. Only the scene graph is kept.
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "scan.glb"
            size = 0
            with path.open("wb") as handle:
                async for chunk in request.stream():
                    size += len(chunk)
                    if size > MAX_UPLOAD_BYTES:
                        return JSONResponse({"error": "The scan must be under 100 MB."}, 413)
                    handle.write(chunk)
            with path.open("rb") as handle:
                if handle.read(4) != b"glTF":
                    return JSONResponse({"error": "The scan must be a .glb file."}, 415)
            # In its own process, so a bad file can't hang or crash the server.
            async with importing:
                with anyio.fail_after(IMPORT_TIMEOUT_S):
                    scene_id, version = await anyio.to_process.run_sync(_import, str(path), cancellable=True)
        return JSONResponse(scene_overview(scene_id, version))
    except TimeoutError:
        return JSONResponse({"error": "The scan took too long to process."}, 422)
    except Exception:
        # The details can include paths on this server.
        return JSONResponse({"error": "Couldn't read a room from this scan."}, 422)


def scene_page(request: Request) -> Response:
    try:
        store.get_status(request.path_params["scene_id"])
    except FileNotFoundError:
        return PlainTextResponse("Scene not found. Rooms are deleted after 7 days.", 404)
    return FileResponse(PAGE, headers={"Cache-Control": "no-store", "Referrer-Policy": "same-origin"})


def scene_state(request: Request) -> Response:
    try:
        body = viewer.state(request.path_params["scene_id"])
    except FileNotFoundError:
        return PlainTextResponse("Scene not found", 404)
    return Response(body, media_type="application/json", headers={"Cache-Control": "no-store"})


def no_stream(_: Request) -> Response:
    # Every call is answered in its own response, so there is no event stream to open.
    return PlainTextResponse("This is an MCP server. Add this address to your MCP client.", 405, {"Allow": "POST"})


def main() -> None:
    if not PUBLIC_URL:
        raise SystemExit("Set SCANDROP_PUBLIC_URL to the address people reach this server at")
    mcp.settings.stateless_http = True
    mcp.settings.json_response = True
    # That protection is for servers on a private network. This one is public and has no logins.
    mcp.settings.transport_security = TransportSecuritySettings(enable_dns_rebinding_protection=False)
    app = mcp.streamable_http_app()
    app.router.routes[:0] = [
        Route("/mcp", no_stream, methods=["GET"]),
        Route("/scenes", upload, methods=["PUT"]),
        Route("/scenes/{scene_id}", scene_page),
        Route("/scenes/{scene_id}/state", scene_state),
    ]
    # Only reachable through the web app, which forwards these paths here.
    uvicorn.run(app, host="127.0.0.1", port=PORT, access_log=False)


if __name__ == "__main__":
    main()
