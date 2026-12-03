import { useMemo, useState } from "react";
import type { RecapSummary } from "../domain/recap";
import type { LibraryTrack } from "../domain/localLibrary";
import {
  comparePartyCards,
  makePartyCard,
  parsePartyCard,
  partyAwards,
  type PartyCard,
} from "../domain/recapParty";
import { downloadRecap } from "./recapShare";
export function RecapParty({
  summary,
  onPlay,
}: {
  summary: RecapSummary;
  onPlay: (track: LibraryTrack) => void;
}) {
  const [name, setName] = useState(""),
    [cards, setCards] = useState<PartyCard[]>([]),
    [message, setMessage] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const own = useMemo(
    () =>
      summary.topTracks.length
        ? makePartyCard(summary, name.trim() || "You")
        : null,
    [summary, name],
  );
  const matches = useMemo(
    () =>
      own
        ? cards
            .map((card) => comparePartyCards(own, card))
            .sort((a, b) => b.score - a.score)
        : [],
    [own, cards],
  );
  async function add(files: FileList | null) {
    if (!files) return;
    const imported: PartyCard[] = [];
    try {
      if (cards.length + files.length > 7)
        throw new Error("A party can include you and up to seven friends.");
      for (const file of Array.from(files)) {
        if (file.size > 24000)
          throw new Error("This file is too large to be a party card.");
        imported.push(parsePartyCard(await file.text(), summary.year));
      }
      setCards((previous) =>
        [...previous, ...imported].filter(
          (r, i, all) =>
            all.findIndex(
              (c) => c.name === r.name && c.createdAt === r.createdAt,
            ) === i,
        ),
      );
      setAnswer(null);
      setMessage("Party cards added. Comparisons stay on this device.");
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not read that card.",
      );
    }
  }
  function exportCard() {
    try {
      const card = makePartyCard(summary, name);
      downloadRecap(
        new Blob([JSON.stringify(card)], { type: "application/json" }),
        `Breezze-Recap-${summary.year}-party.json`,
      );
      setMessage(
        "Your party card is ready. Share it with friends yourself; it includes your nickname, totals, and top 20 songs and artists.",
      );
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not export your card.",
      );
    }
  }
  const all = own ? [own, ...cards] : cards;
  const leader = [...all].sort((a, b) => b.minutes - a.minutes)[0];
  return (
    <section className="bz-recap-party" aria-label="Recap Party">
      <p className="bz-recap-kicker">BETTER TOGETHER</p>
      <h2>Bring your year to the party.</h2>
      <p>
        Compare with friends using private party cards. Export yours, exchange
        cards, then open them together here. No listening data is published.
      </p>
      {!own ? (
        <p>Record a qualifying song to make your first party card.</p>
      ) : (
        <>
          <label>
            Party nickname{" "}
            <input
              value={name}
              maxLength={40}
              placeholder="Choose a nickname"
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <p className="bz-recap-party-consent">
            Your card contains this nickname, listening totals, and your top 20
            songs and artists. It can be imported for 24 hours; a downloaded
            file remains with whoever you share it with.
          </p>
          <div className="bz-recap-party-controls">
            <button type="button" onClick={exportCard}>
              Export my party card
            </button>
            <label className="bz-recap-file">
              Add friends’ cards
              <input
                type="file"
                accept=".json,application/json"
                multiple
                onChange={(e) => {
                  void add(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
            {cards.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setCards([]);
                  setAnswer(null);
                  setMessage("Party cleared from this screen.");
                }}
              >
                Clear party
              </button>
            )}
          </div>
          {cards.length > 0 && (
            <div className="bz-recap-party-results">
              <h3>Your closest match</h3>
              <p>
                {matches[0].name} · {matches[0].score}% overlap in shared top
                lists
              </p>
              <small>
                60% artist overlap + 40% song overlap. These are shared
                summaries, not global listener rankings.
              </small>
              {matches[0].commonArtists.length > 0 && (
                <p>
                  Both on repeat:{" "}
                  {matches[0].commonArtists.slice(0, 3).join(", ")}
                </p>
              )}
              {matches[0].gift && (
                <button
                  type="button"
                  onClick={() => onPlay({ ...matches[0].gift!, artwork: null })}
                >
                  Discover {matches[0].gift.title} from {matches[0].name}
                </button>
              )}
              <h3>Your group, in three awards</h3>
              {partyAwards(all).map((award) => (
                <p key={award.title}>
                  <strong>{award.title}</strong> · {award.winners.join(" & ")}
                </p>
              ))}
              <h3>Pop quiz: who listened the most?</h3>
              <div className="bz-recap-party-controls">
                {all.map((card, i) => (
                  <button
                    key={i}
                    type="button"
                    disabled={!!answer}
                    onClick={() => setAnswer(card.name)}
                  >
                    {card.name}
                  </button>
                ))}
              </div>
              {answer && (
                <p role="status">
                  {all
                    .filter((c) => c.minutes === leader.minutes)
                    .map((c) => c.name)
                    .join(" & ")}{" "}
                  led with {leader.minutes.toLocaleString()} recorded minutes.
                </p>
              )}
            </div>
          )}
        </>
      )}
      <p role="status">{message}</p>
    </section>
  );
}
