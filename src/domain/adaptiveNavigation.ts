/** Platform-size-aware information architecture for Breezze V8.
 * Navigation changes by viewport, not by unreliable device user-agent.
 * All entries resolve to existing app screens powered by the same source API.
 */
export type AppPage = "home" | "samples" | "new" | "library" | "search" |
  "activity" | "profile" | "artist" | "album" | "providerPlaylist";
export type LibraryView = "all" | "playlists" | "liked" | "history" | "artists" | "downloads";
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

/** Keep the established Breezze four tabs on phones. The current YouTube
 * Music Samples feed is nested in Explore rather than displacing Search.
 * Search, Explore, Home and Library each remain independently reachable.
 */
export const MOBILE_PAGES: readonly NavigationItem[] = [
  { id:"home",label:"Home",icon:"home" },
  { id:"new",label:"Explore",icon:"new" },
  { id:"library",label:"Library",icon:"library" },
  { id:"search",label:"Search",icon:"search" },
];

export function activeMobileNavigation(page: AppPage): NavigationId {
  if (page==="new" || page==="samples") return "new";
  if (page==="artist" || page==="album" || page==="providerPlaylist") return "search";
  if (page==="library") return "library";
  if (page==="search") return "search";
  return "home";
}

export function libraryViewLabel(view: LibraryView): string {
  const labels: Record<LibraryView,string> = {
    all:"All", playlists:"Playlists", liked:"Liked songs",
    history:"Recently played", artists:"Artists", downloads:"Offline files",
  };
  return labels[view];
}
