# Real-audio native Spine acceptance

The checked-in Incompetech module offers one specifically reviewed Creative Commons BY 4.0 recording. The track is Kevin MacLeod's *Monkeys Spinning Monkeys*, ISRC USUAN1400011. It resolves the publisher's own MP3 from the existing approved recording list, not YouTube, a synthetic test tone, or a commercial provider bypass.

Sources: https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1400011 and https://commons.wikimedia.org/wiki/File:Kevin_MacLeod_~_Monkeys_Spinning_Monkeys.ogg (independent documented duration approximately 125 seconds). Attribution and license are returned by the existing gateway.

The live workflow configures the local reviewed module in an isolated gateway, enables dual-only audio mode, and uses the existing real-browser natural-end acceptance script. It does not change Railway, install external modules, store media or claim broad commercial coverage. No mocked audio response is used. A successful run is evidence for this single recording and browser, not physical speakers, all devices, two live services or a comprehensive catalog. The configured module is intentionally not enabled by default.

The live acceptance matrix runs Chromium, Firefox and WebKit independently. Each must decode the full publisher recording and reach its natural end at normal speed. Desktop browser-engine tests are not proof of physical iOS, Android or packaged desktop playback.
