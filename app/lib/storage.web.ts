// Web preview only: browsers have no keychain, so use localStorage.
export const getSecret = async (key: string) => {
  try { return localStorage.getItem(key); } catch { return null; }
};
export const setSecret = async (key: string, value: string) => {
  try { localStorage.setItem(key, value); } catch {}
};
export const deleteSecret = async (key: string) => {
  try { localStorage.removeItem(key); } catch {}
};
