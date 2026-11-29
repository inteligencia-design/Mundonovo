// Use only on the isolated V7 origin after reviewing scripts with access to storage.
const STORAGE_KEY = "mundonovo.portal.v7.session";

export function createPortalSession(validate, revoke, storage = globalThis.localStorage) {
  function read() {
    return storage.getItem(STORAGE_KEY);
  }

  function clearIfCurrent(token) {
    if (read() === token) storage.removeItem(STORAGE_KEY);
  }

  return {
    remember(token) {
      if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
        throw new TypeError("Token de sessão inválido");
      }
      storage.setItem(STORAGE_KEY, token);
    },

    async restore() {
      const token = read();
      if (!token) return { status: "signed-out" };

      // validate must return the backend's HTTP response. Network failures
      // propagate so the caller can offer a retry without prompting for login.
      const response = await validate(token);
      if (read() !== token) return { status: "changed" };

      if (response.status === 401) {
        clearIfCurrent(token);
        return { status: "signed-out" };
      }

      if (!response.ok) {
        throw new Error("Não foi possível verificar a sessão");
      }

      return { status: "signed-in", token };
    },

    async logout() {
      const token = read();
      if (!token) return;

      // Clear only after the backend confirms revocation or invalidity.
      const response = await revoke(token);
      if (!response.ok && response.status !== 401) {
        throw new Error("Não foi possível encerrar a sessão");
      }
      clearIfCurrent(token);
    },
  };
}
