import { ArtworkImage } from "./ArtworkImage";
import type { LibraryPlaylist, LibraryTrack } from "../domain/localLibrary";

export function PlaylistArtwork({playlist, tracks}: {
  playlist: LibraryPlaylist;
  tracks: ReadonlyMap<string, LibraryTrack>;
}) {
  if (playlist.customCover) return <img className="custom-art" src={playlist.customCover} alt=""/>;
  const covers = playlist.trackIds.flatMap(id => {
    const artwork = tracks.get(id)?.artwork;
    return artwork ? [artwork] : [];
  }).slice(0, 4);
  if (!covers.length) return <span className="playlist-empty-art">
    <img src="/brand/breezze-symbol-white.svg" alt=""/>
  </span>;
  return <span className="playlist-mosaic" data-tiles={covers.length} aria-hidden="true">
    {covers.map((url, index) => <span className="mosaic-tile" key={index}>
      <ArtworkImage src={url} sizes="96px"/>
    </span>)}
  </span>;
}
