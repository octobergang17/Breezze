# Search result paging

The YouTube Music search and open Archive catalog endpoints keep their original
array response when neither paging parameter is present. Add `page=1&pageSize=12`
to opt into `{results, page, pageSize, nextPage}`. A null next page ends the
current result window. The default page is 1 and the default page size is 12;
the API rejects pages outside 1–50 and sizes outside 1–24. Keep the same search,
category/rights filter, and page size across page requests.

YouTube Music discovery pages the provider's returned window (at most 60
results). It does not promise access to every upstream continuation. Subsequent
pages reuse a bounded, 90-second, instance-local snapshot keyed by a
process-private digest. The gateway does not persist or log search terms and
does not put search pages into the shared discovery cache. Another replica or
expired window can refresh the provider results, so clients should also
deduplicate IDs when appending. Artist overview and release navigation reuse
the public artist metadata to avoid calling the provider again for a browse
pointer. Identical provider discography pointers also share one lookup.

Archive requests its actual numbered pages and page size upstream. Every
returned item's license and identifier are still checked before displaying it;
a page may contain fewer results than requested or even be empty while still
providing a next page. This is metadata only and does not change playback
validation or store audio.
