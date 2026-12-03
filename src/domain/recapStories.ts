import type { LibraryTrack } from "./localLibrary";
import { recapDay, type RecapSummary, type ReceiptKind } from "./recap.ts";
export interface RecapStory {
  id: string;
  title: string;
  value: string;
  detail: string;
  kind?: ReceiptKind;
  track?: LibraryTrack;
  lines?: string[];
}
const minutes = (n: number) => Math.floor(n / 60).toLocaleString();
export function buildRecapStories(
  s: RecapSummary,
  previous?: RecapSummary,
): RecapStory[] {
  const stories: RecapStory[] = [
    {
      id: "intro",
      title: "Your year, on repeat.",
      value: String(s.year),
      detail:
        "The songs. The obsessions. The moments that stayed. This is your Breezze Recap.",
    },
    {
      id: "first",
      title: "This is where it began.",
      value: s.first?.track.title || "Your first notes",
      detail: s.first?.track.artist || "Your first recorded song this year.",
      track: s.first?.track,
    },
    {
      id: "minutes",
      title: "You made time for music.",
      value: minutes(s.seconds),
      detail: `Minutes listened · ${s.days} listening days`,
      lines: [`${s.unique} different songs`, `${s.plays} qualifying plays`],
    },
  ];
  if (s.topTracks.length >= 3)
    stories.push({
      id: "quiz",
      title: "You know this one.",
      value: "Your most-played song?",
      detail: "Make your guess before the reveal.",
    });
  if (s.topTracks.length)
    stories.push({
      id: "songs",
      title: "Your heavy rotation.",
      value: s.topTracks[0].track.title,
      detail: `${s.topTracks[0].plays} plays · ${s.topTracks[0].track.artist}`,
      track: s.topTracks[0].track,
      kind: "songs",
    });
  s.topTracks.slice(0, 3).forEach((r, i) => {
    const receipt = s.receipts.songs.find((t) => t.id === r.track.id)!;
    stories.push({
      id: `journey-${i}`,
      title: `Song journey / ${String(i + 1).padStart(2, "0")}`,
      value: r.track.title,
      detail: r.track.artist,
      track: r.track,
      lines: [
        `${r.plays} plays · ${minutes(r.seconds)} minutes`,
        `First recorded ${recapDay(r.firstAt)}`,
        `Played across ${receipt.days.length} days`,
      ],
    });
  });
  if (s.topArtists.length)
    stories.push({
      id: "artists",
      title: "The voices of your year.",
      value: s.topArtists[0][0],
      detail: `${s.topArtists.length} artists in your rotation`,
      kind: "artists",
    });
  s.receipts.artists
    .slice(0, 5)
    .forEach((r, i) =>
      stories.push({
        id: `artist-${i}`,
        title: `Artist card / ${String(i + 1).padStart(2, "0")}`,
        value: r.title,
        detail: "A little more than a favorite.",
        track: r.tracks[0],
        lines: [
          `${minutes(r.seconds)} credited minutes`,
          `${r.tracks.length} tracks · ${r.days.length} days`,
          `First recorded ${recapDay(r.firstAt)}`,
        ],
      }),
    );
  if (s.topArtists.length)
    stories.push({
      id: "sprint",
      title: "Your artists traded places.",
      value: "The artist sprint",
      detail:
        "Your five leading artists each month, by credited listening time.",
    });
  if (s.receipts.albums.length)
    stories.push({
      id: "albums",
      title: "Keep these in your crate.",
      value: s.receipts.albums[0].title,
      detail: "Your albums, ranked by qualifying track plays.",
      kind: "albums",
    });
  if (s.receipts.genres.length)
    stories.push({
      id: "genres",
      title: "Your sound has range.",
      value: `${s.receipts.genres.length} genres`,
      detail: "Tap a genre to play a song you heard from it.",
      kind: "genres",
    });
  if (s.receipts.playlists.length)
    stories.push({
      id: "playlists",
      title: "These set the scene.",
      value: s.receipts.playlists[0].title,
      detail: "The playlists you actually played from.",
      kind: "playlists",
    });
  if (s.topTracks.length)
    stories.push({
      id: "identity",
      title: "Your sound status.",
      value: s.identity.name,
      detail: s.identity.detail,
      lines: [
        `${Math.round(s.repeatShare * 100)}% of qualifying plays were repeat visits`,
        `${Math.round(s.topShare * 100)}% of music time credited to your top artist`,
      ],
    });
  if (s.place)
    stories.push({
      id: "place",
      title: "If your year were a place…",
      value: s.place,
      detail: `A Breezze interpretation inspired by your leading genre, ${s.receipts.genres[0].title}.`,
    });
  if (s.eras.length)
    stories.push({
      id: "era",
      title: "Some sounds are timeless.",
      value: `${s.eras[0][0]}s`,
      detail:
        "Your leading release decade, from tracks with known release years. A listening era, not an estimate of your age.",
    });
  if (s.receipts.podcasts.length)
    stories.push({
      id: "podcasts",
      title: "Voices that kept you company.",
      value: s.receipts.podcasts[0].title,
      detail: `${minutes(s.podcastSeconds)} podcast minutes`,
      kind: "podcasts",
    });
  stories.push({
    id: "months",
    title: "Twelve chapters. One you.",
    value: "Your listening journey",
    detail: "Every month with recorded listening has its own rhythm.",
  });
  if (s.busiest)
    stories.push({
      id: "archive",
      title: "A day worth remembering.",
      value: s.busiest[0],
      detail: `${minutes(s.busiest[1])} minutes on your biggest listening day.`,
      lines: s.biggestDays
        .slice(1, 5)
        .map(([day, seconds]) => `${day} · ${minutes(seconds)} min`),
    });
  if (s.videoSeconds)
    stories.push({
      id: "videos",
      title: "You watched the music, too.",
      value: `${minutes(s.videoSeconds)} min`,
      detail: "Time spent in video playback.",
    });
  if (previous?.seconds)
    stories.push({
      id: "time-machine",
      title: "Look how far your sound has come.",
      value: `${previous.year} → ${s.year}`,
      detail: "Comparing the listening recorded in each year.",
      lines: [
        `${minutes(previous.seconds)} → ${minutes(s.seconds)} minutes`,
        `${previous.unique} → ${s.unique} songs`,
        `${previous.topArtists[0]?.[0] || "No top artist"} → ${s.topArtists[0]?.[0] || "No top artist"}`,
      ],
    });
  stories.push({
    id: "summary",
    title: "Unmistakably you.",
    value: `${minutes(s.seconds)} minutes`,
    detail: `Breezze Recap ${s.year}`,
    lines: [
      `${s.unique} songs · ${s.topArtists.length} artists · ${s.days} days`,
      ...s.topTracks
        .slice(0, 5)
        .map((r, i) => `${i + 1}. ${r.track.title} — ${r.track.artist}`),
    ],
  });
  return stories;
}
