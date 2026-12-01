import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { sessionMiddleware } from './auth.js';
import { routes } from './routes.js';

export function createApp() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));
  app.use(sessionMiddleware());

  app.use('/api', routes);

  // in production mode the built vite client is served from the same port
  const dist = path.resolve('dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist));
    app.get('/', (req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  app.use((req, res) => {
    if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'unknown endpoint' });
    res.status(404).send('not found');
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error(err.message);
    res.status(500).json({ error: 'internal error' });
  });

  return app;
}
