// Ligação à base de dados da KASAKA. A chave é a pública: quem manda nas permissões é a base
// de dados, que exige um papel na equipa e o segundo código confirmado (aal2).
const URL_ = "https://kithamgulmidheearxqx.supabase.co";
const KEY = "sb_publishable_vOINBxdWenGY4MMSxkPYjw_qjdZzil6";

// A sessão vive só na memória: fechar ou recarregar a página obriga a entrar de novo.
let session = null;
let refreshing = null;
let onExpired = () => {};

export const setOnExpired = (fn) => { onExpired = fn; };

async function call(path, { method = "GET", body, auth = true, retry = true, own = false } = {}) {
  let res;
  try {
    res = await fetch(URL_ + path, {
      method,
      cache: "no-store",
      headers: {
        apikey: KEY,
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(auth && session ? { Authorization: `Bearer ${session.access_token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("Sem ligação ao servidor. Verifique a internet.");
  }
  if (res.status === 401 && auth && session && retry) {
    if (await refresh()) return call(path, { method, body, auth, retry: false, own });
    session = null;
    onExpired();
    throw new Error("A sessão terminou. Entre de novo.");
  }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* resposta sem JSON */ }
  // As nossas funções do servidor já respondem com a mensagem em português.
  if (!res.ok) throw new Error(own && typeof data?.error === "string" ? data.error : message(res.status, data));
  return data;
}

function message(status, d) {
  // P0001 e 42501 são as mensagens escritas nas nossas funções, já em português.
  if (d && (d.code === "P0001" || d.code === "42501") && d.message) {
    return d.code === "42501" ? "Não tem permissão para isto." : d.message;
  }
  const code = d?.error_code || d?.code;
  if (code === "invalid_credentials") return "Email ou palavra-passe errados.";
  if (code === "mfa_verification_failed") return "Código errado ou já expirado.";
  if (code === "otp_expired" || code === "otp_disabled") return "O link expirou ou já foi usado. Peça um novo à Direção.";
  if (status === 429) return "Demasiadas tentativas. Espere um pouco.";
  if (code === "PGRST202") return "O gestor ainda não está instalado na base de dados.";
  return "Não foi possível concluir. Tente de novo.";
}

function refresh() {
  refreshing ??= (async () => {
    try {
      const r = await fetch(`${URL_}/auth/v1/token?grant_type=refresh_token`, {
        method: "POST",
        headers: { apikey: KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: session?.refresh_token }),
      });
      if (!r.ok) return false;
      session = await r.json();
      return true;
    } catch {
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

// Gestão da equipa (convites, links, segundo código): só a Direção, verificado no servidor.
export const team = (body) => call("/functions/v1/gestao-equipa", { method: "POST", body, own: true });

// Sessão vinda de um link de convite ou de nova palavra-passe.
export function useLinkSession(access_token, refresh_token) { session = { access_token, refresh_token }; }
// Link de convite do nosso domínio: troca o código do link por uma sessão.
export async function verifyLink(token_hash, type) {
  session = await call("/auth/v1/verify", { method: "POST", body: { type, token_hash }, auth: false });
}
export const setPassword = (password) => call("/auth/v1/user", { method: "PUT", body: { password } });

export const rpc = (fn, args = {}) => call(`/rest/v1/rpc/${fn}`, { method: "POST", body: args });

export async function signIn(email, password) {
  session = await call("/auth/v1/token?grant_type=password", { method: "POST", body: { email, password }, auth: false });
}

export async function signOut() {
  const s = session;
  if (s) { try { await call("/auth/v1/logout?scope=local", { method: "POST", retry: false }); } catch { /* termina na mesma */ } }
  session = null;
}

// Fatores do segundo código. Os que ficaram a meio são apagados antes de criar outro.
export async function verifiedFactor() {
  const u = await call("/auth/v1/user");
  return (u.factors ?? []).find((f) => f.factor_type === "totp" && f.status === "verified") ?? null;
}

export async function enrollFactor() {
  const u = await call("/auth/v1/user");
  for (const f of u.factors ?? []) {
    if (f.status !== "verified") await call(`/auth/v1/factors/${f.id}`, { method: "DELETE" });
  }
  return call("/auth/v1/factors", {
    method: "POST",
    body: { factor_type: "totp", friendly_name: `KASAKA Gestão ${Date.now()}`, issuer: "KASAKA Gestão" },
  });
}

export async function verifyFactor(id, code) {
  const c = await call(`/auth/v1/factors/${id}/challenge`, { method: "POST", body: {} });
  session = await call(`/auth/v1/factors/${id}/verify`, { method: "POST", body: { challenge_id: c.id, code } });
}

// Ligação temporária (1 minuto) a um documento. A base de dados só a dá depois da abertura registada.
export async function signedDoc(path) {
  const safe = path.split("/").map(encodeURIComponent).join("/");
  const r = await call(`/storage/v1/object/sign/id-documents/${safe}`, { method: "POST", body: { expiresIn: 60 } });
  return `${URL_}/storage/v1${r.signedURL}`;
}
