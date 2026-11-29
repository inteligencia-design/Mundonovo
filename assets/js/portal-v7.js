import { bindPortalV7Login } from "./portal-v7-login.js";
import { createPortalSession } from "./portal-v7-session.js";

export async function mountPortalV7({ form, endpoint, onSignedIn, onSignedOut, onUnavailable }) {
  const api = new URL(endpoint);
  if (api.protocol !== "https:" || api.username || api.password ||
      api.pathname !== "/functions/v1/portal-v7" || api.search || api.hash ||
      !/^[a-z0-9]+\.supabase\.co$/.test(api.hostname)) {
    throw new TypeError("Endereço inválido para a API do portal");
  }

  function request(action, payload = {}, token) {
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    return fetch(api, {
      method: "POST",
      headers,
      body: JSON.stringify({ action, ...payload }),
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
    });
  }

  async function exchange(action, payload, responseField) {
    const response = await request(action, payload);
    if (!response.ok) throw new Error("Falha na autenticação");
    const value = (await response.json())[responseField];
    if (typeof value !== "string" || !value) throw new Error("Resposta inválida");
    return value;
  }

  const session = createPortalSession(
    (token) => request("validate", {}, token),
    (token) => request("logout", {}, token),
  );

  async function logout() {
    await session.logout();
    onSignedOut();
  }

  bindPortalV7Login(form, {
    start: (login, password) => exchange("login", { login, password }, "challenge"),
    complete: (challenge, code) => exchange("verify", { challenge, code }, "token"),
    finish: async (token) => {
      session.remember(token);
      await onSignedIn({ token, logout });
    },
  });

  try {
    const result = await session.restore();
    if (result.status === "signed-in") {
      await onSignedIn({ token: result.token, logout });
    } else if (result.status === "signed-out") {
      onSignedOut();
    }
  } catch (error) {
    onUnavailable(error);
  }
}
