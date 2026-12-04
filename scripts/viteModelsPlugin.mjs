import fs from 'node:fs';
import path from 'node:path';

function scanModels(dir, baseDir) {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results = [];

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...scanModels(fullPath, baseDir));
    } else if (entry.isFile() && /\.(glb|gltf)$/i.test(entry.name)) {
      const rel = path.relative(baseDir, fullPath).split(path.sep).join('/');
      const stat = fs.statSync(fullPath);
      results.push({
        name: entry.name.replace(/\.(glb|gltf)$/i, ''),
        file: entry.name,
        url: `/models/${rel}`,
        relPath: rel,
        size: stat.size,
        mtime: stat.mtimeMs,
      });
    }
  }

  return results.sort((a, b) => a.relPath.localeCompare(b.relPath));
}

function isLocalRequest(req) {
  const remote = req.socket?.remoteAddress || '';
  const isLoopbackIp =
    remote === '127.0.0.1' ||
    remote === '::1' ||
    remote === '::ffff:127.0.0.1';
  const hostHeader = String(req.headers?.host || '').toLowerCase();
  const hostname = hostHeader.replace(/:\d+$/, '');
  const isLocalHost =
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '[::1]';
  return isLoopbackIp && isLocalHost;
}

export function modelsGalleryPlugin() {
  return {
    name: 'models-gallery-manifest',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathname = (req.url || '').split('?')[0];
        const isPreviewRoute =
          pathname === '/__models.json' ||
          pathname === '/models-preview.html' ||
          pathname === '/models-preview';

        if (!isPreviewRoute) {
          next();
          return;
        }

        if (process.env.NODE_ENV === 'production' || !isLocalRequest(req)) {
          res.statusCode = 404;
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.end('Not Found');
          return;
        }

        if (pathname === '/__models.json') {
          const modelsDir = path.resolve(server.config.root, 'public/models');
          const models = scanModels(modelsDir, modelsDir);
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify({ models }));
          return;
        }

        next();
      });
    },
  };
}
