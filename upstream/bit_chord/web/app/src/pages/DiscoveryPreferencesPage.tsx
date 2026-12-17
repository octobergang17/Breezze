import { useState } from 'react';
import { useNavigate } from 'react-router';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { PageHeader } from '@/components/PageHeader';
import { PrefetchLink } from '@/components/PrefetchLink';
import {
  genres, moods, saveDiscoveryPreferences, useDiscoveryPreferences, useDiscoveryProfile, type Selection,
} from '@/data/music/discoveryPreferences';
import { AccountButton } from '@/shell/AccountButton';
import { settingsUi } from './settingsStyles';

const empty: Selection = { genre: '', mood: '' };
const genreButton = 'min-h-10 rounded-pill bg-quaternary px-3 type-body text-primary aria-pressed:bg-key-bg aria-pressed:text-white';

function DiscoveryForm({ scope, initial, welcome = false }: { scope: string; initial: Selection; welcome?: boolean }) {
  const [selection, setSelection] = useState(initial);
  const [genreFilter, setGenreFilter] = useState('');
  const [result, setResult] = useState<'saved' | 'stale' | null>(null);
  const filteredGenres = genres.filter((genre) => genre.toLowerCase().includes(genreFilter.trim().toLowerCase()));

  function save(value: Selection) {
    setResult(saveDiscoveryPreferences(scope, value) ? 'saved' : 'stale');
  }

  return (
    <form className="space-y-6" onSubmit={(event) => {
      event.preventDefault();
      save(selection);
    }}>
      <fieldset className="space-y-3">
        <legend className="type-title-3-emphasized">Choose a genre</legend>
        <input
          className={`${settingsUi.inputWide} w-full`}
          type="search"
          aria-label="Find a genre"
          placeholder="Find a genre"
          value={genreFilter}
          onChange={(event) => setGenreFilter(event.currentTarget.value)}
          onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }}
        />
        {filteredGenres.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {filteredGenres.map((genre) => (
              <button
                key={genre}
                type="button"
                className={genreButton}
                aria-pressed={selection.genre === genre}
                onClick={() => setSelection({ ...selection, genre: selection.genre === genre ? '' : genre })}
              >
                {genre}
              </button>
            ))}
          </div>
        ) : <p className="type-callout text-secondary">No matching genres</p>}
      </fieldset>
      <label className="flex items-center justify-between gap-3">
        <span className="type-title-3-emphasized">What’s your mood?</span>
        <select
          className={settingsUi.inputWide}
          value={selection.mood}
          onChange={(event) => setSelection({ ...selection, mood: event.currentTarget.value as Selection['mood'] })}
        >
          <option value="">Any mood</option>
          {Object.keys(moods).map((mood) => <option key={mood}>{mood}</option>)}
        </select>
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className={settingsUi.primaryButton}>{welcome ? 'Continue to Home' : 'Save preferences'}</button>
        {welcome && <button type="button" className={settingsUi.secondaryButton} onClick={() => save(empty)}>Skip for now</button>}
      </div>
      {result === 'stale' && <p role="alert">The listening profile changed. Try saving again.</p>}
      {result === 'saved' && !welcome && <p role="status">Discovery preferences saved.</p>}
    </form>
  );
}

export function DiscoveryWelcome({ scope }: { scope: string }) {
  return (
    <section className="mx-(--body-gutter) pt-8">
      <div className="mx-auto max-w-[480px] space-y-6">
        <div className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-[12px] bg-black">
            <img src="/breezze-symbol-white.svg" alt="" width="12" height="20" />
          </span>
          <h1 className="type-header-emphasized">Welcome to Breezze</h1>
        </div>
        <p className="type-body text-secondary">
          Choose what you like to hear and Breezze will use it to suggest searches on Home. Your choices stay in this browser.
        </p>
        <AccountButton />
        <DiscoveryForm scope={scope} initial={empty} welcome />
        <div className="flex flex-wrap gap-x-4 gap-y-2 type-callout text-key">
          <PrefetchLink to="/settings/account">Account and privacy settings</PrefetchLink>
          <PrefetchLink to="/offline">Open offline media</PrefetchLink>
        </div>
      </div>
    </section>
  );
}

function EditableDiscovery({ scope, name }: { scope: string; name: string }) {
  const preferences = useDiscoveryPreferences(scope);
  const [confirm, setConfirm] = useState(false);
  const [status, setStatus] = useState('');
  const navigate = useNavigate();

  return (
    <>
      <p className="mb-6 type-body text-secondary">These choices personalize Home for {name} in this browser.</p>
      <DiscoveryForm scope={scope} initial={preferences?.status === 'complete' ? preferences.selection : empty} />
      <button type="button" className={`${settingsUi.secondaryButton} mt-6`} onClick={() => setConfirm(true)}>
        Restart discovery setup
      </button>
      {status && <p role="alert">{status}</p>}
      {confirm && (
        <ConfirmDialog
          title="Restart discovery setup?"
          confirmLabel="Restart setup"
          onCancel={() => setConfirm(false)}
          onConfirm={() => {
            setConfirm(false);
            if (saveDiscoveryPreferences(scope, null)) void navigate('/home');
            else setStatus('The listening profile changed. Reopen Discovery preferences to try again.');
          }}
        >
          This clears the genre and mood for {name}. Your account, playlists, listening history, and downloads are kept.
        </ConfirmDialog>
      )}
    </>
  );
}

export default function DiscoveryPreferencesPage() {
  const profile = useDiscoveryProfile();
  return (
    <div className={settingsUi.centered}>
      <PageHeader title="Discovery preferences" back fallback="/settings" />
      <div className={settingsUi.body}>
        {profile === null ? <p role="status">Loading listening profile…</p> : <EditableDiscovery key={profile.scope} {...profile} />}
      </div>
    </div>
  );
}
