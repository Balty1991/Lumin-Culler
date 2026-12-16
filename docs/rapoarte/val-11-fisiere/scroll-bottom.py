#!/usr/bin/env python3
"""
scroll-bottom.py — derulează peretele Galeriei până la capăt (sau până la
plafonul de timp) și măsoară creșterea DOM-ului: dale montate, noduri totale,
heap. Este cifra de acceptare pentru virtualizare (X6-1): azi nimic nu se
demontează, deci capătul galeriei înseamnă toată galeria în DOM.

Folosire: python3 scroll-bottom.py 10000 [buget-secunde]
"""
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import measure as M
from playwright.sync_api import sync_playwright

SCROLL_TO_BOTTOM_JS = r"""
async (budgetMs) => {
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
  const t0 = performance.now();
  let lastCount = 0, staleRounds = 0, rounds = 0;
  const marks = [];
  while (performance.now() - t0 < budgetMs) {
    el.scrollTop = el.scrollHeight;
    await new Promise(r => setTimeout(r, 700));
    rounds++;
    const count = document.querySelectorAll('.lx-tile').length;
    if (rounds % 10 === 0 || count !== lastCount) {
      marks.push({ s: Math.round((performance.now() - t0) / 1000),
                   tiles: count,
                   nodes: document.querySelectorAll('*').length,
                   heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(0) : null });
    }
    if (count === lastCount) { staleRounds++; if (staleRounds >= 4) break; }
    else staleRounds = 0;
    lastCount = count;
  }
  return { tiles: document.querySelectorAll('.lx-tile').length,
           nodes: document.querySelectorAll('*').length,
           heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
           seconds: Math.round((performance.now() - t0) / 1000),
           marks };
}
"""


def main():
    n = int(sys.argv[1])
    budget = int(sys.argv[2]) if len(sys.argv) > 2 else 600
    M.ensure_server()
    with sync_playwright() as pw:
        ctx = M.new_context(pw, n)
        page = ctx.new_page()
        M.throttle_page(page, 4)
        page.goto(M.BASE + "/", wait_until="commit")
        perf = M.wait_azi(page)
        print("tAzi:", perf.get("tAzi"))
        print("liniște:", M.wait_post_boot_quiet(page))
        M.click_tab(page, "Galerie")
        M.wait_stable(page, "document.querySelector('.lx-tile')")
        res = page.evaluate(SCROLL_TO_BOTTOM_JS, budget * 1000)
        print(json.dumps(res, indent=1))
        out = os.path.join(M.RESULTS, f"scroll-bottom-{n}.json")
        with open(out, "w") as f:
            json.dump(res, f, indent=1)
        print("scris", out)
        ctx.close()


if __name__ == "__main__":
    main()
