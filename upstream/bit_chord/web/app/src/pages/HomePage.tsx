import { useEffect, useRef } from 'react';
import { PageHeader } from '@/components/PageHeader';
import { PrefetchLink } from '@/components/PrefetchLink';
import { Shelves, TrackShelf } from '@/components/music/ShelfView';
import { LoadError, LoadMoreError, NeedsExtension } from '@/components/music/States';
import { useHome, useLibrary, useYouTubeReady } from '@/data/music/queries';
import type { Track } from '@/data/music/types';
import { HomeSkeleton } from '@/skeletons/PageSkeletons';
import { ShelfSkeleton } from '@/skeletons/ShelfSkeleton';
import { moods, useDiscoveryPreferences, useDiscoveryProfile, useHasVisitedBreezze, type Selection } from '@/data/music/discoveryPreferences';
import { DiscoveryWelcome } from './DiscoveryPreferencesPage';

const RECENT_TITLE = 'Recently Played';
const RECENT_LIMIT = 20;
const RECENT_SOURCE = { title: RECENT_TITLE, type: 'home' as const };

/**
 * The account's listening history, newest first, one row per song
 * (YtMusicRepository.recentlyPlayed): the first 20, signed in only. The same
 * query as Library's Recently Played, so either page warms the other.
 */
function useRecentlyPlayed(): Track[] {
  const history = useLibrary('recent');
  const first = history.data?.pages[0]?.data.tracks ?? [];
  const seen = new Set<string>();
  return first.filter((t) => !seen.has(t.videoId) && seen.add(t.videoId)).slice(0, RECENT_LIMIT);
}

export default function HomePage() {
  const scope = useDiscoveryProfile()?.scope ?? null;
  const preferences = useDiscoveryPreferences(scope);
  const visited = useHasVisitedBreezze();
  if (scope === null && !visited) return <HomeSkeleton />;
  if (scope && (preferences?.status === 'restart' || (!preferences && !visited))) {
    return <DiscoveryWelcome key={scope} scope={scope} />;
  }
  return <HomeFeed selection={preferences?.status === 'complete' ? preferences.selection : undefined} />;
}

function DiscoveryLinks({ selection }: { selection?: Selection }) {
  if (!selection?.genre && !selection?.mood) return null;
  const { genre, mood } = selection;
  const query = [genre, mood && moods[mood]].filter(Boolean).join(' ');
  return (
    <section aria-label="Discover from your preferences" className="mx-(--body-gutter) my-5 flex flex-wrap items-center gap-x-4 gap-y-2">
      <PrefetchLink to={`/search?q=${encodeURIComponent(query)}`} className="rounded-pill bg-quaternary px-4 py-2 type-body-emphasized text-primary">
        Explore {[genre, mood].filter(Boolean).join(' · ')}
      </PrefetchLink>
      <PrefetchLink to="/settings/discovery" className="type-callout text-key">Edit discovery preferences</PrefetchLink>
    </section>
  );
}

/** YouTube Music's home feed, as Apple's Home: shelf after shelf, more as you scroll. */
function HomeFeed({ selection }: { selection?: Selection }) {
  const { missing } = useYouTubeReady();
  const home = useHome();
  const recent = useRecentlyPlayed();
  const sentinel = useRef<HTMLDivElement>(null);

  // Loads the next shelves before the bottom comes into view; after a failed
  // page it waits for Try Again rather than retrying on every scroll.
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !home.hasNextPage || home.isFetchNextPageError) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting && !home.isFetchingNextPage) void home.fetchNextPage();
      },
      { root: document.getElementById('scrollable-page'), rootMargin: '600px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [home.hasNextPage, home.isFetchingNextPage, home.isFetchNextPageError, home.fetchNextPage]);

  if (missing) {
    return (
      <>
        <PageHeader title="Home" />
        <DiscoveryLinks selection={selection} />
        <NeedsExtension />
      </>
    );
  }
  // Only a failed first page replaces the feed; a later one is shown under it.
  if (home.isError && !home.data) {
    return (
      <>
        <PageHeader title="Home" />
        <DiscoveryLinks selection={selection} />
        <LoadError error={home.error} onRetry={() => void home.refetch()} />
      </>
    );
  }
  if (!home.data) return <HomeSkeleton />;

  // YouTube's feed can carry its own, older Recently Played; the history wins, as on the phone.
  const shelves = home.data.pages
    .flatMap((page) => page.data)
    .filter((shelf) => !(recent.length > 0 && shelf.title.trim().toLowerCase() === RECENT_TITLE.toLowerCase()));
  return (
    <>
      <PageHeader title="Home" />
      <DiscoveryLinks selection={selection} />
      {recent.length > 0 && <TrackShelf title={RECENT_TITLE} to="/library/recent" tracks={recent} source={RECENT_SOURCE} />}
      <Shelves shelves={shelves} />
      <div ref={sentinel} />
      {home.isFetchingNextPage && <ShelfSkeleton kind="square" />}
      {home.isFetchNextPageError && <LoadMoreError onRetry={() => void home.fetchNextPage()} />}
    </>
  );
}
