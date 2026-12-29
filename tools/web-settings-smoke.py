"""Browser acceptance for the compiled Breezze web fallback, without live provider access."""
import json
import os
from pathlib import Path
import re
from tempfile import TemporaryDirectory
import time
from urllib.parse import urlencode
from urllib.request import urlopen
from urllib.error import URLError
from uuid import UUID

from playwright.sync_api import sync_playwright, expect

BASE = os.environ.get("BREEZZE_TEST_WEB_ORIGIN", "http://127.0.0.1:4173").rstrip("/")
PRESENCE = os.environ.get("BREEZZE_TEST_PRESENCE_URL", "http://127.0.0.1:8787/api/presence")


def check_presence_consent(browser, legacy_id=None):
    context = browser.new_context(service_workers="block")
    try:
        if legacy_id:
            context.add_init_script(f"localStorage.setItem('breezze:presence-id', {json.dumps(legacy_id)})")
        else:
            # A renderer can miss another renderer's write even after acquiring its Web Lock.
            # Keep each document's view stale until it writes the legacy mirror itself.
            context.add_init_script("""(() => {
                const key = 'breezze:presence-id';
                const get = Storage.prototype.getItem;
                const set = Storage.prototype.setItem;
                let written = false;
                Storage.prototype.getItem = function (name) {
                    return name === key && !written ? null : get.call(this, name);
                };
                Storage.prototype.setItem = function (name, value) {
                    set.call(this, name, value);
                    if (name === key) written = true;
                };
                window.readStoredPresenceId = () => get.call(localStorage, key);
            })()""")
        requests = []
        options = {
            "access-control-allow-origin": BASE,
            "access-control-allow-methods": "POST",
            "access-control-allow-headers": "content-type",
        }

        def presence_response(route):
            if route.request.method == "OPTIONS":
                route.fulfill(status=204, headers=options)
            else:
                requests.append(route.request.post_data_json)
                route.fulfill(json={"intervalSec": 300}, headers=options)

        context.route("**/*", lambda route: route.continue_() if route.request.url.startswith(BASE + "/") else route.abort())
        context.route(PRESENCE, presence_response)
        first = context.new_page()
        second = context.new_page()
        for page in (first, second):
            page.goto(BASE + "/settings/account", wait_until="domcontentloaded")

        def consent(page):
            return page.get_by_role("checkbox", name="Share anonymous online presence", exact=False)

        def presence_event(open_, session_id=None):
            def matches(response):
                return (response.url == PRESENCE and response.request.method == "POST"
                        and response.request.post_data_json["open"] is open_
                        and (session_id is None or response.request.post_data_json["sessionId"] == session_id))
            return matches

        presence_open = presence_event(True)

        expect(consent(first)).not_to_be_checked()
        expect(consent(second)).not_to_be_checked()
        assert not requests
        read_stored_id = "window.readStoredPresenceId?.() ?? localStorage.getItem('breezze:presence-id')"
        assert first.evaluate(read_stored_id) == legacy_id

        with first.expect_response(presence_open, timeout=10000) as first_open, \
                second.expect_response(presence_open, timeout=10000) as second_open:
            consent(first).press("Space")
            expect(consent(second)).to_be_checked()
        document_id = first_open.value.request.post_data_json["id"]
        assert UUID(document_id).version == 4
        if legacy_id:
            assert document_id == legacy_id
        def checked_open(event):
            payload = event.value.request.post_data_json
            assert payload == {"id": document_id, "platform": "browser", "open": True,
                               "sessionId": payload["sessionId"]}, requests
            assert UUID(payload["sessionId"]).version == 4
            return payload

        first_open_payload = checked_open(first_open)
        second_open_payload = checked_open(second_open)

        with second.expect_response(presence_open, timeout=10000) as reloaded_open:
            second.reload(wait_until="domcontentloaded")
        expect(consent(second)).to_be_checked()
        reloaded_open_payload = checked_open(reloaded_open)
        assert len({payload["sessionId"] for payload in
                    (first_open_payload, second_open_payload, reloaded_open_payload)}) == 3

        with first.expect_response(presence_event(False, first_open_payload["sessionId"]), timeout=10000) as first_close, \
                second.expect_response(presence_event(False, reloaded_open_payload["sessionId"]), timeout=10000) as second_close:
            consent(second).press("Space")
        expect(consent(first)).not_to_be_checked()
        expect(consent(second)).not_to_be_checked()
        assert first_close.value.request.post_data_json == {**first_open_payload, "open": False}
        assert second_close.value.request.post_data_json == {**reloaded_open_payload, "open": False}
        opens_before_reload = sum(request["open"] for request in requests)
        first.reload(wait_until="domcontentloaded")
        expect(consent(first)).not_to_be_checked()
        assert first.evaluate(read_stored_id) == document_id
        assert sum(request["open"] for request in requests) == opens_before_reload
        assert {request["id"] for request in requests} == {document_id}, requests
    finally:
        context.close()


def check_custom_party_invite(browser):
    context = browser.new_context(service_workers="block")
    try:
        contacted = []
        backend = "https://rooms.example"

        def route_request(route):
            url = route.request.url
            if url.startswith(BASE + "/"):
                route.continue_()
            elif url.startswith(backend + "/"):
                contacted.append(url)
                route.fulfill(
                    status=204 if route.request.method == "OPTIONS" else 200,
                    json=None if route.request.method == "OPTIONS" else {
                        "code": "AB12CD", "hostName": "Invite test host", "memberCount": 1,
                        "maxMembers": 5, "isFull": False, "members": [],
                    },
                    headers={
                        "access-control-allow-origin": BASE,
                        "access-control-allow-methods": "GET",
                        "access-control-allow-headers": "content-type",
                    },
                )
            else:
                route.abort()

        context.route("**/*", route_request)
        page = context.new_page()
        query = urlencode({"server": backend})
        page.goto(f"{BASE}/invite/AB12CD?{query}", wait_until="domcontentloaded")
        confirmation = page.get_by_role("button", name="Continue to party")
        expect(confirmation).to_be_visible()
        expect(page.get_by_text(backend, exact=True)).to_be_visible()
        assert not contacted, "a custom server was contacted before consent"
        confirmation.click()
        expect(page.get_by_text("Invite test host’s party", exact=False)).to_be_visible()
        assert contacted and set(contacted) == {f"{backend}/api/parties/AB12CD/preview"}
        expect(page.get_by_role("button", name="Tap to Join")).to_be_disabled()

        query = urlencode({"server": "http://rooms.example"})
        page.goto(f"{BASE}/invite/AB12CD?{query}", wait_until="domcontentloaded")
        expect(page.get_by_role("alert").get_by_text("This invitation contains an invalid party server.", exact=False)).to_be_visible()
        assert set(contacted) == {f"{backend}/api/parties/AB12CD/preview"}
    finally:
        context.close()


def check_offline_transport(page, kind):
    """Exercise the actual element, including decoded audio and independent video frames."""
    media = page.locator(f'{kind}[aria-label="Offline {kind} player"]')
    media.evaluate("""element => {
        element.pause();
        element.currentTime = 1;
    }""")
    page.wait_for_function("""kind => {
        const media = document.querySelector(kind + '[aria-label^="Offline"]');
        return media.paused && !media.seeking && Math.abs(media.currentTime - 1) < 0.15;
    }""", arg=kind, timeout=5000)
    media.evaluate("""async element => {
        const context = new AudioContext();
        const analyser = context.createAnalyser();
        context.createMediaElementSource(element).connect(analyser).connect(context.destination);
        await context.resume();
        const samples = new Float32Array(analyser.fftSize);
        const canvas = document.createElement('canvas');
        canvas.width = 40;
        canvas.height = 30;
        const pixels = canvas.getContext('2d', {willReadFrequently: true});
        let sound = false;
        const frames = new Set();
        const sample = () => {
            analyser.getFloatTimeDomainData(samples);
            if (samples.some(x => Math.abs(x) > 0.01)) sound = true;
            if (element.videoWidth && !element.seeking) {
                pixels.drawImage(element, 0, 0, canvas.width, canvas.height);
                frames.add(canvas.toDataURL());
            }
        };
        const poll = setInterval(sample, 50);
        try {
            await element.play();
            await new Promise((resolve, reject) => {
                const timeout = setTimeout(() => reject(new Error('Playback did not end')), 12000);
                element.addEventListener('ended', () => { clearTimeout(timeout); resolve(); }, {once: true});
            });
            if (!sound) throw new Error('No non-silent decoded audio');
            if (element.tagName === 'VIDEO' && frames.size < 3) throw new Error('No moving frames');
            if (element.error || Math.abs(element.duration - element.currentTime) > 0.2)
                throw new Error('Media stopped before completion');
        } finally {
            clearInterval(poll);
            await context.close();
        }
    }""")
    print(f"Chromium: offline {kind} pause, seek, resume, decoded sound and completion passed")


for attempt in range(60):
    try:
        with urlopen(BASE, timeout=2) as response:
            if response.status == 200:
                break
    except (URLError, TimeoutError):
        time.sleep(1)
else:
    raise RuntimeError("Built application did not start")

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    check_presence_consent(browser)
    check_presence_consent(browser, "93ee206d-6292-4657-bda6-292faf215bf0")
    print("Chromium: Breezze presence is opt-in, persists, and revokes across tabs")
    # Vary only the companion's advertised capability. No catalog or media
    # responses are simulated and third-party requests stay disabled.
    for capabilities, path, message in [
        ([], "/search?q=catalog", "Install or update the Breezze extension to browse this catalog."),
        (["yt"], "/extension", "Catalog connected"),
    ]:
        catalog_context = browser.new_context(service_workers="block")
        catalog_context.route("**/*", lambda route: route.continue_() if route.request.url.startswith(BASE + "/") else route.abort())
        catalog_context.add_init_script(f"""(() => {{
            const chrome = window.chrome ??= {{}};
            Object.defineProperty(chrome, 'runtime', {{value: {{
                sendMessage(_extension, request, reply) {{
                    if (request.method !== 'ping') return;
                    reply({{
                        channel: 'bitchord-bridge', protocol: 1, direction: 'to-page',
                        id: request.id, ok: true,
                        result: {{version: '0.0.0', protocol: 1, browser: 'chromium', capabilities: {json.dumps(capabilities)}}}
                    }});
                }},
            }}}});
        }})()""")
        catalog_page = catalog_context.new_page()
        catalog_page.goto(BASE + path, wait_until="domcontentloaded")
        expect(catalog_page.get_by_text(message, exact=True)).to_be_visible()
        expect(catalog_page.get_by_text("Playback ready", exact=False)).to_have_count(0)
        catalog_context.close()
    print("Chromium: catalog connection and missing capability report accurate availability")

    launch_context = browser.new_context(viewport={"width": 390, "height": 844}, service_workers="block")
    launch_context.add_init_script("""(() => {
        localStorage.setItem('bitchord:theme', 'light');
        const animate = Element.prototype.animate;
        Element.prototype.animate = function (frames, options) {
            if (this.id === 'breezze-launch') {
                window.breezzeLaunchFade = {
                    duration: options.duration,
                    destinationMounted: [...document.querySelectorAll('#root main h1')]
                        .some(heading => heading.textContent === 'Home'),
                };
            }
            return animate.call(this, frames, options);
        };
    })()""")
    launch_context.route("**/*", lambda route: route.continue_() if route.request.url.startswith(BASE + "/") else route.abort())
    entry_script = re.compile(r"/assets/index-[^/]+\.js$")
    held_modules = []
    launch_context.route(entry_script, lambda route: held_modules.append(route))
    launch_page = launch_context.new_page()
    launch_page.goto(BASE, wait_until="commit")
    launch = launch_page.locator("#breezze-launch")
    expect(launch).to_have_css("background-color", "rgb(0, 0, 0)")
    assert launch_page.locator("html").evaluate("el => getComputedStyle(el).backgroundColor") == "rgb(0, 0, 0)"
    mark = launch.locator("img")
    expect(mark).to_have_attribute("src", "/breezze-symbol-white.svg")
    expect(mark).to_have_css("animation-duration", "0.18s")
    launch_page.wait_for_function("document.querySelector('#breezze-launch img')?.naturalWidth === 222")
    expect(mark).to_have_css("opacity", "1")
    for width, height, mark_width in [(390, 844, 72), (1280, 800, 88)]:
        launch_page.set_viewport_size({"width": width, "height": height})
        box = mark.bounding_box()
        assert abs(box['width'] - mark_width) < 1
        assert abs(box['x'] + box['width'] / 2 - width / 2) < 1
        assert abs(box['y'] + box['height'] / 2 - height / 2) < 1
        assert abs(box['width'] / box['height'] - 222 / 363) < 0.01
        if output := os.environ.get("BREEZZE_LAUNCH_SCREENSHOT_DIR"):
            launch.screenshot(path=Path(output) / f"web-cold-start-{width}.png")
    expect(launch.get_by_role("link", name="Retry")).to_be_hidden()
    assert len(held_modules) == 1
    held_modules.pop().continue_()
    expect(launch_page.get_by_role("heading", name="Home", exact=True)).to_be_visible(timeout=30000)
    expect(launch).to_have_count(0)
    assert launch_page.evaluate("window.breezzeLaunchFade") == {"duration": 160, "destinationMounted": True}
    manifest = launch_context.new_cdp_session(launch_page).send("Page.getAppManifest")
    assert not manifest["errors"], manifest["errors"]
    identity = json.loads(manifest["data"])
    assert identity["id"] == identity["start_url"] == identity["scope"] == "/"
    assert identity["name"] == identity["short_name"] == "Breezze"
    assert identity["display"] == "standalone"
    assert identity["background_color"] == identity["theme_color"] == "#000000"
    icon = launch_page.request.get(BASE + identity["icons"][0]["src"])
    assert icon.ok and icon.body() == (Path(__file__).resolve().parents[1] / "public/brand/breezze-app-icon-1024.png").read_bytes()

    launch_page.emulate_media(reduced_motion="reduce")
    launch_page.goto(BASE + "/settings", wait_until="commit")
    expect(mark).to_have_css("animation-name", "none")
    expect(mark).to_have_css("opacity", "1")
    launch_page.wait_for_function("document.querySelector('#breezze-launch img')?.naturalWidth === 222")
    assert len(held_modules) == 1
    held_modules.pop().continue_()
    expect(launch_page.get_by_role("heading", name="Settings", exact=True)).to_be_visible(timeout=30000)
    expect(launch).to_have_count(0)
    assert launch_page.evaluate("window.breezzeLaunchFade === undefined")

    launch_page.clock.install()
    launch_page.goto(BASE, wait_until="commit")
    expect(mark).to_be_visible()
    # A stalled module must offer retry even before a network error arrives.
    launch_page.clock.fast_forward(30000)
    expect(launch.get_by_role("alert").get_by_text("Breezze is taking longer than expected.", exact=True)).to_be_visible()
    expect(launch.get_by_role("link", name="Retry")).to_be_visible()
    held_modules.pop().abort()
    expect(launch.get_by_role("alert").get_by_text("Breezze couldn’t start.", exact=True)).to_be_visible()
    launch_context.unroute(entry_script)
    launch.get_by_role("link", name="Retry").click()
    expect(launch_page.get_by_role("heading", name="Home", exact=True)).to_be_visible(timeout=30000)
    expect(launch).to_have_count(0)
    expect(launch_page.locator("html")).to_have_attribute("data-theme", "light")

    # The shell can mount before the lazy destination is ready. A failing
    # destination still uses startup recovery and retries the complete URL.
    account_chunk = re.compile(r"/assets/AccountSettingsPage-[^/]+\.js$")
    launch_context.route(account_chunk, lambda route: held_modules.append(route))
    deep_link = BASE + "/settings/account?from=cold-start#account"
    with launch_page.expect_request(account_chunk):
        launch_page.goto(deep_link, wait_until="domcontentloaded")
    expect(launch_page.locator("#root main")).to_have_count(1)
    assert len(held_modules) == 1
    assert launch_page.locator("#root").evaluate("root => root.inert")
    expect(launch).to_be_visible()
    assert not launch_page.evaluate("performance.getEntriesByName('breezze:app-ready').length")
    launch_page.clock.fast_forward(30000)
    expect(launch.get_by_role("alert").get_by_text("Breezze is taking longer than expected.", exact=True)).to_be_visible()
    held_modules.pop().abort()
    expect(launch.get_by_role("alert").get_by_text("Breezze couldn’t start.", exact=True)).to_be_visible()
    launch_context.unroute(account_chunk)
    launch.get_by_role("link", name="Retry").click()
    expect(launch_page.get_by_role("heading", name="Account & Integrations", exact=True)).to_be_visible(timeout=30000)
    expect(launch_page).to_have_url(deep_link)
    expect(launch).to_have_count(0)
    launch_context.close()
    print("Chromium: Breezze OLED launch, reduced motion, theme handoff, and deep-link recovery passed")

    context = browser.new_context(viewport={"width": 1280, "height": 800})
    # Settings are local; no credentials, third-party calls, or licensed streams are needed.
    context.route("**/*", lambda route: route.continue_() if route.request.url.startswith(BASE + "/") else route.abort())
    page = context.new_page()
    page.goto(BASE, wait_until="domcontentloaded")
    expect(page).to_have_url(BASE + "/home")
    welcome = page.get_by_role("heading", name="Welcome to Breezze", exact=True)
    expect(welcome).to_be_visible(timeout=30000)
    page.get_by_role("searchbox", name="Find a genre").fill("jazz")
    expect(page.get_by_role("button", name="Afrobeats", exact=True)).to_have_count(0)
    page.get_by_role("button", name="Jazz", exact=True).click()
    page.get_by_role("combobox", name="What’s your mood?").select_option(label="Focus")
    page.get_by_role("button", name="Continue to Home").click()
    explore = page.get_by_role("link", name="Explore Jazz · Focus")
    expect(explore).to_be_visible()
    page.reload(wait_until="domcontentloaded")
    expect(explore).to_be_visible()
    expect(welcome).to_have_count(0)
    explore.click()
    expect(page).to_have_url(BASE + "/search?q=Jazz%20focus%20instrumental%20music")
    page.goto(BASE + "/settings/discovery", wait_until="domcontentloaded")
    expect(page.get_by_role("button", name="Jazz", exact=True)).to_have_attribute("aria-pressed", "true")
    page.get_by_role("button", name="Restart discovery setup").click()
    dialog = page.get_by_role("alertdialog", name="Restart discovery setup?")
    dialog.get_by_role("button", name="Cancel").click()
    expect(page.get_by_role("button", name="Jazz", exact=True)).to_have_attribute("aria-pressed", "true")
    page.get_by_role("button", name="Restart discovery setup").click()
    dialog.get_by_role("button", name="Restart setup").click()
    expect(welcome).to_be_visible()
    expect(page.get_by_role("button", name="Jazz", exact=True)).to_have_attribute("aria-pressed", "false")
    page.get_by_role("button", name="Skip for now").click()
    page.reload(wait_until="domcontentloaded")
    expect(page.get_by_role("heading", name="Home", exact=True)).to_be_visible(timeout=30000)
    expect(explore).to_have_count(0)
    print("Chromium: first-run discovery, saved preferences, confirmed restart, and skip passed")
    ambient = page.locator(".home-ambient")
    expect(ambient).to_be_visible()
    assert ambient.evaluate("(el) => getComputedStyle(el.parentElement).backgroundColor") == "rgb(0, 0, 0)"
    expect(ambient).to_have_attribute("aria-hidden", "true")
    expect(ambient).to_have_css("pointer-events", "none")
    expect(ambient).to_have_css("animation-name", "home-ambient-drift")
    page.emulate_media(reduced_motion="reduce")
    expect(ambient).to_have_css("animation-name", "none")
    page.emulate_media(contrast="more")
    expect(ambient).to_be_hidden()
    page.emulate_media(contrast="no-preference", reduced_motion="no-preference")
    page.get_by_role("link", name="Settings", exact=True).click()
    expect(page).to_have_url(BASE + "/settings")
    expect(ambient).to_have_count(0)
    expect(page).to_have_title("Breezze")
    expect(page.get_by_role("heading", name="Settings", exact=True)).to_be_visible(timeout=30000)
    search = page.get_by_role("searchbox", name="Search settings")
    search.fill("Playback")
    expect(page.locator('a[href="/settings/playback"]')).to_be_visible()
    expect(page.locator('a[href="/settings/appearance"]')).to_have_count(0)
    page.get_by_role("button", name="Clear settings search").press("Space")
    expect(search).to_have_value("")
    expect(search).to_be_focused()
    expect(page.locator('a[href="/settings/appearance"]')).to_be_visible()
    page.locator('a[href="/settings/playback"]').click()
    expect(page.get_by_role("heading", name="Playback", exact=True)).to_be_visible()
    autoplay = page.locator("label").filter(has_text="AutoPlay").get_by_role("checkbox")
    expect(autoplay).to_be_checked()
    autoplay.focus()
    autoplay.press("Space")
    expect(autoplay).not_to_be_checked()
    page.reload(wait_until="domcontentloaded")
    expect(autoplay).not_to_be_checked(timeout=30000)
    autoplay.focus()
    autoplay.press("Space")
    expect(autoplay).to_be_checked()
    page.reload(wait_until="domcontentloaded")
    expect(autoplay).to_be_checked(timeout=30000)
    # A narrow browser must still render the same settings hierarchy.
    page.set_viewport_size({"width": 390, "height": 844})
    page.goto(BASE + "/home", wait_until="domcontentloaded")
    expect(page.locator("#breezze-launch")).to_have_count(0)
    expect(ambient).to_be_visible()
    expect(ambient).to_have_css("left", "0px")
    menu = page.get_by_role("button", name="Open menu")
    nav = page.get_by_role("navigation", name="Main")
    expect(nav).to_be_hidden()
    page.keyboard.press("Tab")
    expect(menu).to_be_focused()
    expect(menu).to_have_css("outline-style", "solid")
    page.keyboard.press("Space")
    expect(menu).to_have_attribute("aria-expanded", "true")
    expect(nav.get_by_role("button", name="Close menu")).to_be_focused()
    page.keyboard.press("Shift+Tab")
    expect(nav.get_by_role("link", name="Settings", exact=True)).to_be_focused()
    page.keyboard.press("Escape")
    expect(menu).to_be_focused()
    expect(menu).to_have_attribute("aria-expanded", "false")
    expect(nav).to_be_hidden()
    page.goto(BASE + "/settings", wait_until="domcontentloaded")
    expect(page.get_by_role("heading", name="Settings", exact=True)).to_be_visible(timeout=30000)
    expect(page.get_by_role("searchbox", name="Search settings")).to_be_visible()
    page.goto(BASE + "/offline", wait_until="domcontentloaded")
    expect(page.get_by_role("heading", name="Offline media", exact=True)).to_be_visible(timeout=30000)
    import io
    import math
    import struct
    import wave
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as sound:
        sound.setnchannels(1)
        sound.setsampwidth(2)
        sound.setframerate(16000)
        # Four seconds of deterministic, non-silent 440 Hz PCM, no external media.
        sound.writeframes(b"".join(struct.pack("<h", int(8192 * math.sin(2 * math.pi * 440 * n / 16000))) for n in range(64000)))
    page.get_by_label("Import your media files").set_input_files([
        {"name": "unsupported.txt", "mimeType": "text/plain", "buffer": b"not audio"},
        {"name": "offline-test.wav", "mimeType": "audio/wav", "buffer": buffer.getvalue()},
    ])
    expect(page.get_by_role("status").filter(has_text="1 of 2 files saved. 1 unsupported.")).to_be_visible(timeout=15000)
    expect(page.get_by_text("1 tracks", exact=False)).to_be_visible()
    expect(page.get_by_text("offline-test.wav", exact=True)).to_be_visible(timeout=15000)
    page.evaluate("navigator.serviceWorker.ready")
    page.wait_for_function("navigator.serviceWorker.controller !== null", timeout=60000)
    assert page.evaluate("async () => (await caches.match('/breezze-symbol-white.svg'))?.ok")
    assert page.evaluate("async () => (await caches.match('/manifest.webmanifest'))?.ok")
    assert page.evaluate("async () => (await caches.match('/breezze-app-icon.png'))?.ok")
    context.set_offline(True)
    page.goto(BASE, wait_until="domcontentloaded")
    expect(page).to_have_url(BASE + "/offline")
    expect(page.get_by_text("offline-test.wav", exact=True)).to_be_visible(timeout=15000)
    page.get_by_role("button", name="Play offline-test.wav", exact=True).press("Space")
    expect(page.locator("audio[aria-label='Offline audio player']")).to_have_attribute("src", re.compile("^blob:"))
    page.wait_for_function("document.querySelector('audio[aria-label=\\\"Offline audio player\\\"]').readyState >= 2")
    # Decoder readiness alone does not prove playback; require the clock to advance offline.
    page.wait_for_function("""() => {
        const audio = document.querySelector('audio[aria-label="Offline audio player"]');
        return audio && !audio.paused && !audio.error && audio.duration >= 3.9 && audio.currentTime >= 0.5;
    }""", timeout=15000)
    check_offline_transport(page, "audio")
    page.on("dialog", lambda dialog: dialog.accept())
    page.get_by_role("button", name="Remove offline-test.wav", exact=True).press("Space")
    expect(page.get_by_text("No offline media yet.", exact=True)).to_be_visible()
    context.set_offline(False)
    fixture = Path(os.environ["BREEZZE_OFFLINE_VIDEO_FIXTURE"])
    # File pickers can supply only a generic type for a video WebM.
    page.get_by_label("Import your media files").set_input_files({
        "name": fixture.name,
        "mimeType": "application/octet-stream",
        "buffer": fixture.read_bytes(),
    })
    expect(page.get_by_role("status").filter(has_text="1 of 1 files saved.")).to_be_visible(timeout=15000)
    context.set_offline(True)
    page.reload(wait_until="domcontentloaded")
    expect(page.get_by_text(fixture.name, exact=True)).to_be_visible(timeout=15000)
    page.get_by_role("button", name=f"Play {fixture.name}", exact=True).press("Space")
    page.wait_for_function("""() => {
        const v = document.querySelector('video[aria-label="Offline video player"]');
        return v && !v.paused && !v.error && v.videoWidth > 0 && v.currentTime >= 0.5;
    }""", timeout=20000)
    check_offline_transport(page, "video")
    page.get_by_role("button", name=f"Remove {fixture.name}", exact=True).press("Space")
    expect(page.get_by_text("No offline media yet.", exact=True)).to_be_visible()
    context.set_offline(False)
    context.close()
    check_custom_party_invite(browser)
    print("Chromium: Breezze confirms custom invitation endpoints before requesting the party preview")
    browser.close()
print("Chromium: Breezze Home ambient appearance, settings, and offline audio/video playback passed")

extension_dir = os.environ.get("BREEZZE_COMPANION_DIR")
if extension_dir:
    extension = Path(extension_dir).resolve()
    manifest = json.loads((extension / "manifest.json").read_text())
    with sync_playwright() as p, TemporaryDirectory() as profile:
        browser = p.chromium.launch_persistent_context(
            profile,
            channel="chromium",
            headless=True,
            args=[
                f"--disable-extensions-except={extension}",
                f"--load-extension={extension}",
                "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
            ],
        )
        try:
            page = browser.new_page()
            catalog_path = "**/downloads/extension.json"
            page.route(catalog_path, lambda route: route.abort())
            page.goto(BASE + "/extension", wait_until="domcontentloaded")
            expect(page.get_by_role("heading", name="Breezze Extension")).to_be_visible()
            for browser_name in ("Chrome", "Firefox"):
                filename = f"breezze-extension-{browser_name.lower()}.zip"
                link = page.get_by_role("link", name=re.compile(f"^Download for {browser_name}"))
                expect(link).to_have_attribute("href", f"/downloads/{filename}")
                with page.expect_download() as result:
                    link.click()
                assert result.value.suggested_filename == filename
                assert result.value.failure() is None

            page.unroute(catalog_path)
            page.reload(wait_until="domcontentloaded")
            for browser_name in ("Chrome", "Firefox"):
                filename = f"breezze-extension-{browser_name.lower()}.zip"
                link = page.get_by_role("link", name=re.compile(f"^Download for {browser_name}"))
                expect(link).to_have_attribute("href", f"{BASE}/downloads/{filename}?v={manifest['version']}")
            expect(page.get_by_text(f"Installed · v{manifest['version']}", exact=True)).to_be_visible(timeout=30000)
            expect(page.get_by_text("Direct · Chromium", exact=True)).to_be_visible()
        finally:
            browser.close()
    print("Chromium: the Breezze browser companion connected and both branded downloads passed")
