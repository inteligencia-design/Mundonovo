import { bindPortalV7Login } from "./portal-v7-login.js";
import { createPortalSession } from "./portal-v7-session.js";
import { rememberVerifiedSupabaseSession } from "./portal-v7-resource.js";

const root = "https://hdsjwbgnlfqgnlidthrc.supabase.co/functions/v1/";
const apiKey = "sb_publishable_hcPWt9wL3SosKjgi2U1OTQ_lqinnbVb";
const form = document.querySelector("#sign-in");
const signedIn = document.querySelector("#signed-in");
const status = document.querySelector("#session-status");

function request(name, action, body = {}, token) {
  const headers = { "Content-Type": "application/json" };
  if (name === "contract-auth") headers.apikey = apiKey;
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(root + name, {
    method: "POST",
    headers,
    body: JSON.stringify({ action, ...body }),
    cache: "no-store",
    redirect: "error",
  });
}

async function contracts(action, payload, nativeSession) {
  const result = await request("contract-auth", action, {
    ...payload,
    ...(nativeSession && { refresh_token: nativeSession.refresh_token }),
  }, nativeSession?.access_token);
  if (!result.ok) throw new Error("Falha na autenticação");
  return result.json();
}

function showSession(active) {
  form.hidden = active;
  signedIn.hidden = !active;
  status.textContent = "";
}

const session = createPortalSession(
  (token) => request("portal-v7", "validate", {}, token),
  (token) => request("portal-v7", "logout", {}, token),
);

bindPortalV7Login(form, {
  async start(login, password) {
    const { session: nativeSession } = await contracts("login", { login, password });
    const factors = await contracts("factors", {}, nativeSession);
    const factor = factors.totp?.find((item) => item.status === "verified");
    if (!factor) throw new Error("Authenticator ainda não configurado");
    return { nativeSession, factorId: factor.id };
  },
  async complete({ nativeSession, factorId }, code) {
    const { session: verified } = await contracts("verify", { factor_id: factorId, code }, nativeSession);
    return rememberVerifiedSupabaseSession("contracts", verified.access_token);
  },
  finish() {
    showSession(true);
  },
});

document.querySelector("#sign-out").addEventListener("click", async () => {
  try {
    await session.logout();
    location.reload();
  } catch {
    status.textContent = "Não foi possível sair. Tente novamente.";
  }
});

try {
  showSession((await session.restore()).status === "signed-in");
} catch {
  status.textContent = "Não foi possível verificar a sessão. Atualize para tentar novamente.";
}
