from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import re,sys,os
path=sys.argv[1]
size=os.path.getsize(path)
class Image(BaseHTTPRequestHandler):
    def do_HEAD(self):
        self.serve(False)
    def do_GET(self):
        self.serve(True)
    def serve(self,body):
        if self.path!='/v1.ome.tif':
            return self.send_error(404)
        match=re.fullmatch(r'bytes=(\d+)-(\d*)',self.headers.get('Range',''))
        lo,hi=0,size-1
        if match:
            lo=int(match[1])
            hi=min(hi,int(match[2] or hi))
        if lo>hi or (body and not match):
            return self.send_error(416)
        self.send_response(206 if match else 200)
        self.send_header('Content-Type','image/tiff')
        self.send_header('Accept-Ranges','bytes')
        self.send_header('Content-Length',str(hi-lo+1))
        if match:self.send_header('Content-Range',f'bytes {lo}-{hi}/{size}')
        self.end_headers()
        if body:
            with open(path,'rb') as f:
                f.seek(lo)
                while lo<=hi:
                    buf=f.read(min(hi-lo+1,65536))
                    if not buf:break
                    self.wfile.write(buf)
                    lo+=len(buf)
ThreadingHTTPServer(('127.0.0.1',39867),Image).serve_forever()
