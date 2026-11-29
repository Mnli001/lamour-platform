const http = require('http');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const mimeTypes = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
};

const publicDir = 'C:/Users/lenovo/Desktop/lamour-platform/public';

const server = http.createServer((req, res) => {
  let reqPath = decodeURIComponent(req.url.split('?')[0]);
  let filePath = path.join(publicDir, reqPath);
  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const ext = path.extname(filePath);
    res.writeHead(200, {
      'Content-Type': mimeTypes[ext] || 'application/octet-stream',
      'Access-Control-Allow-Origin': '*'
    });
    res.end(fs.readFileSync(filePath));
  } else {
    res.writeHead(404);
    res.end('Not found: ' + reqPath);
  }
});

server.listen(4321, () => {
  const chrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const tiers = ['1d', '2d', '3d'];
  for (const tier of tiers) {
    const out = path.join(publicDir, `real-${tier}.png`);
    const cmd = `"${chrome}" --headless=new --window-size=1200,750 --virtual-time-budget=2500 --screenshot="${out}" "http://localhost:4321/templates/${tier}.html?demo=1"`;
    try {
      execSync(cmd, { stdio: 'inherit' });
      console.log(`Successfully captured ${out}`);
    } catch (e) {
      console.error(`Failed ${tier}:`, e);
    }
  }
  server.close();
});
