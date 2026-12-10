"""A localhost page that shows the scan and the spots the tools have checked.

It runs on a background thread inside the MCP server, so it lives as long as the client
keeps the server running. Set SCANDROP_VIEWER=off to disable it.
"""

from __future__ import annotations

import json
import os
import re
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

import trimesh

from scandrop.store import FileSceneStore

PORT = 7373
PAGE = Path(__file__).with_name("viewer.html")
ROUTE = re.compile(r"/scenes/([A-Za-z0-9_-]+)(/state|/model\.glb)?")
MAX_CHECKS = 30


class Viewer:
    def __init__(self, store: FileSceneStore, public_url: str | None = None) -> None:
        self._store = store
        self._public_url = public_url  # set when the hosted server serves the page instead
        self._lock = threading.Lock()
        self._checks: dict[str, list[dict[str, Any]]] = {}
        self._server: ThreadingHTTPServer | None = None

    def url(self, scene_id: str) -> str | None:
        """Start the page if needed and return its address for this scene."""
        if os.environ.get("SCANDROP_VIEWER", "").lower() == "off":
            return None
        if self._public_url:
            return f"{self._public_url}/scenes/{scene_id}"
        with self._lock:
            if self._server is None:
                self._server = self._start()
            port = self._server.server_address[1]
        return f"http://127.0.0.1:{port}/scenes/{scene_id}"

    def add_check(self, scene_id: str, check: dict[str, Any]) -> None:
        with self._lock:
            checks = self._checks.setdefault(scene_id, [])
            check["id"] = checks[-1]["id"] + 1 if checks else 1
            checks.append(check)
            del checks[:-MAX_CHECKS]

    def _start(self) -> ThreadingHTTPServer:
        handler = _make_handler(self)
        try:
            server = ThreadingHTTPServer(("127.0.0.1", PORT), handler)
        except OSError:  # taken, for example by a second client's server
            server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        server.daemon_threads = True
        threading.Thread(target=server.serve_forever, name="scandrop-viewer", daemon=True).start()
        return server

    def state(self, scene_id: str) -> bytes:
        graph = self._store.load_scene_graph(scene_id)
        source = self._store.get_source_path(scene_id)
        with self._lock:
            checks = list(self._checks.get(scene_id, []))
        return json.dumps(
            {
                "name": source.name if source else scene_id,
                "has_model": bool(source and source.exists()),
                "graph": graph.model_dump(mode="json"),
                "checks": checks,
            }
        ).encode()

    def _model(self, scene_id: str) -> bytes:
        source = self._store.get_source_path(scene_id)
        if source is None or not source.exists():
            raise FileNotFoundError(f"No model file for {scene_id}")
        if source.suffix.lower() == ".glb":
            return source.read_bytes()
        # A .gltf can point at other files, so pack it into one.
        return trimesh.load(source, force="scene").export(file_type="glb")


def _make_handler(viewer: Viewer) -> type[BaseHTTPRequestHandler]:
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self) -> None:  # noqa: N802
            port = self.server.server_address[1]
            # Only answer to our own address, so other websites can't read scans via DNS rebinding.
            if self.headers.get("Host") not in (f"127.0.0.1:{port}", f"localhost:{port}"):
                return self._send(403, "text/plain", b"Forbidden")
            match = ROUTE.fullmatch(self.path.split("?")[0])
            if match is None:
                return self._send(404, "text/plain", b"Not found")
            scene_id, resource = match.groups()
            try:
                if resource == "/state":
                    return self._send(200, "application/json", viewer.state(scene_id))
                if resource == "/model.glb":
                    return self._send(200, "model/gltf-binary", viewer._model(scene_id))
                viewer._store.get_status(scene_id)
                return self._send(200, "text/html; charset=utf-8", PAGE.read_bytes())
            except FileNotFoundError:
                return self._send(404, "text/plain", b"Scene not found")

        def _send(self, status: int, content_type: str, body: bytes) -> None:
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def log_message(self, *_: Any) -> None:
            pass

    return Handler
