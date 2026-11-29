/**
 * Bind the V7 sign-in screen to its backend adapter.
 * start returns an opaque MFA challenge. complete returns the approved session.
 * finish persists the approved session and opens the requested portal page.
 */
export function bindPortalV7Login(form, { start, complete, finish }) {
  const login = form.elements.namedItem("login");
  const password = form.elements.namedItem("password");
  const code = form.elements.namedItem("authenticatorCode");
  const credentials = form.querySelector("[data-login-credentials]");
  const verification = form.querySelector("[data-login-verification]");
  const status = form.querySelector("[data-login-status]");
  const submit = form.querySelector('[type="submit"]');
  const back = form.querySelector("[data-login-back]");
  let challenge;
  let busy = false;

  function showVerification(show) {
    credentials.hidden = show;
    credentials.disabled = show;
    verification.hidden = !show;
    verification.disabled = !show;
    submit.textContent = show ? "VERIFICAR CÓDIGO" : "CONTINUAR";
    (show ? code : login).focus();
  }

  back.addEventListener("click", () => {
    if (busy) return;
    challenge = undefined;
    code.value = "";
    status.textContent = "";
    showVerification(false);
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    submit.disabled = true;
    status.textContent = "";

    try {
      if (!challenge) {
        challenge = await start(login.value.trim(), password.value);
        if (!challenge) throw new Error("Missing MFA challenge");
        showVerification(true);
      } else {
        const session = await complete(challenge, code.value);
        if (!session) throw new Error("Missing approved session");
        await finish(session);
      }
    } catch {
      status.textContent = challenge
        ? "Não foi possível verificar o código. Tente novamente."
        : "Não foi possível iniciar o acesso. Tente novamente.";
    } finally {
      password.value = "";
      code.value = "";
      submit.disabled = false;
      busy = false;
    }
  });

  showVerification(false);
}
