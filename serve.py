"""Static server that never leaves a browser on old code: python3 serve.py [port]
The page loads its scripts from /v/<version>/, where the version follows the files, so any change gives all of them new addresses."""
import functools, hashlib, http.server, os, re, sys

ROOT = os.path.dirname(os.path.abspath(__file__))

def version():
    h = hashlib.sha256()
    for name in sorted(os.listdir(ROOT)):
        if name.endswith((".js", ".wasm")):
            with open(os.path.join(ROOT, name), "rb") as f:
                h.update(name.encode() + f.read())
    return h.hexdigest()[:10]

class Handler(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        return super().translate_path(re.sub(r"^/v/[0-9a-f]+/", "/", path))

    def do_GET(self):
        if self.path.split("?")[0] not in ("/", "/index.html"):
            return super().do_GET()
        with open(os.path.join(ROOT, "index.html"), encoding="utf-8") as f:
            page = f.read().replace('src="main.js"', f'src="/v/{version()}/main.js"').encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(page)))
        self.end_headers()
        self.wfile.write(page)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
http.server.ThreadingHTTPServer(("0.0.0.0", port), functools.partial(Handler, directory=ROOT)).serve_forever()
