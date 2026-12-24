const DEFAULT_ALLOWED_ORIGINS = [
  'https://jokasaber-create.github.io',
  'http://localhost:5173',
  'http://localhost:8080',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:8080',
];

function getAllowedOrigins(env) {
  if (!env.ALLOWED_ORIGINS) return DEFAULT_ALLOWED_ORIGINS;
  return env.ALLOWED_ORIGINS.split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = getAllowedOrigins(env);
  const headers = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    Vary: 'Origin',
  };
  if (origin && (allowed.includes('*') || allowed.includes(origin))) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function jsonResponse(body, status, headers) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function decodeBase64(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export default {
  async fetch(request, env) {
    const headers = corsHeaders(request, env);
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    const url = new URL(request.url);
    const clientId = env.STRAVA_CLIENT_ID || '';
    const clientSecret = env.STRAVA_CLIENT_SECRET || '';
    const configured = Boolean(clientId && clientSecret);

    if (request.method === 'GET' && url.pathname === '/api/strava/config') {
      return jsonResponse({ configured, clientId: configured ? clientId : null }, 200, headers);
    }

    if (request.method === 'POST' && url.pathname === '/api/strava/exchange') {
      if (!configured) return jsonResponse({ error: 'Strava proxy is not configured.' }, 503, headers);
      const { code } = await request.json();
      if (!code) return jsonResponse({ error: 'Missing authorization code.' }, 400, headers);
      const res = await fetch('https://www.strava.com/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          grant_type: 'authorization_code',
        }),
      });
      const data = await res.json();
      return jsonResponse(data, res.status, headers);
    }

    if (request.method === 'POST' && url.pathname === '/api/strava/refresh') {
      if (!configured) return jsonResponse({ error: 'Strava proxy is not configured.' }, 503, headers);
      const { refreshToken } = await request.json();
      if (!refreshToken) return jsonResponse({ error: 'Missing refresh token.' }, 400, headers);
      const res = await fetch('https://www.strava.com/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          refresh_token: refreshToken,
          grant_type: 'refresh_token',
        }),
      });
      const data = await res.json();
      return jsonResponse(data, res.status, headers);
    }

    if (request.method === 'POST' && url.pathname === '/api/strava/upload') {
      const body = await request.json();
      const { accessToken, filename, fitBase64, name, description, externalId, sportType, trainer } = body || {};
      if (!accessToken || !fitBase64) {
        return jsonResponse({ error: 'Missing accessToken or fitBase64.' }, 400, headers);
      }
      const bytes = decodeBase64(fitBase64);
      const form = new FormData();
      form.append('file', new Blob([bytes], { type: 'application/octet-stream' }), filename || 'peloton-career.fit');
      form.append('data_type', 'fit');
      form.append('sport_type', sportType || 'VirtualRide');
      form.append('trainer', trainer === 0 ? '0' : '1');
      if (name) form.append('name', String(name).slice(0, 200));
      if (description) form.append('description', String(description).slice(0, 2000));
      if (externalId) form.append('external_id', String(externalId).slice(0, 200));

      const res = await fetch('https://www.strava.com/api/v3/uploads', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
        body: form,
      });
      const data = await res.json();
      return jsonResponse(data, res.status, headers);
    }

    const pollMatch = url.pathname.match(/^\/api\/strava\/upload\/(\d+)$/);
    if (request.method === 'GET' && pollMatch) {
      const auth = request.headers.get('Authorization') || '';
      if (!auth.startsWith('Bearer ')) {
        return jsonResponse({ error: 'Missing bearer token.' }, 401, headers);
      }
      const res = await fetch(`https://www.strava.com/api/v3/uploads/${pollMatch[1]}`, {
        headers: { Authorization: auth },
      });
      const data = await res.json();
      return jsonResponse(data, res.status, headers);
    }

    return jsonResponse({ error: 'Not found' }, 404, headers);
  },
};
