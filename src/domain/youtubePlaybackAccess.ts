/** Player-error explanations and an explicit provider-hosted fallback.
 * We do not bypass YouTube embedding permissions or resolve signature ciphers.
 */
export function explainYoutubeEmbedError(code: number | undefined, albumRecording = false): string {
  const kind = albumRecording ? "recording" : "video";
  switch (code) {
    case 2:
      return "This version is unavailable. Choose another track.";
    case 5:
      return `This device cannot play this ${kind}. Choose another version.`;
    case 100:
      return `This ${kind} is unavailable or private. Choose another track.`;
    case 101:
    case 150:
      return `This ${kind} cannot be embedded because its owner does not allow it. Choose another version inside Breezze.`;
    case 153:
      return "The video service couldn’t identify Breezze. Try another recording.";
    default:
      return `Breezze could not play this ${kind}. Choose another version.`;
  }
}

/** Validated links only, opened by user choice rather than automatic redirection. */
export function youtubeMusicWatchUrl(videoId: string | null | undefined): string | null {
  return typeof videoId === "string" && /^[A-Za-z0-9_-]{11}$/.test(videoId)
    ? "https://music.youtube.com/watch?v=" + videoId
    : null;
}
