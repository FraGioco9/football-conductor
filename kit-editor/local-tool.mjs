/** Browser code shared by the local-only Admin tools (Kit Editor, Photo Review). */
export class RequestError extends Error { constructor(code, httpStatus) { super(code); this.code = code; this.status = httpStatus; } }
export async function request(path, csrf, body) {
  const response = await fetch(path, { credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(20000),
    ...body && { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify(body) } });
  const value = await response.json().catch(() => null);
  if (response.ok && value) return value;
  if (response.status === 401) window.fcInboxNavigation?.clear();
  throw new RequestError(value?.error?.code ?? 'http_' + response.status, response.status);
}
export const announce = allowed => { window.fcAdminAccess = allowed; dispatchEvent(new CustomEvent('fc:admin-access', { detail: allowed })); };
/** Which page-level message a refused request deserves; a lost session also hides the Admin entries. */
export function refusal(error) {
  const denied = [401, 403].includes(error.status);
  if (denied) announce(false);
  return error.status === 401 ? 'signIn' : denied ? 'denied' : 'unavailable';
}
/** Keeps the tab title and heading right when shared scripts or a language change rewrite them. */
export const pageTitle = (host, root, path, t) => () => {
  if (!root.isConnected || (location.pathname !== path && !(path === '/dev/kit-editor' && /^\/dev\/kit-editor\/(br|de|eng|es|fr|it|nl|pt)\/([1-9]|[1-3][0-9]|40)$/.test(location.pathname)))) return;
  const title = t('title') + ' — Football Conductor';
  if (document.title !== title) document.title = title;
  const heading = host.querySelector('#admin-title');
  if (heading && heading.textContent !== t('title')) heading.textContent = t('title');
};
export function followLanguage(translatePage, updatePageTitle) {
  new MutationObserver(translatePage).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  new MutationObserver(updatePageTitle).observe(document.querySelector('title'), { childList: true, characterData: true, subtree: true });
}
