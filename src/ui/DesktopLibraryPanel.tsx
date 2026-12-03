import { ArtworkImage } from "./ArtworkImage";
import { useState } from "react";
import type { LibraryPlaylist, LibraryTrack } from "../domain/localLibrary";
import type { LibraryView } from "../domain/adaptiveNavigation";
import { PlaylistArtwork } from "./PlaylistArtwork";
import { iconUrl } from "./icons";

type LibraryEntry =
  | { type: "playlist"; id: string; title: string; subtitle: string; cover: null; playlist: LibraryPlaylist }
  | { type: "track"; id: string; title: string; subtitle: string; cover: string | null; track: LibraryTrack }
  | { type: "artist"; id: string; title: string; subtitle: string; cover: string | null };

type Props = {
  playlists: readonly LibraryPlaylist[];
  tracks: ReadonlyMap<string, LibraryTrack>;
  artistImages: ReadonlyMap<string,string | null>;
  favorites: readonly LibraryTrack[];
  history: readonly LibraryTrack[];
  following: readonly string[];
  offlineCount: number;
  onView: (view: LibraryView) => void;
  onCreate: () => void;
  onOpenPlaylist: (id: string) => void;
  onPlay: (track: LibraryTrack) => void;
  onArtist: (artist: string) => void;
};

/** Desktop-only navigable Spotify-like library surface with Breezze artwork.
 * List contains only current profile metadata, never an invented catalog.
 */
export function DesktopLibraryPanel({
  playlists, tracks, artistImages, favorites, history, following, offlineCount, onView,
  onCreate, onOpenPlaylist, onPlay, onArtist,
}: Props) {
  const [filter, setFilter] = useState<"all" | "playlists" | "artists">("all");
  const [query, setQuery] = useState("");
  const [visibleCount, setVisibleCount] = useState(70);
  const needle = query.trim().toLocaleLowerCase();
  const matches = (text: string) => text.toLocaleLowerCase().includes(needle);
  const entries: LibraryEntry[] = [];
  if (filter !== "artists") {
    for (const playlist of playlists) if (matches(playlist.name)) entries.push({
      type: "playlist", id: playlist.id, title: playlist.name,
      subtitle: "Playlist · " + playlist.trackIds.length + " songs",
      cover: null, playlist,
    });
  }
  if (filter === "all") {
    for (const track of favorites) if (matches(track.title + " " + track.artist)) entries.push({
      type: "track", id: track.id, title: track.title, subtitle: track.artist,
      cover: track.artwork, track,
    });
  }
  if (filter !== "playlists") {
    for (const artist of following) if (matches(artist)) entries.push({
      type: "artist", id: artist, title: artist, subtitle: "Artist", cover: artistImages.get(artist.toLowerCase()) ?? null,
    });
  }
  const count = entries.length;
  return <section className="desktop-library-panel" aria-labelledby="desktop-library-title">
    <div className="desktop-library-heading">
      <button type="button" className="desktop-library-title" onClick={() => onView("all")}>
        <img src={iconUrl("library")} alt="" />
        <strong id="desktop-library-title">Your Library</strong>
      </button>
      <button type="button" className="desktop-library-create"
        aria-label="Create playlist" title="Create playlist" onClick={onCreate}>
        <img src={iconUrl("plus")} alt="" />
      </button>
    </div>
    <div className="desktop-library-filters" role="group" aria-label="Library content types">
      {(["all","playlists","artists"] as const).map(type =>
        <button type="button" key={type} aria-pressed={filter === type}
          onClick={() => { setFilter(type); setVisibleCount(70); }}>
          {type === "all" ? "All" : type === "playlists" ? "Playlists" : "Artists"}
        </button>)}
    </div>
    <label className="desktop-library-search">
      <img src={iconUrl("search")} alt="" />
      <input type="search" aria-label="Search your library" value={query}
        onChange={event => { setQuery(event.target.value); setVisibleCount(70); }} placeholder="Search your library"/>
    </label>
    <div className="desktop-library-scroll" role="list">
      {!needle && filter === "all" && <div role="listitem">
        <button type="button" className="desktop-library-item desktop-library-liked"
          onClick={() => onView("liked")}>
          <span className="desktop-library-thumb desktop-library-liked-art">
            <img src={iconUrl("heart-filled")} alt="" />
          </span>
          <span className="desktop-library-item-text">
            <strong>Liked songs</strong><small>{favorites.length} saved songs</small>
          </span>
        </button>
      </div>}
      {!needle && filter === "all" && <div role="listitem">
        <button type="button" className="desktop-library-item"
          onClick={() => onView("history")}>
          <span className="desktop-library-thumb desktop-library-recent-art">
            <img src={iconUrl("history")} alt="" />
          </span>
          <span className="desktop-library-item-text">
            <strong>Recently played</strong><small>{history.length} tracks</small>
          </span>
        </button>
      </div>}
      {!needle && filter === "all" && <div role="listitem">
        <button type="button" className="desktop-library-item"
          onClick={() => onView("downloads")}>
          <span className="desktop-library-thumb desktop-library-recent-art">
            <img src={iconUrl("downloads")} alt="" />
          </span>
          <span className="desktop-library-item-text">
            <strong>Offline files</strong><small>{offlineCount} files on this device</small>
          </span>
        </button>
      </div>}
      {entries.slice(0,visibleCount).map(item => <div role="listitem" key={item.type + ":" + item.id}>
        <button type="button" className="desktop-library-item"
          onClick={() => item.type === "playlist" ? onOpenPlaylist(item.id)
            : item.type === "artist" ? onArtist(item.title) : onPlay(item.track)}>
          <span className={"desktop-library-thumb" + (item.type === "artist" ? " artist-thumb" : "")}>
            {item.type === "playlist" ? <PlaylistArtwork playlist={item.playlist} tracks={tracks}/> : item.cover ? <ArtworkImage src={item.cover} sizes="48px"/> :
              <img className="desktop-library-empty-symbol"
                src={iconUrl(item.type === "artist" ? "artists" : "songs")}
                alt="" />}
          </span>
          <span className="desktop-library-item-text">
            <strong title={item.title}>{item.title}</strong>
            <small title={item.subtitle}>{item.subtitle}</small>
          </span>
          <img src={iconUrl(item.type === "track" ? "play" : "chevron-right")}
            className="desktop-library-row-action" alt=""/>
        </button>
      </div>)}
      {count > visibleCount && <div role="listitem">
        <button type="button" className="desktop-library-more" onClick={() => setVisibleCount(value => value + 70)}>
          Show more ({count - visibleCount} remaining)
        </button>
      </div>}
      {count === 0 && query.trim() && <p className="desktop-library-empty">
        Nothing in this library matches “{query.trim().slice(0,75)}”.
      </p>}
      {count === 0 && !query.trim() && filter !== "all" &&
        <p className="desktop-library-empty">No {filter} saved yet. Discover music to build your library.</p>}
    </div>
    <div className="desktop-library-footer">
      <button type="button" onClick={() => onView("all")}>
        Open full library <img src={iconUrl("arrow-right")} alt=""/>
      </button>
    </div>
  </section>;
}
