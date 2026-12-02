"""Loopback HTTP frontend for a monitor that requires a TCP endpoint."""
import http.client
import http.server
import socket


class Binding(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != "/probe":
            self.send_error(404)
            return
        upstream = http.client.HTTPConnection("localhost", timeout=5)
        try:
            upstream.sock = socket.socket(socket.AF_UNIX)
            upstream.sock.settimeout(5)
            upstream.sock.connect("/binding/probe.sock")
            upstream.request("GET", "/probe")
            code = upstream.getresponse().status
        except (OSError, http.client.HTTPException):
            code = 503
        finally:
            upstream.close()
        self.send_response_only(code)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def log_message(self, *args):
        pass


http.server.HTTPServer(("127.0.0.1", 9081), Binding).serve_forever()
