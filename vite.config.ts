
import { createReadStream, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const minecraftTextureRoot = resolve(
  fileURLToPath(new URL('../minecraft-assets-26.4.1/assets/minecraft/textures/', import.meta.url)),
);
const minecraftSoundRoot = resolve(
  fileURLToPath(new URL('../minecraft-assets-26.4.1/assets/minecraft/', import.meta.url)),
);

/** Serve the neighboring local resource pack during development without copying it into public/ or dist/. */
function localMinecraftTextures(): Plugin {
  return {
    name: 'stonewild-local-minecraft-textures',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/local-minecraft-textures', (request, response, next) => {
        if (request.method !== 'GET' && request.method !== 'HEAD') {
          next();
          return;
        }

        let relativePath: string;
        try {
          relativePath = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname).replace(/^\/+/, '');
        } catch {
          response.statusCode = 400;
          response.end();
          return;
        }

        if (!relativePath.endsWith('.png')) {
          next();
          return;
        }

        const filePath = resolve(minecraftTextureRoot, relativePath);
        if (!filePath.startsWith(`${minecraftTextureRoot}${sep}`)) {
          response.statusCode = 403;
          response.end();
          return;
        }

        let size: number;
        try {
          const file = statSync(filePath);
          if (!file.isFile() || extname(filePath) !== '.png') throw new Error('Not a PNG file');
          size = file.size;
        } catch {
          response.statusCode = 404;
          response.end();
          return;
        }

        response.statusCode = 200;
        response.setHeader('Content-Type', 'image/png');
        response.setHeader('Content-Length', size);
        response.setHeader('Cache-Control', 'public, max-age=3600');
        if (request.method === 'HEAD') {
          response.end();
          return;
        }

        createReadStream(filePath).on('error', () => response.destroy()).pipe(response);
      });
    },
  };
}

/** Serve sound event metadata and sound effects from the neighboring resource pack in development only. */
function localMinecraftSounds(): Plugin {
  return {
    name: 'stonewild-local-minecraft-sounds',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/local-minecraft-sounds', (request, response, next) => {
        if (request.method !== 'GET' && request.method !== 'HEAD') {
          next();
          return;
        }

        let relativePath: string;
        try {
          relativePath = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname).replace(/^\/+/, '');
        } catch {
          response.statusCode = 400;
          response.end();
          return;
        }

        const isSoundIndex = relativePath === 'sounds.json';
        const isSoundEffect = relativePath.startsWith('sounds/') &&
          !relativePath.startsWith('sounds/music/') && !relativePath.startsWith('sounds/records/') &&
          extname(relativePath) === '.ogg';
        if (!isSoundIndex && !isSoundEffect) {
          response.statusCode = 404;
          response.end();
          return;
        }

        const filePath = resolve(minecraftSoundRoot, relativePath);
        if (!filePath.startsWith(`${minecraftSoundRoot}${sep}`)) {
          response.statusCode = 403;
          response.end();
          return;
        }

        let size: number;
        try {
          const file = statSync(filePath);
          if (!file.isFile()) throw new Error('Not a file');
          size = file.size;
        } catch {
          response.statusCode = 404;
          response.end();
          return;
        }

        response.statusCode = 200;
        response.setHeader('Content-Type', isSoundIndex ? 'application/json; charset=utf-8' : 'audio/ogg');
        response.setHeader('Content-Length', size);
        response.setHeader('Cache-Control', 'public, max-age=3600');
        if (request.method === 'HEAD') {
          response.end();
          return;
        }

        createReadStream(filePath).on('error', () => response.destroy()).pipe(response);
      });
    },
  };
}

export default defineConfig({
  root: '.',
  publicDir: 'public',
  plugins: [localMinecraftTextures(), localMinecraftSounds()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: [
      'insured-heaven-appropriations-excellence.trycloudflare.com',
    ],
  },
  define: {
    'import.meta.env.DEV': JSON.stringify(process.env.NODE_ENV === 'development'),
  },
});
