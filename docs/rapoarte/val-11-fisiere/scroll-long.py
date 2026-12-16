#!/usr/bin/env python3
"""
scroll-long.py — derulare constantă lungă pe peretele Galeriei, cu mărci
periodice (dale, noduri, heap, cadre pe interval): curba de degradare a
DOM-ului care nu se demontează niciodată (X6-1).

Folosire: python3 scroll-long.py 10000 [secunde]
"""
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import measure as M
from playwright.sync_api import sync_playwright

INTERVAL_JS = r"""
async (ms) => {
  const tiles = document.querySelectorAll('.lx-tile');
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
  let last = performance.now();
  const start = last;
  await new Promise(resolve => {
    const step = t => {
      frames.push(t - last); last = t;
      el.scrollTop = el.scrollTop + 55;
      if (t - start < ms) requestAnimationFrame(step); else resolve();
    };
    requestAnimationFrame(step);
  });
  const sorted = frames.slice(1).sort((a, b) => a - b);
  return {
    frames: sorted.length,
    medianMs: sorted.length ? +sorted[sorted.length >> 1].toFixed(1) : null,
    p95Ms: sorted.length ? +sorted[Math.floor(sorted.length * 0.95)].toFixed(1) : null,
    over50: frames.filter(f => f > 50).length,
    tiles: document.querySelectorAll('.lx-tile').length,
    nodes: document.querySelectorAll('*').length,
    heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
    endY: Math.round(el.scrollTop), scrollHeight: el.scrollHeight
  };
}
"""


def main():
    n = int(sys.argv[1])
    total_s = int(sys.argv[2]) if len(sys.argv) > 2 else 150
    M.ensure_server()
    marks = []
    with sync_playwright() as pw:
        ctx = M.new_context(pw, n)
        page = ctx.new_page()
        M.throttle_page(page, 4)
        page.goto(M.BASE + "/", wait_until="commit")
        M.wait_azi(page)
        print("liniște:", M.wait_post_boot_quiet(page))
        M.click_tab(page, "Galerie")
        M.wait_stable(page, "document.querySelector('.lx-tile')")
        elapsed = 0
        while elapsed < total_s:
            step = min(15, total_s - elapsed)
            r = page.evaluate(INTERVAL_JS, step * 1000)
            elapsed += step
            r["atSecond"] = elapsed
            marks.append(r)
            print(r)
        ctx.close()
    out = os.path.join(M.RESULTS, f"scroll-long-{n}.json")
    with open(out, "w") as f:
        json.dump(marks, f, indent=1)
    print("scris", out)


if __name__ == "__main__":
    main()
