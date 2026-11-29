import { createPortalSession } from "./portal-v7-session.js";

const endpoint = "https://hdsjwbgnlfqgnlidthrc.supabase.co/functions/v1/portal-v7";

function request(action, token, payload = {}) {
  return fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ action, ...payload }),
    cache: "no-store",
    redirect: "error",
  });
}

const session = createPortalSession(
  (token) => request("validate", token),
  (token) => request("logout", token),
);

export async function rememberVerifiedSupabaseSession(issuer, accessToken) {
  const result = await request("exchange-mfa", accessToken, { issuer });
  if (!result.ok) throw new Error("Não foi possível iniciar a sessão do portal");
  const { token } = await result.json();
  session.remember(token);
  return token;
}

export async function loadRefineryCatalog() {
  const current = await session.restore();
  if (current.status !== "signed-in") throw new Error("Entre no Portal V7 para acessar os documentos");
  const result = await request("refinery-catalog", current.token);
  if (!result.ok) throw new Error("O catálogo não está disponível para esta sessão");
  return result.json();
}
