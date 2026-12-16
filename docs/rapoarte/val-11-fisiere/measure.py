#!/usr/bin/env python3
"""
measure.py — măsurători de performanță în navigator pentru Cherrypic
(programul „Venituri din abonamente", valul 11, Partea A).

Montare:
  - build de producție (vite build --sourcemap) servit local de un server
    static cu antete de cache ca în producție (assets: immutable; index: no-cache);
  - Chromium (Playwright), emulare Pixel 7 (412×915 CSS, DSF 2.625, tactil),
    CPU încetinit ×4 prin CDP la rulările măsurate (NU la însămânțare);
  - service worker blocat (în aplicația instalată, fișierele vin local prin
    Capacitor — fără dansul de precache al PWA-ului);
  - galeriile sintetice vin din seed-gallery.js, în profil persistent separat
    per mărime.

Folosire:
  python3 measure.py serve            # pornește serverul (blochează)
  python3 measure.py seed 10000       # creează profilul + însămânțează
  python3 measure.py boot 10000       # pornire rece ×3 + caldă ×3 (+profil CPU)
  python3 measure.py gallery 10000    # file + derulare + deschidere de zi
Rezultatele se scriu în ~/workspace/val11-build/results/<mod>-<n>.json
"""
import json
import os
import subprocess
import sys
import threading
import time

os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH",
                      os.path.expanduser("~/workspace/tools/ms-playwright"))
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

BASE = "http://127.0.0.1:4173"
DIST = os.path.expanduser("~/workspace/val11-build/app/dist")
PROFILES = os.path.expanduser("~/workspace/val11-build/profiles")
RESULTS = os.path.expanduser("~/workspace/val11-build/results")
HERE = os.path.dirname(os.path.abspath(__file__))
PW = os.path.expanduser("~/workspace/tools/venv-pw/bin/python")

PIXEL7 = dict(
    viewport={"width": 412, "height": 915},
    device_scale_factor=2.625,
    is_mobile=True,
    has_touch=True,
    user_agent=("Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 "
                "(KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36"),
)

INIT_SCRIPT = r"""
(() => {
  // Montarea de măsură reprezintă un utilizator care revine, cu biblioteca
  // deja însămânțată: limba română, bun-venitul deja văzut.
  try {
    localStorage.setItem('lumin-locale', 'ro');
    localStorage.setItem('lumin-welcome-seen', '1');
  } catch (e) {}
  const P = window.__perf = { longTasks: [], tToday: null, tAzi: null, mutations: 0 };
  try {
    new PerformanceObserver(list => {
      for (const e of list.getEntries()) {
        P.longTasks.push({ start: Math.round(e.startTime), dur: Math.round(e.duration) });
      }
    }).observe({ type: 'longtask', buffered: true });
  } catch (e) {}
  const check = () => {
    const today = document.querySelector('.lx-screen.lx-today');
    const splash = document.querySelector('.boot-splash');
    if (today && P.tToday === null) P.tToday = Math.round(performance.now());
    if (today && !splash && P.tAzi === null) P.tAzi = Math.round(performance.now());
  };
  new MutationObserver(() => { P.mutations++; check(); })
    .observe(document, { childList: true, subtree: true, attributes: true });
  document.addEventListener('DOMContentLoaded', check);
})();
"""


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=DIST, **kw)

    def end_headers(self):
        path = self.path.split("?")[0]
        if "/assets/" in path:
            self.send_header("Cache-Control", "public, max-age=31536000, immutable")
        elif path.endswith("/") or path.endswith("index.html"):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def send_head(self):
        if self.path.startswith("/__h/"):
            # fișierele montării de măsură (seed-gallery.js), de pe aceeași
            # origine — CSP-ul aplicației permite script-src 'self'.
            name = os.path.basename(self.path.split("?")[0])
            full = os.path.join(HERE, name)
            if os.path.exists(full):
                self.path = "/" + name
                orig = self.directory
                self.directory = HERE
                try:
                    return super().send_head()
                finally:
                    self.directory = orig
        path = self.translate_path(self.path)
        if not os.path.exists(path) and not os.path.isdir(path):
            self.path = "/index.html"
        return super().send_head()

    def log_message(self, *a):
        pass


def serve():
    os.chdir(DIST)
    ThreadingHTTPServer(("127.0.0.1", 4173), Handler).serve_forever()


def server_up():
    import urllib.request
    try:
        urllib.request.urlopen(BASE + "/", timeout=2)
        return True
    except Exception:
        return False


def ensure_server():
    if server_up():
        return
    subprocess.Popen([sys.executable, os.path.abspath(__file__), "serve"],
                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                     start_new_session=True)
    for _ in range(50):
        if server_up():
            return
        time.sleep(0.2)
    raise RuntimeError("serverul de măsurare nu a pornit")


def new_context(pw, n, throttle=False):
    ctx = pw.chromium.launch_persistent_context(
        os.path.join(PROFILES, str(n)),
        headless=True,
        service_workers="block",
        locale="ro-RO",
        args=["--enable-precise-memory-info"],
        **PIXEL7,
    )
    ctx.add_init_script(INIT_SCRIPT)
    return ctx


def throttle_page(page, rate=4):
    cdp = page.context.new_cdp_session(page)
    if rate:
        cdp.send("Emulation.setCPUThrottlingRate", {"rate": rate})
    return cdp


def wait_azi(page, timeout_s=420):
    """Așteaptă primul Azi utilizabil; întoarce window.__perf sau None."""
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        perf = page.evaluate("window.__perf || null")
        if perf and perf.get("tAzi"):
            return perf
        time.sleep(0.25)
    return page.evaluate("window.__perf || null")


def db_ready(page):
    return page.evaluate("""async () => {
      const dbs = await indexedDB.databases();
      if (!dbs.find(d => d.name === 'lumin-culler-v2')) return false;
      return await new Promise(res => {
        const req = indexedDB.open('lumin-culler-v2');
        req.onsuccess = () => {
          const db = req.result;
          const ok = db.objectStoreNames.contains('photos') && db.objectStoreNames.contains('analyses');
          const v = db.version; db.close(); res(ok && v >= 15);
        };
        req.onerror = () => res(false);
      });
    }""")


def seed(n):
    from playwright.sync_api import sync_playwright
    ensure_server()
    with sync_playwright() as pw:
        ctx = new_context(pw, n)
        page = ctx.new_page()
        page.goto(BASE + "/", wait_until="domcontentloaded")
        for _ in range(60):
            if db_ready(page):
                break
            time.sleep(1)
        else:
            raise RuntimeError("baza nu a fost creată de aplicație")
        page.add_script_tag(url=BASE + "/__h/seed-gallery.js")
        page.evaluate("localStorage.setItem('lumin-welcome-seen', '1')")
        t0 = time.time()
        result = page.evaluate("n => window.__seedGallery(n)", n)
        print(f"seed {n}: {result} în {time.time() - t0:.0f}s")
        counts = page.evaluate("""async () => {
          const db = await new Promise(res => { const r = indexedDB.open('lumin-culler-v2'); r.onsuccess = () => res(r.result); });
          const count = name => new Promise(res => { const r = db.transaction(name).objectStore(name).count(); r.onsuccess = () => res(r.result); });
          const out = { photos: await count('photos'), analyses: await count('analyses'), thumbnails: await count('thumbnails') };
          db.close(); return out;
        }""")
        print("rânduri:", counts)
        ctx.close()


def boot_once(page, cdp, cold):
    if cold:
        cdp.send("Network.clearBrowserCache")
        try:
            cdp.send("Storage.clearDataForOrigin",
                     {"origin": BASE, "storageTypes": "cache_storage"})
        except Exception:
            pass
    page.goto(BASE + "/", wait_until="commit")
    perf = wait_azi(page)
    nav = page.evaluate("""() => {
      const n = performance.getEntriesByType('navigation')[0] || {};
      const mem = performance.memory || {};
      return { dcl: Math.round(n.domContentLoadedEventEnd || 0),
               load: Math.round(n.loadEventEnd || 0),
               heapMB: mem.usedJSHeapSize ? +(mem.usedJSHeapSize / 1048576).toFixed(1) : null,
               nodes: document.querySelectorAll('*').length };
    }""")
    # încă 12 s de observație după Azi: sarcinile lungi de după boot
    time.sleep(12)
    after = page.evaluate("window.__perf ? window.__perf.longTasks : []")
    return {"perf": perf, "nav": nav, "longTasksAfter12s": after}


def boot(n, profile_cpu=False):
    from playwright.sync_api import sync_playwright
    ensure_server()
    out = {"size": n, "cold": [], "warm": []}
    with sync_playwright() as pw:
        ctx = new_context(pw, n)
        page = ctx.new_page()
        cdp = throttle_page(page, 4)
        for i in range(3):
            r = boot_once(page, cdp, cold=True)
            out["cold"].append(r)
            print(f"rece #{i + 1}: tAzi={r['perf'].get('tAzi')}ms")
        for i in range(3):
            page.reload(wait_until="commit")
            perf = wait_azi(page)
            nav = page.evaluate("""() => {
              const n2 = performance.getEntriesByType('navigation')[0] || {};
              const mem = performance.memory || {};
              return { dcl: Math.round(n2.domContentLoadedEventEnd || 0),
                       heapMB: mem.usedJSHeapSize ? +(mem.usedJSHeapSize / 1048576).toFixed(1) : null,
                       nodes: document.querySelectorAll('*').length };
            }""")
            out["warm"].append({"perf": perf, "nav": nav})
            print(f"cald #{i + 1}: tAzi={perf.get('tAzi')}ms")
        if profile_cpu:
            cdp.send("Profiler.enable")
            cdp.send("Profiler.setSamplingInterval", {"interval": 500})
            cdp.send("Network.clearBrowserCache")
            cdp.send("Profiler.start")
            page.goto(BASE + "/", wait_until="commit")
            perf = wait_azi(page)
            time.sleep(3)
            prof = cdp.send("Profiler.stop")
            ppath = os.path.join(RESULTS, f"cpuprofile-{n}.json")
            with open(ppath, "w") as f:
                json.dump(prof["profile"], f)
            print(f"profil CPU salvat: {ppath} (tAzi={perf.get('tAzi')}ms)")
        ctx.close()
    os.makedirs(RESULTS, exist_ok=True)
    with open(os.path.join(RESULTS, f"boot-{n}.json"), "w") as f:
        json.dump(out, f, indent=1)
    print("scris", f"boot-{n}.json")


SCROLL_TEST_JS = r"""
async (durationMs) => {
  const tiles = document.querySelectorAll('.lx-tile');
  // Containerul de derulare: primul strămoș (sau body) al cărui conținut
  // depășește înălțimea vizibilă. În aplicație, derularea stă pe <body>.
  let el = document.scrollingElement;
  const candidates = [];
  if (tiles.length) {
    let node = tiles[0];
    while (node && node !== document.documentElement) { candidates.push(node); node = node.parentElement; }
  }
  candidates.push(document.body, document.scrollingElement);
  for (const c of candidates) {
    if (c && c.scrollHeight > c.clientHeight + 50) { el = c; break; }
  }
  const frames = [];
  const heap0 = performance.memory ? performance.memory.usedJSHeapSize : 0;
  const tiles0 = tiles.length;
  let last = performance.now();
  const start = last;
  await new Promise(resolve => {
    const step = t => {
      frames.push(t - last); last = t;
      el.scrollTop = el.scrollTop + 55;
      if (t - start < durationMs) requestAnimationFrame(step); else resolve();
    };
    requestAnimationFrame(step);
  });
  return {
    frames: frames.slice(1).map(x => Math.round(x * 10) / 10),
    endY: Math.round(el.scrollTop),
    scrollHeight: el.scrollHeight,
    tilesBefore: tiles0,
    tilesAfter: document.querySelectorAll('.lx-tile').length,
    nodesAfter: document.querySelectorAll('*').length,
    heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
    heapDeltaMB: performance.memory ? +((performance.memory.usedJSHeapSize - heap0) / 1048576).toFixed(1) : null
  };
}
"""


def wait_stable(page, probe_js, quiet_ms=500, timeout_s=60):
    """tFirst = proba apare; tStable = fără mutații DOM timp de quiet_ms după."""
    t0 = time.time()
    last_mut = -1
    last_change = time.time()
    t_first = None
    while time.time() - t0 < timeout_s:
        state = page.evaluate("""probe => {
          const P = window.__perf || { mutations: 0 };
          return { mut: P.mutations, probe: !!eval(probe) };
        }""", probe_js)
        now = time.time()
        if state["probe"] and t_first is None:
            t_first = (now - t0) * 1000
        if state["mut"] != last_mut:
            last_mut = state["mut"]
            last_change = now
        if t_first is not None and (now - last_change) * 1000 >= quiet_ms:
            return {"tFirstMs": round(t_first), "tStableMs": round((now - t0) * 1000)}
        time.sleep(0.04)
    return {"tFirstMs": round(t_first) if t_first else None, "tStableMs": None, "timeout": True}


def click_tab(page, label):
    page.locator("nav.lx-dock button", has_text=label).last.click()


def wait_post_boot_quiet(page, quiet_ms=1500, timeout_s=150):
    """După Azi, firul principal mai lucrează (applyMoments etc.). Galeria se
    măsoară abia după liniște, ca să nu amestecăm coada pornirii cu filele;
    coada pornirii e raportată separat, în secțiunea de pornire."""
    t0 = time.time()
    last_seen = 0
    last_change = time.time()
    while time.time() - t0 < timeout_s:
        lt = page.evaluate("window.__perf ? window.__perf.longTasks : []")
        latest = max((t["start"] + t["dur"] for t in lt), default=0)
        now_ms = page.evaluate("performance.now()")
        if latest != last_seen:
            last_seen = latest
            last_change = time.time()
        if now_ms - last_seen >= quiet_ms and (time.time() - last_change) * 1000 >= 300:
            return {"quietAfterMs": round(now_ms), "longTasksTotal": len(lt)}
        time.sleep(0.3)
    return {"quietAfterMs": None, "timeout": True}


def gallery(n):
    from playwright.sync_api import sync_playwright
    ensure_server()
    out = {"size": n, "views": {}, "scroll": None, "dayOpen": None}
    with sync_playwright() as pw:
        ctx = new_context(pw, n)
        page = ctx.new_page()
        cdp = throttle_page(page, 4)
        page.goto(BASE + "/", wait_until="commit")
        perf = wait_azi(page)
        out["tAziMs"] = perf.get("tAzi")
        print(f"Azi la {perf.get('tAzi')}ms")
        quiet = wait_post_boot_quiet(page)
        out["postBootQuiet"] = quiet
        print("liniște după boot:", quiet)

        # intrarea în Galerie (peretele e vederea implicită)
        t_click = time.time()
        click_tab(page, "Galerie")
        r = wait_stable(page, "document.querySelector('.lx-tile')")
        out["views"]["wall-enter"] = r
        print("wall-enter", r)

        probes = {
            "days": "document.querySelector('.lx-daycard')",
            "people": "document.body.innerText.includes('Persoana 1')",
            "moments": "document.querySelector('.lx-screen .lx-moments, .lx-screen section, .lx-empty')",
        }
        labels = {"days": "Zile", "people": "Oameni", "moments": "Momente"}
        for view, label in labels.items():
            page.get_by_role("tab", name=label, exact=True).click()
            r = wait_stable(page, probes[view])
            out["views"][view] = r
            print(view, r)

        # deschiderea unei zile din vederea Zile
        page.get_by_role("tab", name="Zile", exact=True).click()
        wait_stable(page, probes["days"])
        page.locator("button.lx-daycard").first.click()
        r = wait_stable(page, "document.querySelector('.lx-day-note')")
        out["dayOpen"] = r
        print("dayOpen", r)
        page.locator(".lx-head button.lx-icon-btn").first.click()
        wait_stable(page, probes["days"])

        # vederile din meniul „Mai multe": Capturi (aside) și Hartă (map)
        for view, label in [("aside", "Capturi și documente"), ("map", "Hartă")]:
            page.locator('button[aria-label="Mai multe"]').click()
            page.get_by_role("menuitem", name=label).click()
            r = wait_stable(page, "document.querySelector('.lx-screen')", timeout_s=30)
            out["views"][view] = r
            print(view, r)

        # înapoi pe perete pentru derulare
        page.get_by_role("tab", name="Poze", exact=True).click()
        wait_stable(page, "document.querySelector('.lx-tile')")
        heap_before = page.evaluate("performance.memory ? +(performance.memory.usedJSHeapSize/1048576).toFixed(1) : null")
        lt_before = page.evaluate("window.__perf ? window.__perf.longTasks.length : 0")
        scroll = page.evaluate(SCROLL_TEST_JS, 9000)
        lt_after = page.evaluate("window.__perf ? window.__perf.longTasks : []")
        scroll["heapBeforeMB"] = heap_before
        scroll["longTasksDuring"] = [t for t in lt_after[lt_before:] if t["dur"] >= 50]
        out["scroll"] = scroll
        fr = sorted(scroll["frames"])
        if fr:
            print(f"derulare: {len(fr)} cadre, mediană {fr[len(fr)//2]}ms, "
                  f"dale {scroll['tilesBefore']}→{scroll['tilesAfter']}, noduri {scroll['nodesAfter']}")
        ctx.close()
    os.makedirs(RESULTS, exist_ok=True)
    with open(os.path.join(RESULTS, f"gallery-{n}.json"), "w") as f:
        json.dump(out, f, indent=1)
    print("scris", f"gallery-{n}.json")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "serve":
        serve()
    elif cmd == "seed":
        seed(int(sys.argv[2]))
    elif cmd == "boot":
        boot(int(sys.argv[2]), profile_cpu=(len(sys.argv) > 3 and sys.argv[3] == "profile"))
    elif cmd == "gallery":
        gallery(int(sys.argv[2]))
    else:
        print(__doc__)
