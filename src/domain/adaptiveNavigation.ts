/** Platform-size-aware information architecture for Breezze V8.
 * Navigation changes by viewport, not by unreliable device user-agent.
 * All entries resolve to existing app screens powered by the same source API.
 */
export type AppPage = "home" | "samples" | "new" | "library" | "search" |
  "activity" | "profile" | "recap" | "artist" | "album" | "providerPlaylist";
export type LibraryView = "songs" | "albums" | "all" | "playlists" | "liked" | "history" | "artists" | "downloads";
export type NavigationId = "home" | "samples" | "new" | "library" | "search";
export type NavigationItem = {
  id: NavigationId; label: string;
  icon: "home" | "samples" | "new" | "library" | "search";
};

/** Desktop workspace: three-pane library / central content / now playing. */
export const DESKTOP_PAGES: readonly NavigationItem[] = [
  { id:"home",label:"Home",icon:"home" },
  { id:"search",label:"Search",icon:"search" },
  { id:"new",label:"Discover",icon:"new" },
  { id:"library",label:"Your Library",icon:"library" },
];

/** Search is always available in the mobile header. */
export const MOBILE_PAGES: readonly NavigationItem[] = [
  { id:"home",label:"Home",icon:"home" },
  { id:"samples",label:"Samples",icon:"samples" },
  { id:"new",label:"Explore",icon:"new" },
  { id:"library",label:"Library",icon:"library" },
];

export function activeMobileNavigation(page: AppPage): NavigationId | undefined {
  return MOBILE_PAGES.find(item => item.id === page)?.id;
}

export function libraryViewLabel(view: LibraryView): string {
  const labels: Record<LibraryView,string> = {
    all:"All", songs:"Songs", albums:"Albums", playlists:"Playlists", liked:"Liked songs",
    history:"Recently played", artists:"Artists", downloads:"Offline files",
  };
  return labels[view];
}
