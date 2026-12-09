/** The commit this browser tab runs (empty in development and tests). */
export const APP_VERSION: string = typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "";

/** True when the server already runs another deploy than this tab: the page should be reloaded. */
export function isOutdated(serverVersion: unknown): boolean {
  return typeof serverVersion === "string" && !!serverVersion && !!APP_VERSION && serverVersion !== APP_VERSION;
}
