/** Accessible music-workspace shortcuts. Never hijack typing, browser
 * navigation, modifier combinations or interactions inside a modal.
 */
export type WorkspaceAction = "playpause" | "next" | "previous" | "search" | null;
export interface ShortcutKey {
  key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean;
}
export function desktopWorkspaceShortcut(
  event: ShortcutKey, editing: boolean, modalOpen: boolean,
): WorkspaceAction {
  if (editing || modalOpen || event.altKey) return null;
  const modifier = event.ctrlKey || event.metaKey;
  if (modifier && !event.shiftKey) {
    if (event.key.toLocaleLowerCase()==="k") return "search";
    if (event.key==="ArrowRight") return "next";
    if (event.key==="ArrowLeft") return "previous";
  }
  if (!modifier && !event.shiftKey && (event.key===" " || event.key==="Spacebar"))
    return "playpause";
  return null;
}
