import { useEffect, useMemo, useRef, useState } from "react";
import {
  MAX_RECAP_ROWS,
  recapDay,
  recapYears,
  summarizeRecap,
  type ListeningReceipt,
  type RecapEntry,
  type ReceiptKind,
} from "../domain/recap";
import { buildRecapStories } from "../domain/recapStories";
import type { LibraryTrack } from "../domain/localLibrary";
import { downloadRecap, recapSharePng } from "./recapShare";
import { ArtworkImage } from "./ArtworkImage";
import { RecapParty } from "./RecapParty";
import "./Recap.css";

type Props = {
  rows: RecapEntry[];
  enabled: boolean;
  reduceMotion?: boolean;
  onPlay: (track: LibraryTrack) => void;
  onSave: (year: number, tracks: LibraryTrack[]) => boolean;
  onClose: () => void;
  onSettings: () => void;
};
const minute = (n: number) => Math.floor(n / 60).toLocaleString();
const monthNames = Array.from({ length: 12 }, (_, i) =>
  new Date(2026, i, 1).toLocaleString(undefined, { month: "short" }),
);
function MonthChart({ values, label }: { values: number[]; label: string }) {
  const max = Math.max(1, ...values);
  return (
    <div
      className="bz-recap-chart"
      role="img"
      aria-label={
        label +
        ": " +
        values.map((v, i) => `${monthNames[i]} ${minute(v)} minutes`).join(", ")
      }
    >
      {values.map((v, i) => (
        <div key={i} title={`${monthNames[i]} · ${minute(v)} min`}>
          <span
            style={{ height: `${Math.max(v ? 3 : 0, (v / max) * 100)}%` }}
          />
          <small>{monthNames[i]}</small>
        </div>
      ))}
    </div>
  );
}
function Receipt({
  item,
  onPlay,
}: {
  item: ListeningReceipt;
  onPlay: Props["onPlay"];
}) {
  return (
    <details className="bz-recap-receipt">
      <summary>
        <span>
          {item.title}
          <small>{item.subtitle}</small>
        </span>
        <strong>{minute(item.seconds)} min</strong>
      </summary>
      <div className="bz-recap-receipt-body">
        <p>
          {Math.round(item.plays * 10) / 10} credited plays · {item.days.length}{" "}
          days · {item.tracks.length} tracks
        </p>
        <p>
          First recorded {recapDay(item.firstAt)} · Last recorded{" "}
          {recapDay(item.lastAt)}
        </p>
        {item.trackCount && (
          <p>
            {item.tracks.length} of {item.trackCount} album tracks heard
          </p>
        )}
        <MonthChart
          values={item.months}
          label={`${item.title} listening by month`}
        />
        <button type="button" onClick={() => onPlay(item.tracks[0])}>
          Play {item.tracks[0].title}
        </button>
      </div>
    </details>
  );
}
export function Recap({
  rows,
  enabled,
  reduceMotion = false,
  onPlay,
  onSave,
  onClose,
  onSettings,
}: Props) {
  const current = new Date().getFullYear();
  // Freeze the viewing session: playing a story must not reorder the story being read.
  const [captured] = useState(rows);
  const years = useMemo(
    () => recapYears(captured, current),
    [captured, current],
  );
  const [year, setYear] = useState(current),
    [step, setStep] = useState(0);
  const [view, setView] = useState<"hub" | "story" | "receipts">("hub");
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState(false),
    [progress, setProgress] = useState(0),
    [held, setHeld] = useState(false);
  const [visible, setVisible] = useState(!document.hidden),
    [systemMotion, setSystemMotion] = useState(false);
  const [picked, setPicked] = useState<string | null>(null),
    [sprintMonth, setSprintMonth] = useState(0);
  const [receiptKind, setReceiptKind] = useState<ReceiptKind>("songs");
  const article = useRef<HTMLElement>(null),
    pointer = useRef<{ x: number; y: number } | null>(null);
  const s = useMemo(() => summarizeRecap(captured, year), [captured, year]);
  const previous = useMemo(
    () => summarizeRecap(captured, year - 1),
    [captured, year],
  );
  const stories = useMemo(() => buildRecapStories(s, previous), [s, previous]);
  const story = stories[Math.min(step, stories.length - 1)];
  const quiet = reduceMotion || systemMotion;
  const availableMonths = s.artistSprint.flatMap((r, i) =>
    r.length ? [i] : [],
  );
  const sprintIndex = availableMonths.includes(sprintMonth)
    ? sprintMonth
    : availableMonths[0] || 0;
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    setSystemMotion(media.matches);
    const changed = () => setSystemMotion(media.matches);
    const visibility = () => setVisible(!document.hidden);
    media.addEventListener("change", changed);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      media.removeEventListener("change", changed);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);
  useEffect(() => {
    setProgress(0);
    if (view === "story") article.current?.focus({ preventScroll: true });
  }, [story.id, view]);
  const paused =
    !auto ||
    held ||
    !visible ||
    quiet ||
    busy ||
    (story.id === "quiz" && !picked);
  useEffect(() => {
    if (view !== "story" || paused) return;
    const timer = window.setInterval(
      () => setProgress((p) => Math.min(1, p + 0.025)),
      200,
    );
    return () => window.clearInterval(timer);
  }, [view, paused, story.id]);
  useEffect(() => {
    if (view !== "story" || paused || progress < 1) return;
    // Reset in the same update as navigation, so the next chapter cannot
    // inherit a completed progress value and be skipped.
    setProgress(0);
    if (step < stories.length - 1) setStep((i) => i + 1);
    else setAuto(false);
  }, [progress, step, stories.length, view, paused]);
  const go = (index: number) => {
    setStep(Math.max(0, Math.min(index, stories.length - 1)));
    setProgress(0);
    setMessage("");
  };
  const open = (index = 0) => {
    go(index);
    setView("story");
    setAuto(!quiet);
  };
  const receipts = (kind: ReceiptKind) => {
    setReceiptKind(kind);
    setView("receipts");
    setAuto(false);
  };
  const save = () =>
    setMessage(
      onSave(
        year,
        s.topTracks.slice(0, 100).map((r) => r.track),
      )
        ? "Your top songs playlist is saved in Library."
        : "Your playlist limit has been reached.",
    );
  async function share(download: boolean) {
    setBusy(true);
    setAuto(false);
    setMessage("");
    try {
      const blob = await recapSharePng(story, year),
        filename = `Breezze-Recap-${year}-${story.id}.png`;
      const file = new File([blob], filename, { type: "image/png" });
      if (
        !download &&
        navigator.canShare?.({ files: [file] }) &&
        navigator.share
      ) {
        await navigator.share({
          files: [file],
          title: `Breezze Recap ${year}`,
        });
        setMessage("Your story was shared.");
      } else {
        downloadRecap(blob, filename);
        setMessage("Your story image is ready to save.");
      }
    } catch (error) {
      setMessage(
        error instanceof Error && error.name === "AbortError"
          ? "Sharing cancelled."
          : "The image could not be created. Try copying the story text.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(
        `Breezze Recap ${year}\n${story.title}\n${story.value}\n${story.detail}\n${(story.lines || []).join("\n")}`,
      );
      setMessage("Story text copied.");
    } catch {
      setMessage("Clipboard access is unavailable on this device.");
    }
  }
  const categories = (Object.keys(s.receipts) as ReceiptKind[]).filter(
    (k) => s.receipts[k].length,
  );
  return (
    <section
      className="bz-recap"
      data-view={view}
      data-reduced={quiet || undefined}
      aria-label="Breezze Recap"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          if(view==="hub")onClose();
          else {setView("hub");setAuto(false);setProgress(0);}
          return;
        }
        if (
          (event.target as HTMLElement).closest(
            "input,select,textarea,button,summary",
          )
        )
          return;
        if (view !== "story") return;
        if (event.key === "ArrowRight") {
          event.preventDefault();
          event.stopPropagation();
          go(step + 1);
        }
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          event.stopPropagation();
          go(step - 1);
        }
        if (event.key === " ") {
          event.preventDefault();
          event.stopPropagation();
          setAuto((a) => !a);
        }
      }}
    >
      <header className="bz-recap-head">
        <button
          className="bz-recap-brand"
          type="button"
          onClick={() => {
            setView("hub");
            setAuto(false);
          }}
          aria-label="Recap hub"
        >
          <img src="/brand/breezze-logo-white.svg" alt="Breezze" />
          <span>RECAP</span>
        </button>
        <div>
          <label className="bz-recap-year">
            Year{" "}
            <select
              value={year}
              onChange={(e) => {
                setYear(Number(e.target.value));
                go(0);
                setPicked(null);
                setView("hub");
                setAuto(false);
              }}
            >
              {years.map((y) => (
                <option key={y}>{y}</option>
              ))}
            </select>
          </label>
          <button type="button" onClick={onClose} aria-label="Close Recap">
            ×
          </button>
        </div>
      </header>
      {!enabled || !s.seconds ? (
        <div className="bz-recap-empty">
          <span className="bz-recap-outline">{year}</span>
          <p className="bz-recap-kicker">YOUR STORY STARTS HERE</p>
          <h2>
            {enabled
              ? "Good music. Great memories."
              : "Your listening stays private."}
          </h2>
          <p>
            {enabled
              ? "Listen in Breezze and your year will take shape here. Recap starts with the listening this profile records; earlier plays cannot be reconstructed."
              : "Listening history is off. Turn it on in your profile to start your next chapter."}
          </p>
          <button
            type="button"
            className="bz-recap-primary"
            onClick={enabled ? onClose : onSettings}
          >
            {enabled ? "Find your next favorite" : "Open privacy settings"}
          </button>
        </div>
      ) : (
        <>
          {view === "hub" && (
            <>
              <div className="bz-recap-hero">
                <div className="bz-recap-orbits" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                </div>
                <span className="bz-recap-outline" aria-hidden="true">
                  {year}
                </span>
                <p className="bz-recap-kicker">
                  {year === current ? "YOUR YEAR SO FAR" : "YOUR YEAR IN SOUND"}
                </p>
                <h1>
                  Your year.
                  <br />
                  On repeat.
                </h1>
                <p>A soundtrack only you could make.</p>
                <button
                  className="bz-recap-primary"
                  type="button"
                  onClick={() => open()}
                >
                  Play your Recap <span aria-hidden="true">↗︎</span>
                </button>
                <span className="bz-recap-edition">
                  {stories.length} stories · Made from your listening
                </span>
              </div>
              <div className="bz-recap-stats">
                <div>
                  <strong>{minute(s.seconds)}</strong>
                  <span>minutes listened</span>
                </div>
                <div>
                  <strong>{s.unique}</strong>
                  <span>songs in your year</span>
                </div>
                <div>
                  <strong>{s.topArtists.length}</strong>
                  <span>artists on repeat</span>
                </div>
              </div>
              <div className="bz-recap-section-title">
                <h2>Your chapters</h2>
                <small>Jump into any moment</small>
              </div>
              <div className="bz-recap-chapters">
                {stories.map((item, i) => (
                  <button type="button" key={item.id} onClick={() => open(i)}>
                    <span>{String(i + 1).padStart(2, "0")}</span>
                    <strong>{item.title}</strong>
                    <small>
                      {item.id === "quiz"
                        ? "Take the quiz"
                        : item.id === "intro"
                          ? "Begin your story"
                          : item.value}
                    </small>
                  </button>
                ))}
              </div>
              {!!s.topTracks.length && (
                <div className="bz-recap-playlist">
                  <div className="bz-recap-collage">
                    {s.topTracks.slice(0, 4).map((r) => (
                      <ArtworkImage
                        key={r.track.id}
                        src={
                          r.track.artwork || "/brand/breezze-symbol-white.svg"
                        }
                        alt=""
                      />
                    ))}
                  </div>
                  <div>
                    <p className="bz-recap-kicker">THE SOUNDTRACK</p>
                    <h2>Your top {Math.min(100, s.topTracks.length)} songs</h2>
                    <p>
                      Keep this year close. Save your songs in ranked order.
                    </p>
                    <button
                      type="button"
                      className="bz-recap-primary"
                      onClick={save}
                    >
                      Save playlist
                    </button>
                  </div>
                </div>
              )}
              {!!categories.length && (
                <div className="bz-recap-section-title">
                  <h2>Listening receipts</h2>
                  <button type="button" onClick={() => receipts(categories[0])}>
                    See the details ↗︎
                  </button>
                </div>
              )}
              <RecapParty key={year} summary={s} onPlay={onPlay} />
              <details className="bz-recap-about">
                <summary>About your Recap & story availability</summary>
                <p>
                  Your Recap uses this profile’s recorded listening, from
                  January 1 through December 31. This year keeps growing. Songs
                  qualify after 30 seconds heard; seeking and buffering do not
                  count. Artist credit is split 70% to the primary artist and
                  30% among collaborators.
                </p>
                <p>
                  Album and genre stories use supplied metadata. Playlist
                  stories count listening started from a playlist. Podcast
                  stories need an identified show. Sound Status and Listening
                  Place are Breezze interpretations of these records.
                </p>
                <p>
                  Listening age and global fan percentiles need a comparison
                  population. Worldwide Audio Twin matching and online party
                  rooms need opted-in listeners and a social service. The
                  private Recap Party above compares cards your friends choose
                  to share. Creator messages require creator submissions.
                  Audiobook stories need audiobook support. These sections are
                  not fabricated when those sources are absent.
                </p>
                <p>
                  Time Machine appears when an earlier year has recorded
                  listening. Turning history off or clearing history removes
                  this profile’s Recap.
                </p>
              </details>
            </>
          )}
          {view === "story" && (
            <>
              <div className="bz-recap-story-toolbar">
                <button
                  type="button"
                  onClick={() => {
                    setView("hub");
                    setAuto(false);
                  }}
                >
                  ← All chapters
                </button>
                <span>
                  {String(step + 1).padStart(2, "0")} / {stories.length}
                </span>
                <button
                  type="button"
                  disabled={quiet}
                  onClick={() => setAuto((a) => !a)}
                  aria-label={auto ? "Pause stories" : "Auto-play stories"}
                >
                  {quiet ? "Manual playback" : auto ? "Pause" : "Auto-play"}
                </button>
              </div>
              <nav className="bz-recap-progress" aria-label="Recap chapters">
                {stories.map((item, i) => (
                  <button
                    type="button"
                    key={item.id}
                    aria-label={`Chapter ${i + 1}: ${item.title}`}
                    aria-current={step === i ? "step" : undefined}
                    onClick={() => go(i)}
                  >
                    <span
                      style={{
                        transform: `scaleX(${i < step ? 1 : i === step ? progress : 0})`,
                      }}
                    />
                  </button>
                ))}
              </nav>
              <article
                ref={article}
                key={`${year}-${story.id}`}
                tabIndex={0}
                className="bz-recap-story"
                data-story={story.id}
                onPointerDown={(e) => {
                  if ((e.target as HTMLElement).closest("button,input,select"))
                    return;
                  pointer.current = { x: e.clientX, y: e.clientY };
                  setHeld(true);
                }}
                onPointerUp={(e) => {
                  const start = pointer.current;
                  pointer.current = null;
                  setHeld(false);
                  if (
                    start &&
                    Math.abs(e.clientX - start.x) > 65 &&
                    Math.abs(e.clientY - start.y) < 80
                  )
                    go(step + (e.clientX < start.x ? 1 : -1));
                }}
                onPointerCancel={() => {
                  pointer.current = null;
                  setHeld(false);
                }}
                onPointerLeave={() => setHeld(false)}
              >
                <div className="bz-recap-story-copy">
                  <p className="bz-recap-kicker">BREEZZE RECAP / {year}</p>
                  <h2>{story.title}</h2>
                  <strong className="bz-recap-value">{story.value}</strong>
                  <p className="bz-recap-detail">{story.detail}</p>
                  {story.lines && (
                    <ul className="bz-recap-lines">
                      {story.lines.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  )}
                  {story.track && (
                    <button
                      type="button"
                      onClick={() => {
                        setAuto(false);
                        onPlay(story.track!);
                      }}
                    >
                      Play {story.track.title}
                    </button>
                  )}
                  {story.kind && (
                    <button
                      type="button"
                      className="bz-recap-receipts-link"
                      onClick={() => receipts(story.kind!)}
                    >
                      View listening receipts ↗︎
                    </button>
                  )}
                </div>
                {story.track && !story.kind && (
                  <div className="bz-recap-disc">
                    <ArtworkImage
                      src={
                        story.track.artwork || "/brand/breezze-symbol-white.svg"
                      }
                      alt={`Artwork for ${story.track.title}`}
                    />
                  </div>
                )}
                {story.id === "intro" && (
                  <div className="bz-recap-year-art" aria-hidden="true">
                    {String(year).slice(0, 2)}
                    <br />
                    {String(year).slice(2)}
                  </div>
                )}
                {story.kind && (
                  <ol className="bz-recap-ranking">
                    {s.receipts[story.kind].slice(0, 5).map((item, i) => (
                      <li key={item.id}>
                        <span>{String(i + 1).padStart(2, "0")}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setAuto(false);
                            onPlay(item.tracks[0]);
                          }}
                        >
                          <ArtworkImage
                            src={
                              item.artwork || "/brand/breezze-symbol-white.svg"
                            }
                            alt=""
                          />
                          <span>
                            <strong>{item.title}</strong>
                            <small>
                              {story.kind === "artists" ||
                              story.kind === "podcasts"
                                ? `${minute(item.seconds)} min`
                                : `${Math.round(item.plays * 10) / 10} credited plays`}
                            </small>
                          </span>
                          <span aria-hidden="true">↗︎</span>
                        </button>
                      </li>
                    ))}
                  </ol>
                )}
                {story.id === "quiz" && (
                  <div className="bz-recap-quiz">
                    {s.topTracks
                      .slice(0, 4)
                      .sort((a, b) =>
                        a.track.title.localeCompare(b.track.title),
                      )
                      .map((r) => (
                        <button
                          key={r.track.id}
                          type="button"
                          disabled={picked !== null}
                          data-answer={
                            picked
                              ? r.track.id === s.topTracks[0].track.id
                                ? "correct"
                                : "other"
                              : undefined
                          }
                          onClick={() => {
                            setPicked(r.track.id);
                            setProgress(0);
                          }}
                        >
                          {r.track.title}
                          <small>{r.track.artist}</small>
                        </button>
                      ))}
                    {picked && (
                      <p role="status">
                        {picked === s.topTracks[0].track.id
                          ? "You called it."
                          : "Plot twist."}{" "}
                        {s.topTracks[0].track.title} led your year with{" "}
                        {s.topTracks[0].plays} plays.
                      </p>
                    )}
                  </div>
                )}
                {story.id === "months" && (
                  <MonthChart values={s.months} label="Monthly listening" />
                )}
                {story.id === "sprint" && (
                  <div className="bz-recap-sprint">
                    <label>
                      Month{" "}
                      <select
                        value={sprintIndex}
                        onChange={(e) => {
                          setSprintMonth(Number(e.target.value));
                          setAuto(false);
                        }}
                      >
                        {availableMonths.map((i) => (
                          <option key={i} value={i}>
                            {monthNames[i]}
                          </option>
                        ))}
                      </select>
                    </label>
                    {s.artistSprint[sprintIndex].map((r, i) => (
                      <div key={r.name}>
                        <span>
                          {i + 1}. {r.name}
                        </span>
                        <strong>{minute(r.seconds)} min</strong>
                        <i
                          style={{
                            width: `${(r.seconds / s.artistSprint[sprintIndex][0].seconds) * 100}%`,
                          }}
                        />
                      </div>
                    ))}
                  </div>
                )}
                {story.id === "summary" && (
                  <button
                    type="button"
                    className="bz-recap-primary"
                    onClick={save}
                  >
                    Save your top songs
                  </button>
                )}
              </article>
              <div className="bz-recap-actions">
                <button
                  type="button"
                  disabled={step === 0}
                  onClick={() => go(step - 1)}
                >
                  ← Previous
                </button>
                <button
                  className="bz-recap-primary"
                  type="button"
                  disabled={busy}
                  onClick={() => void share(false)}
                >
                  Share this story ↗︎
                </button>
                <button
                  type="button"
                  onClick={() =>
                    step === stories.length - 1 ? go(0) : go(step + 1)
                  }
                >
                  {step === stories.length - 1 ? "Replay ↺" : "Next →"}
                </button>
              </div>
              <div className="bz-recap-export">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void share(true)}
                >
                  Download image
                </button>
                <button type="button" onClick={() => void copy()}>
                  Copy story text
                </button>
                <small>
                  Arrow keys to navigate · Hold to pause · Swipe on mobile
                </small>
              </div>
            </>
          )}
          {view === "receipts" && (
            <div className="bz-recap-receipts">
              <button type="button" onClick={() => setView("story")}>
                ← Back to story
              </button>
              <p className="bz-recap-kicker">THE DETAILS BEHIND YOUR YEAR</p>
              <h2>Listening receipts</h2>
              <div
                className="bz-recap-tabs"
                role="group"
                aria-label="Receipt category"
              >
                {categories.map((k) => (
                  <button
                    type="button"
                    key={k}
                    aria-pressed={receiptKind === k}
                    onClick={() => setReceiptKind(k)}
                  >
                    {k}
                  </button>
                ))}
              </div>
              <p>
                Your top 20 {receiptKind}. Open a receipt for your monthly
                breakdown.
              </p>
              {s.receipts[receiptKind].slice(0, 20).map((item) => (
                <Receipt key={item.id} item={item} onPlay={onPlay} />
              ))}
            </div>
          )}
          <p className="bz-recap-message" role="status" aria-live="polite">
            {message}
          </p>
          <footer className="bz-recap-foot">
            Based on this profile’s recorded listening.{" "}
            {year === current && "This year is still in progress."}{" "}
            {rows.length >= MAX_RECAP_ROWS &&
              "The record limit has been reached; earlier listening may be missing."}
          </footer>
        </>
      )}
    </section>
  );
}
