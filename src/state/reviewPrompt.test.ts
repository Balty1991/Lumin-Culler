import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

/**
 * state/reviewPrompt.test.ts
 * Regula care apara tot fisierul: se intreaba O SINGURA DATA, dupa un export
 * care chiar inseamna ceva. Orice cale care ar intreba de doua ori strica
 * notele pe care cererea trebuia sa le aduca.
 */
let disponibil = true;
const cerut = vi.fn(async () => true);
vi.mock('../core/inAppReview', () => ({
  isInAppReviewAvailable: () => disponibil,
  requestInAppReview: () => cerut()
}));

async function modul() {
  return await import('./reviewPrompt');
}

beforeEach(() => {
  localStorage.clear();
  disponibil = true;
  cerut.mockClear();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.resetModules();
});

describe('shouldAskForReview', () => {
  it('intreaba dupa un export destul de mare, daca n-a mai intrebat', async () => {
    const { shouldAskForReview, MIN_EXPORTED_FOR_REVIEW } = await modul();
    expect(shouldAskForReview({ available: true, asked: false, exported: MIN_EXPORTED_FOR_REVIEW })).toBe(true);
  });

  it('nu dupa un export mic — ala e un test, nu o sesiune terminata', async () => {
    const { shouldAskForReview, MIN_EXPORTED_FOR_REVIEW } = await modul();
    expect(shouldAskForReview({ available: true, asked: false, exported: MIN_EXPORTED_FOR_REVIEW - 1 })).toBe(false);
  });

  it('nu a doua oara', async () => {
    const { shouldAskForReview } = await modul();
    expect(shouldAskForReview({ available: true, asked: true, exported: 500 })).toBe(false);
  });

  it('nu pe web, unde nu exista fereastra Play', async () => {
    const { shouldAskForReview } = await modul();
    expect(shouldAskForReview({ available: false, asked: false, exported: 500 })).toBe(false);
  });
});

describe('maybeAskForReview', () => {
  it('cere fereastra dupa pauza, ca omul sa vada intai confirmarea exportului', async () => {
    const { maybeAskForReview, REVIEW_DELAY_MS } = await modul();
    maybeAskForReview(40);
    expect(cerut).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(REVIEW_DELAY_MS);
    expect(cerut).toHaveBeenCalledTimes(1);
  });

  it('o singura data, oricate exporturi urmeaza', async () => {
    const { maybeAskForReview, REVIEW_DELAY_MS } = await modul();
    maybeAskForReview(40);
    await vi.advanceTimersByTimeAsync(REVIEW_DELAY_MS);
    maybeAskForReview(80);
    maybeAskForReview(120);
    await vi.advanceTimersByTimeAsync(REVIEW_DELAY_MS);
    expect(cerut).toHaveBeenCalledTimes(1);
  });

  it('marcheaza INAINTE de cerere — o cadere intre ele nu duce la a doua intrebare', async () => {
    const { maybeAskForReview, readReviewAsked } = await modul();
    maybeAskForReview(40);
    // Inainte ca fereastra sa fi fost ceruta, e deja marcat.
    expect(readReviewAsked()).toBe(true);
  });

  it('un export mic nu consuma singura intrebare', async () => {
    const { maybeAskForReview, readReviewAsked, REVIEW_DELAY_MS } = await modul();
    maybeAskForReview(3);
    await vi.advanceTimersByTimeAsync(REVIEW_DELAY_MS);
    expect(cerut).not.toHaveBeenCalled();
    expect(readReviewAsked()).toBe(false);
  });

  it('daca omul a plecat intre timp in alta aplicatie, asteapta sa se intoarca', async () => {
    const { maybeAskForReview, REVIEW_DELAY_MS } = await modul();
    const stare = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    maybeAskForReview(40);
    await vi.advanceTimersByTimeAsync(REVIEW_DELAY_MS * 3);
    expect(cerut).not.toHaveBeenCalled();

    stare.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(REVIEW_DELAY_MS);
    expect(cerut).toHaveBeenCalledTimes(1);
    stare.mockRestore();
  });

  it('pe web nu atinge stocarea deloc', async () => {
    disponibil = false;
    const { maybeAskForReview, readReviewAsked } = await modul();
    maybeAskForReview(500);
    expect(readReviewAsked()).toBe(false);
  });
});

describe('recenzia după o curățenie', () => {
  it('pragul de curățenie e o curățenie reală, nu o poză', async () => {
    const { REVIEW_CLEANED } = await import('./reviewPrompt');
    expect(REVIEW_CLEANED).toBeGreaterThanOrEqual(10);
  });
});

describe('recenzia și oferta Pro nu se calcă pe picioare (Muse val 4, U5-1/U5-3)', () => {
  it('oferta afișată acum amână recenzia, fără s-o consume', async () => {
    const { logPaywall } = await import('../lumin/paywallMoment');
    const { maybeAskForReview, readReviewAsked, REVIEW_DELAY_MS } = await modul();
    logPaywall('paywall_shown', 'cleanup');
    maybeAskForReview(40);
    await vi.advanceTimersByTimeAsync(REVIEW_DELAY_MS);
    expect(cerut).not.toHaveBeenCalled();
    expect(readReviewAsked()).toBe(false);
  });

  it('Play n-a arătat nimic: încă o șansă, dar abia după 30 de zile', async () => {
    cerut.mockResolvedValueOnce(false);
    const { maybeAskForReview, readReviewAsked, REVIEW_DELAY_MS, RETRY_AFTER_MS } = await modul();
    maybeAskForReview(40);
    await vi.advanceTimersByTimeAsync(REVIEW_DELAY_MS);
    expect(cerut).toHaveBeenCalledTimes(1);
    expect(readReviewAsked()).toBe(true);
    expect(readReviewAsked(Date.now() + RETRY_AFTER_MS + 1)).toBe(false);
  });

  it('după o cerere de recenzie, oferta automată tace 48 de ore', async () => {
    const pm = await import('../lumin/paywallMoment');
    pm.resetPaywallSession();
    const { maybeAskForReview, REVIEW_DELAY_MS } = await modul();
    maybeAskForReview(40);
    await vi.advanceTimersByTimeAsync(REVIEW_DELAY_MS);
    expect(pm.claimPaywall()).toBe(false);
    pm.resetPaywallSession();
    expect(pm.claimPaywall(Date.now() + 49 * 3_600_000)).toBe(true);
  });
});


describe('pragurile cererii de recenzie (Play, 22 dec.: 0 recenzii)', () => {
  it('trei zile de sortare sau o curățenie mică ajung', async () => {
    const m = await import('./reviewPrompt');
    expect(m.REVIEW_DECIDED).toBe(30);
    expect(m.REVIEW_CLEANED).toBe(10);
  });
});

describe('reviewWinsCleanup — recenzia înaintea ofertei la prima curățenie', () => {
  it('o curățenie reușită, recenzia încă necerută: recenzia are întâietate', async () => {
    const { reviewWinsCleanup, REVIEW_CLEANED } = await modul();
    expect(reviewWinsCleanup(REVIEW_CLEANED)).toBe(true);
    expect(reviewWinsCleanup(REVIEW_CLEANED - 1)).toBe(false);
  });

  it('după ce s-a cerut o dată, oferta își recapătă locul', async () => {
    const { reviewWinsCleanup, maybeAskForReviewAfterWin, REVIEW_CLEANED } = await modul();
    maybeAskForReviewAfterWin({ cleaned: REVIEW_CLEANED });
    expect(reviewWinsCleanup(REVIEW_CLEANED)).toBe(false);
  });

  it('fără Play Review pe telefon, oferta nu e oprită degeaba', async () => {
    disponibil = false;
    const { reviewWinsCleanup, REVIEW_CLEANED } = await modul();
    expect(reviewWinsCleanup(REVIEW_CLEANED)).toBe(false);
  });
});
