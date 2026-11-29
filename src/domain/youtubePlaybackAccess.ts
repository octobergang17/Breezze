/** Player-error explanations and an explicit provider-hosted fallback.
 * We do not bypass YouTube embedding permissions or resolve signature ciphers.
 */
export function explainYoutubeEmbedError(code: number | undefined): string {
  switch (code) {
    case 2:
      return "YouTube rejected this video ID. Choose another track.";
    case 5:
      return "YouTube cannot play this video in the current HTML5 player. Try a different browser or open it on YouTube Music.";
    case 100:
      return "This YouTube video is unavailable or private. Choose another track.";
    case 101:
    case 150:
      return "This video cannot be embedded because its owner does not allow it. Open it on YouTube Music or choose another track.";
    case 153:
      return "YouTube did not receive the required embedding client identity. Check the app's HTTPS origin/referrer configuration.";
    default:
      return "The YouTube player could not play this track. Try another track or open it on YouTube Music.";
  }
}

/** Validated links only, opened by user choice rather than automatic redirection. */
export function youtubeMusicWatchUrl(videoId: string | null | undefined): string | null {
  return typeof videoId === "string" && /^[A-Za-z0-9_-]{11}$/.test(videoId)
    ? "https://music.youtube.com/watch?v=" + videoId
    : null;
}
