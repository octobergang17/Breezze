# Catalog and playback providers

Search returns a provider-owned recording ID and metadata, never a playback guarantee. On Play, the app resolves that ID through a built-in provider, builds compatible transport candidates, then mounts the in-app audio/video player. Only the player’s events confirm playback.

| Provider | Catalog | Playback |
| --- | --- | --- |
| YouTube Music | Existing gateway search | Audio uses permitted sources already configured; video remains a visible embed. Recovery advances from primary through catalog-only and the exact open-audio lookup, as applicable. |
| Internet Archive | Existing open catalog search | Resolve the same Archive ID and revalidate the license; audio only. Never fall through to a different recording. |
| Device library | Current profile's local library | Read the exact local file within the profile. It never goes to a remote provider. |

The builder is in `src/domain/musicProviderRouter.ts`; the built-in provider wiring is in `src/api/musicProviders.ts`. The selected provider need not be the same as the last search filter: playback is keyed by the selected track's ID. A newer selection or a profile change cancels pending stream resolution. Compatible variants are tried before advancing through provider-specific recovery. Transport descriptors are not persisted as reusable credentials.

The design uses BitChord's separation of catalog and stream lookup and Liner's separation of stream resolution and playback. Breezze does not execute third-party modules, reuse another client's credentials or services, or introduce any new upstream in this change.

To add a provider, add its namespaced IDs, typed search/resolve implementation, capability and rights checks, and browser/device acceptance. Do not label a catalog match or a returned stream URL as verified playback. Open Archive search currently returns item-level metadata; track-level album enumeration remains separate work.
