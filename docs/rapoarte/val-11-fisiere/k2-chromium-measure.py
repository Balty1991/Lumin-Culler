#!/usr/bin/env python3
"""
BANC DE MĂSURĂ — Muse val 11, Partea A2 (K2): foaia de curățenie în Chromium real.

Ia HTML-ul randat de componenta reală (CleanPreviewSheet, dump din harness-ul vitest/jsdom:
k2-grid-sort-harness.test.tsx scrie /tmp/k2-grid300.html și /tmp/k2-grid1000.html), îl pune
într-o pagină cu lanțul CSS real al aplicației (ordinea din main.tsx + LuminApp.tsx) și măsoară,
la 360x740 cu CPU încetinit x4 (profil de telefon mediu):
  - timpul de așezare (layout) la deschidere;
  - derularea grilei (.lx-video-grid): cadre, cadre lungi (>50ms, >100ms);
  - costul unei cruțări (mutație de clasă + text în antet -> stil/layout);
  - creșterea heap-ului la 10 cicluri deschide/închide foaia.

LIMITĂ declaratã: celulele din dump au miniaturi-goale (<span>) — decodarea imaginilor reale
nu e inclusă; DOM-ul, CSS-ul și geometria sunt cele reale.
"""
import json, sys, time
from playwright.sync_api import sync_playwright

SRC = "/home/hatch/workspace/cherrypic-redesign-c/src"
CSS = ["styles.css", "styles.concept.css", "styles.v3.css", "palettes.css",
       "lumin/lumin.css", "design/system.css", "lumin/redesign-c.css"]

def build_page(grid_html: str, theme: str) -> str:
    links = "\n".join(f'<link rel="stylesheet" href="file://{SRC}/{c}">' for c in CSS)
    return (f'<!doctype html><html data-theme="{theme}"><head><meta charset="utf-8">{links}</head>'
            f'<body>{grid_html}</body></html>')

def measure(page, label: str):
    out = {"label": label}
    # așezarea inițială: forțează layout complet și cronometrează
    out["layout_ms"] = page.evaluate("""() => {
      const t0 = performance.now();
      let h = 0; document.querySelectorAll('*').forEach(el => { h += el.offsetHeight || 0; });
      return performance.now() - t0;
    }""")
    out["dom_nodes"] = page.evaluate("() => document.querySelectorAll('*').length")
    # derulare: rAF, scrollTop crește ~700px/cadru până la capăt sau 4 secunde
    out["scroll"] = page.evaluate("""() => new Promise(res => {
      const grid = document.querySelector('.lx-video-grid');
      if (!grid) return res({error: 'no grid'});
      const deltas = []; let last = performance.now(); const t0 = last;
      const step = () => {
        const now = performance.now(); deltas.push(now - last); last = now;
        grid.scrollTop += 700;
        if (now - t0 < 4000 && grid.scrollTop + grid.clientHeight < grid.scrollHeight - 10) requestAnimationFrame(step);
        else res({frames: deltas.length, total_ms: now - t0,
                  over50: deltas.filter(d => d > 50).length,
                  over100: deltas.filter(d => d > 100).length,
                  max_ms: Math.max(...deltas), scrollHeight: grid.scrollHeight});
      };
      requestAnimationFrame(step);
    })""")
    # cruțare: mutație pe o celulă + antet, apoi stil/layout sincron
    out["toggle_ms"] = page.evaluate("""() => {
      const cell = document.querySelector('.lx-video-cell');
      const head = document.querySelector('.lx-sheet b');
      const t0 = performance.now();
      cell.classList.toggle('lx-trash-kept');
      if (head) head.textContent = head.textContent.replace(/\\d+/, m => String(parseInt(m) - 1));
      const h = document.querySelector('.lx-video-grid').scrollHeight; // forțează layout
      return performance.now() - t0;
    }""")
    return out

def heap_cycles(page, grid_html: str):
    page.evaluate("() => { window.gc && window.gc(); }")
    base = page.evaluate("() => performance.memory ? performance.memory.usedJSHeapSize : -1")
    for _ in range(10):
        page.evaluate("""html => { document.body.innerHTML = html; void document.body.offsetHeight; }""", grid_html)
        page.evaluate("() => { document.body.innerHTML = ''; void document.body.offsetHeight; }")
    page.evaluate("() => { window.gc && window.gc(); }")
    time.sleep(0.3)
    end = page.evaluate("() => performance.memory ? performance.memory.usedJSHeapSize : -1")
    return {"heap_base_mb": round(base / 1048576, 2), "heap_dupa_10_cicluri_mb": round(end / 1048576, 2),
            "crestere_mb": round((end - base) / 1048576, 2)}

def main():
    grids = {}
    for n in (300, 1000):
        with open(f"/tmp/k2-grid{n}.html", encoding="utf-8") as f:
            grids[n] = f.read()
    results = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=["--enable-precise-memory-info", "--js-flags=--expose-gc"])
        ctx = browser.new_context(viewport={"width": 360, "height": 740})
        page = ctx.new_page()
        cdp = ctx.new_cdp_session(page)
        cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})
        for n in (300, 1000):
            for theme in ("dark", "light"):
                if n == 300 and theme == "light":
                    continue
                html = build_page(grids[n], theme)
                with open("/tmp/k2-page.html", "w", encoding="utf-8") as f:
                    f.write(html)
                t0 = time.time()
                page.goto("file:///tmp/k2-page.html")
                page.wait_for_load_state("load")
                results.append({"load_ms": round((time.time() - t0) * 1000), **measure(page, f"grila{n}-{theme}")})
                if n == 1000 and theme == "dark":
                    results.append({"heap1000": heap_cycles(page, grids[n])})
        browser.close()
    print(json.dumps(results, indent=1, ensure_ascii=False))

if __name__ == "__main__":
    main()
