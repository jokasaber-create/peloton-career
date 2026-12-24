import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = Number(process.env.PORT) || 8080;
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
const distDir = path.join(__dirname, 'dist');

app.use(express.json({ limit: '4mb' }));

const stravaClientId = process.env.STRAVA_CLIENT_ID || '';
const stravaClientSecret = process.env.STRAVA_CLIENT_SECRET || '';
const stravaConfigured = Boolean(stravaClientId && stravaClientSecret);

app.get('/api/strava/config', (_req, res) => {
  res.json({ configured: stravaConfigured, clientId: stravaConfigured ? stravaClientId : null });
});

app.post('/api/strava/exchange', async (req, res) => {
  if (!stravaConfigured) return res.status(503).json({ error: 'Strava sync is not configured on this server.' });
  const code = req.body?.code;
  if (!code) return res.status(400).json({ error: 'Missing authorization code.' });
  try {
    const upstream = await fetch('https://www.strava.com/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: stravaClientId,
        client_secret: stravaClientSecret,
        code,
        grant_type: 'authorization_code',
      }),
    });
    const data = await upstream.json();
    res.status(upstream.status).json(data);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Strava token exchange failed.' });
  }
});

app.post('/api/strava/refresh', async (req, res) => {
  if (!stravaConfigured) return res.status(503).json({ error: 'Strava sync is not configured on this server.' });
  const refreshToken = req.body?.refreshToken;
  if (!refreshToken) return res.status(400).json({ error: 'Missing refresh token.' });
  try {
    const upstream = await fetch('https://www.strava.com/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: stravaClientId,
        client_secret: stravaClientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
    });
    const data = await upstream.json();
    res.status(upstream.status).json(data);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Strava token refresh failed.' });
  }
});

app.post('/api/strava/upload', async (req, res) => {
  const { accessToken, filename, fitBase64, name, description, externalId, sportType, trainer } = req.body || {};
  if (!accessToken || !fitBase64) {
    return res.status(400).json({ error: 'Missing accessToken or fitBase64.' });
  }
  try {
    const bytes = Buffer.from(fitBase64, 'base64');
    const form = new FormData();
    form.append('file', new Blob([bytes], { type: 'application/octet-stream' }), filename || 'peloton-career.fit');
    form.append('data_type', 'fit');
    form.append('sport_type', sportType || 'VirtualRide');
    form.append('trainer', trainer === 0 ? '0' : '1');
    if (name) form.append('name', String(name).slice(0, 200));
    if (description) form.append('description', String(description).slice(0, 2000));
    if (externalId) form.append('external_id', String(externalId).slice(0, 200));

    const upstream = await fetch('https://www.strava.com/api/v3/uploads', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: form,
    });
    const data = await upstream.json();
    res.status(upstream.status).json(data);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Strava upload failed.' });
  }
});

app.get('/api/strava/upload/:id', async (req, res) => {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return res.status(401).json({ error: 'Missing bearer token.' });
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid upload ID.' });
  try {
    const upstream = await fetch(`https://www.strava.com/api/v3/uploads/${req.params.id}`, {
      headers: { Authorization: auth },
    });
    const data = await upstream.json();
    res.status(upstream.status).json(data);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Strava status check failed.' });
  }
});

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
