function normalizeBaseUrl(url) {
  return url.replace(/\/+$/, "");
}

function buildHeaders({ apiKey, token }) {
  const headers = {
    apiKey
  };
  if (token) headers.bearerAuth = token;
  return headers;
}

async function fetchJson(url, { method = "GET", headers, body } = {}) {
  const res = await fetch(url, {
    method,
    headers,
    body: body == null ? undefined : JSON.stringify(body)
  });

  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }

  if (!res.ok) {
    const err = new Error(`HTTP ${res.status} calling ${url}`);
    err.status = res.status;
    err.payload = json;
    throw err;
  }

  return json;
}

function createCodechatClient({ baseUrl, apiKey }) {
  const api = normalizeBaseUrl(baseUrl);

  return {
    async fetchInstances() {
      return fetchJson(`${api}/instance/fetchInstances`, {
        headers: buildHeaders({ apiKey })
      });
    },

    async fetchInstanceByName({ name, token }) {
      return fetchJson(`${api}/instance/fetchInstance/${encodeURIComponent(name)}`, {
        headers: buildHeaders({ apiKey, token })
      });
    },

    async logoutInstance({ name, token }) {
      return fetchJson(`${api}/instance/logout/${encodeURIComponent(name)}`, {
        method: "DELETE",
        headers: buildHeaders({ apiKey, token })
      });
    },

    async deleteInstance({ name, token, force = true }) {
      const qs = force ? "?force=true" : "";
      return fetchJson(`${api}/instance/delete/${encodeURIComponent(name)}${qs}`, {
        method: "DELETE",
        headers: buildHeaders({ apiKey, token })
      });
    }
  };
}

module.exports = { createCodechatClient };

