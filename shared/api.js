// thin json client over the registry endpoints. baseUrl is '' in the browser
// (same origin) and 'http://localhost:3000' style in node.
export function apiClient(baseUrl = '') {
  const get = async (p) => {
    const r = await fetch(baseUrl + p);
    if (!r.ok) throw new Error(`${p} failed: ${r.status}`);
    return r.json();
  };
  const post = async (p, body) => {
    const r = await fetch(baseUrl + p, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body || {}),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || `${p} failed: ${r.status}`);
    return data;
  };
  return {
    sth: () => get('/api/sth'),
    log: () => get('/api/log'),
    inclusionProof: (index) => get(`/api/proof/inclusion/${index}`),
    consistencyProof: (from, to) => get(`/api/proof/consistency?from=${from}&to=${to}`),
    maintainerPubkey: (name) => get(`/api/maintainer/${encodeURIComponent(name)}/pubkey`),
    serverPubkey: () => get('/api/server/pubkey'),
    me: () => get('/api/me'),
    signup: (username, password) => post('/api/signup', { username, password }),
    setKey: (publicKey) => post('/api/keys', { publicKey }),
    register: (entry) => post('/api/register', entry),
    revoke: (req) => post('/api/revoke', req),
  };
}
