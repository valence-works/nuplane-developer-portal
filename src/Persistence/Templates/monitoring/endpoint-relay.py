"""One fixed HTTP GET through a Unix socket. Request input never selects an upstream."""
import http.client
import http.server
import os
import re
import socketserver
import sys

port, path = int(sys.argv[1]), sys.argv[2]
if not 1 <= port <= 65535 or not re.fullmatch(r"/(?:[A-Za-z0-9._~-]+/)*[A-Za-z0-9._~-]*", path) or any(
    segment in (".", "..") for segment in path.split("/")
):
    raise ValueError("Invalid reviewed endpoint")


class Probe(http.server.BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(4)

    def do_GET(self):
        if self.path != "/probe":
            self.send_error(404)
            return
        upstream = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
        try:
            upstream.request("GET", path, headers={"Connection": "close"})
            status = upstream.getresponse().status
        except (OSError, http.client.HTTPException):
            status = 503
        finally:
            upstream.close()
        # Never forward response content, credentials, cookies or redirects.
        self.send_response_only(status if 200 <= status < 300 or 400 <= status < 600 else 502)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def log_message(self, *args):
        pass


address = "/binding/probe.sock"
if os.path.exists(address):
    os.unlink(address)
with socketserver.UnixStreamServer(address, Probe) as server:
    os.chmod(address, 0o666)
    server.serve_forever()
