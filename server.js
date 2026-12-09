'use strict';
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const routes = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/assets/style.css', ['assets/style.css', 'text/css; charset=utf-8']],
  ['/assets/app.js', ['assets/app.js', 'text/javascript; charset=utf-8']],
  ['/data/questions.js', ['data/questions.js', 'text/javascript; charset=utf-8']]
]);
const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, {Allow:'GET, HEAD'}); return res.end();
  }
  let pathname;
  try { pathname = new URL(req.url, 'http://localhost').pathname; }
  catch { res.writeHead(400); return res.end('Bad request'); }
  if (pathname === '/health') { res.writeHead(200, {'Content-Type':'text/plain'}); return res.end(req.method === 'HEAD' ? undefined : 'OK'); }
  const route = routes.get(pathname);
  if (!route) { res.writeHead(404, {'Content-Type':'text/plain'}); return res.end('Not found'); }
  try {
    const bytes = await fs.readFile(path.join(__dirname,route[0]));
    res.writeHead(200, {'Content-Type':route[1],'Content-Length':bytes.length,'Cache-Control':'no-cache'});
    res.end(req.method === 'HEAD' ? undefined : bytes);
  } catch { res.writeHead(500); res.end('Server error'); }
});
const port = Number(process.env.PORT || 3000);
server.listen(port,'0.0.0.0',()=>console.log('Forge Board listening on port '+port));
