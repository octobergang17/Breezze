/** A native iOS/Android app always uses mobile information architecture;
 * a native Tauri desktop app always uses desktop composition, even when
 * resized. Browser Web uses the viewport because there is no OS shell.
 */
export type BreezzeShell = "mobile" | "desktop";
export function selectPlatformShell(
  capacitorPlatform: string, isTauriDesktop: boolean, viewportWidth: number,
): BreezzeShell {
  if (capacitorPlatform==="ios" || capacitorPlatform==="android") return "mobile";
  if (isTauriDesktop) return "desktop";
  return Number.isFinite(viewportWidth) && viewportWidth <= 920 ? "mobile" : "desktop";
}
