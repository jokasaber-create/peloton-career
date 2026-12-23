import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = Number(process.env.PORT) || 8080;
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
const distDir = path.join(__dirname, 'dist');

app.use(
  '/assets',
  express.static(path.join(distDir, 'assets'), {
    maxAge: '7d',
    immutable: false,
  })
);

app.use(
  express.static(distDir, {
    index: false,
  })
);

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', app: 'peloton-career' });
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(distDir, 'index.html'));
});

app.listen(port, host, () => {
  console.log(`Peloton Career server running at http://localhost:${port}`);
});
