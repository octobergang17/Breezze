import type { RecapStory } from "../domain/recapStories";
const escape = (text: string) =>
  text.replace(
    /[<>&"']/g,
    (c) =>
      ({
        "<": "&lt;",
        ">": "&gt;",
        "&": "&amp;",
        '"': "&quot;",
        "'": "&apos;",
      })[c]!,
  );
function lines(text: string, width: number, max: number) {
  const result: string[] = [];
  for (const word of text.split(/\s+/)) {
    if (
      result.length &&
      result[result.length - 1].length + word.length + 1 <= width
    )
      result[result.length - 1] += " " + word;
    else
      result.push(word.length > width ? word.slice(0, width - 1) + "…" : word);
  }
  if (result.length > max)
    result[max - 1] = result[max - 1].slice(0, width - 1) + "…";
  return result.slice(0, max);
}
/** Text-only SVG: no external requests, tracking URLs or cross-origin canvas. */
export function recapShareSvg(story: RecapStory, year: number): string {
  const value = lines(story.value, 22, 4),
    detail = lines(story.detail, 45, 3);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">
  <rect width="1080" height="1920" fill="#000"/>
  <g fill="none" stroke="#fff" opacity=".16">${Array.from({ length: 9 }, (_, i) => `<ellipse cx="880" cy="380" rx="${250 + i * 55}" ry="${180 + i * 70}" transform="rotate(-24 880 380)"/>`).join("")}</g>
  <g fill="#fff" font-family="Arial,sans-serif"><text x="80" y="120" font-size="42" font-weight="700">Breezze</text>
  <text x="80" y="205" font-size="24" letter-spacing="8">RECAP / ${year}</text>
  <text x="80" y="610" font-size="30">${escape(story.title)}</text>
  ${value.map((v, i) => `<text x="74" y="${740 + i * 110}" font-size="90" font-weight="700" letter-spacing="-4">${escape(v)}</text>`).join("")}
  ${detail.map((v, i) => `<text x="80" y="${790 + value.length * 110 + i * 40}" font-size="30" fill="#c6c6ce">${escape(v)}</text>`).join("")}
  ${(story.lines || [])
    .slice(0, 5)
    .map(
      (v, i) =>
        `<text x="80" y="${1430 + i * 55}" font-size="26">${escape(lines(v, 55, 1)[0] || "")}</text>`,
    )
    .join("")}
  <path d="M80 1770 H1000" stroke="#555"/><text x="80" y="1840" font-size="24">YOUR YEAR. YOUR MUSIC. YOUR STORY.</text></g></svg>`;
}
export async function recapSharePng(
  story: RecapStory,
  year: number,
): Promise<Blob> {
  const svg = new Blob([recapShareSvg(story, year)], { type: "image/svg+xml" });
  const url = URL.createObjectURL(svg);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1920;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Image export is unavailable on this device.");
    ctx.drawImage(img, 0, 0);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Image export failed."))),
        "image/png",
      ),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}
export function downloadRecap(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob),
    anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
