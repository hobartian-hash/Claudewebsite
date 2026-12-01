// Serves crm/index.html wrapped in the same document skeleton claude.ai adds when it publishes the page.
const http = require('http'), fs = require('fs'), path = require('path');
const SKELETON = '<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><style>:root{color-scheme:light;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)}body{margin:0;font:14px system-ui,sans-serif}img{max-width:100%}[hidden]{display:none!important}</style></head><body>';
module.exports = () => new Promise(res => {
  const s = http.createServer((req, r) => {
    if (req.url.split('?')[0] !== '/') { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    r.end(SKELETON + fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8') + '</body></html>');
  }).listen(0, () => res({ s, base: `http://127.0.0.1:${s.address().port}/` }));
});
