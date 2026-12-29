import { describe, expect, it } from 'vitest';
import { explainWhy, reasonOnly, type WhySignals } from './whyText';
import { ro } from '../i18n/ro';
import { en } from '../i18n/en';

const trOf = (dict: Record<string, string>) => (k: string, v: Record<string, string | number> = {}) =>
  String(dict[k] ?? `!${k}!`).replace(/\{(\w+)\}/g, (_, n) => String(v[n] ?? ''));
const tr = trOf(ro as Record<string, string>);
const base: WhySignals = {
  status: 'selected', aiDecided: true, aiScore: 85, personNames: [],
  sharpness: 80, exposure: 50, faceCount: 1, allEyesOpen: true, bestSmile: 0.8, highlightClipping: 0.004
};
const none = { loved: [] };

describe('explainWhy', () => {
  it('ce a bifat omul la „Ce păstrezi de obicei?” se spune doar când a mutat nota și în sensul verdictului', () => {
    const plate: WhySignals = { ...base, faceCount: 0, bestSmile: 0, status: 'review', aiScore: 30, sharpness: 55 };
    const said = (contribution: number, o: Partial<WhySignals> = {}) => explainWhy({ ...plate, ...o, aiFactors: [{ feature: 'said', contribution }] }, none, tr).sentence;
    expect(said(-2)).toContain('nu e printre felurile de poze pe care mi-ai spus că le păstrezi');
    expect(said(1.4, { status: 'selected', aiScore: 80 })).toContain('e genul de poză pe care mi-ai spus că îl păstrezi');
    for (const s of [said(-.2), said(1.4), said(-2, { status: 'rejected', aiDecided: false })]) expect(s).not.toContain('mi-ai spus');
  });

  it('la tort, privirea în jos nu e un cusur', () => {
    const suflă: WhySignals = { ...base, status: 'review', aiScore: 37, bestSmile: 0, allEyesOpen: false, contentNotes: ['lookingAway', 'noSmile', 'eyesDown'], sceneTags: ['Cake', 'Candle', 'Birthday'] };
    const r = explainWhy(suflă, none, tr).sentence;
    expect(r).toContain('la tort, privirea în jos e firească');
    expect(r).not.toMatch(/nu privește|nu zâmbește|închiși/);
    expect(explainWhy({ ...suflă, sceneTags: [] }, none, tr).sentence).toMatch(/nu privește|nu zâmbește|închiși/);
  });

  it('păstrată de AI: zâmbește, are ochii deschiși și seamănă cu pozele tale', () => {
    const r = explainWhy({ ...base, sharpness: 60, tasteP: 0.9 }, none, tr);
    expect(r.sentence).toBe('Am păstrat-o: seamănă cu pozele pe care le păstrezi tu și zâmbește.');
    expect(r.chips.map(c => c.label)).toEqual(['gustul tău', 'zâmbet']);
    expect(r.keep).toBe(true);
  });

  it('motivele personale vin primele: omul la care ții, apoi gustul', () => {
    const r = explainWhy({ ...base, personNames: ['Ina'], tasteP: 0.8 }, { loved: [{ name: 'Ina', rate: 0.9 }] }, tr);
    expect(r.sentence).toMatch(/^Am păstrat-o: e Ina — păstrezi 9 din 10 poze cu Ina, seamănă cu pozele pe care le păstrezi tu(,| și) zâmbește/);
    expect(r.chips[0]).toEqual({ label: 'Ina', tone: 'good' });
    expect(r.chips).toHaveLength(3);
  });

  it('pusă la Nu păstrez de AI: o dublură mai slabă, cu una mai clară', () => {
    const r = explainWhy({ ...base, status: 'rejected', aiScore: 40, sharpness: 50, bestSmile: 0 }, { loved: [], betterTwin: { sharper: true } }, tr);
    expect(r.sentence).toBe('Am pus-o la Nu păstrez: e aproape la fel cu una mai clară.');
    expect(r.chips).toEqual([{ label: 'are o dublură mai bună', tone: 'bad' }]);
  });

  it('nu spune „mai clară” dacă celălalt cadru nu e mai clar', () => {
    const r = explainWhy({ ...base, status: 'rejected', aiScore: 40, bestSmile: 0 }, { loved: [], betterTwin: { sharper: false } }, tr);
    expect(r.sentence).toContain('una mai reușită');
    expect(r.sentence).not.toContain('mai clară');
  });

  it('decizia omului e spusă ca a lui', () => {
    expect(explainWhy({ ...base, aiDecided: false }, none, tr).sentence).toMatch(/^Ai păstrat-o:/);
    expect(explainWhy({ ...base, aiDecided: undefined, status: 'rejected', sharpness: 20 }, none, tr).sentence).toMatch(/^Ai pus-o la Nu păstrez: e mișcată/);
  });

  it('încă nehotărâtă: spune ce crede, nu ce a făcut', () => {
    expect(explainWhy({ ...base, status: 'pending' }, none, tr).sentence).toMatch(/^Cred că ai păstra-o:/);
    expect(explainWhy({ ...base, status: 'pending', aiScore: 30, sharpness: 20, bestSmile: 0 }, none, tr).sentence).toMatch(/^Cred că n-ai păstra-o: e mișcată/);
    // Cadrul mai bun arătat pe ecran schimbă verdictul (nu se contrazic).
    expect(explainWhy({ ...base, status: 'pending' }, { loved: [], betterTwin: { sharper: false } }, tr).keep).toBe(false);
  });

  it('gustul tău nu e invocat fără model sau la valori nesigure', () => {
    expect(explainWhy(base, none, tr).sentence).not.toContain('pozele pe care le păstrezi');
    expect(explainWhy({ ...base, tasteP: 0.55 }, none, tr).sentence).not.toContain('pozele pe care le păstrezi');
    // Gustul împotriva verdictului nu e folosit ca argument.
    expect(explainWhy({ ...base, tasteP: 0.1 }, none, tr).sentence).not.toContain('nu seamănă');
    const drop = explainWhy({ ...base, status: 'rejected', tasteP: 0.1, bestSmile: 0, faceCount: 0 }, none, tr);
    expect(drop.sentence).toContain('nu seamănă cu pozele pe care le păstrezi de obicei');
  });

  it('nu pretinde zâmbet sau ochi deschiși fără fețe', () => {
    const r = explainWhy({ ...base, faceCount: 0, bestSmile: 0, allEyesOpen: false }, none, tr);
    expect(r.sentence).not.toMatch(/zâmb|ochi/);
    expect(r.sentence).toBe('Am păstrat-o: e clară și bine luminată.');
  });

  it('subiect clar pe fundal estompat nu e „mișcată”', () => {
    const r = explainWhy({ ...base, sharpness: 25, subjectInFocus: true, bestSmile: 0 }, none, tr);
    expect(r.sentence).toContain('subiectul e clar');
    expect(r.sentence).not.toContain('mișcată');
  });

  it('spune și cusurul unei poze păstrate', () => {
    const r = explainWhy({ ...base, sharpness: 20 }, none, tr);
    expect(r.sentence).toMatch(/, deși e mișcată\.$/);
    expect(r.chips.some(c => c.tone === 'bad' && c.label === 'mișcată')).toBe(true);
  });

  it('documentele și capturile sunt puse deoparte, cu motivul lor', () => {
    const r = explainWhy({ ...base, aside: 'screenshot', status: 'review' }, none, tr);
    expect(r.sentence).toBe('Am pus-o deoparte: e o captură de ecran, nu o amintire.');
    expect(r.chips).toEqual([{ label: 'captură de ecran', tone: 'info' }]);
  });

  it('fără niciun semnal, o propoziție cinstită, fără etichete goale', () => {
    const r = explainWhy({ ...base, status: 'rejected', faceCount: 0, bestSmile: 0, sharpness: 55 }, none, tr);
    expect(r.sentence).toBe('Am pus-o la Nu păstrez: nu are un subiect clar și nici un moment anume.');
    expect(r.chips).toEqual([]);
  });

  it('are text în engleză pentru toate cheile folosite', () => {
    const r = explainWhy({ ...base, tasteP: 0.9, personNames: ['Ina'] }, { loved: [], bestOfSeries: true }, trOf(en as Record<string, string>));
    expect(r.sentence).not.toContain('!');
    expect(r.sentence).toMatch(/^I kept it: /);
  });
});

describe('motivele din conținut', () => {
  it('conținutul trece înaintea orizontului; cu un om și fără motiv: momentul, nu „nu iese în evidență”', () => {
    const tr = trOf(ro as Record<string, string>);
    const far = explainWhy({ ...base, status: 'rejected', faceCount: 0, bestSmile: 0, sharpness: 55, contentNotes: ['peopleFar'], aiFactors: [{ feature: 'horizonLevel', contribution: -0.5 }] }, none, tr);
    // „Oameni mici în cadru” nu mai e un motiv de respingere (copiii cu Moș Crăciun): fără cusur inventat.
    expect(far.sentence).not.toContain('nu li se văd fețele');
    expect(far.sentence).toContain('nu văd un cusur anume');
    expect(far.sentence).not.toContain('orizont');
    // Zâmbet de 0,3 și privire nemăsurată: „niciun zâmbet, nicio privire” ar fi fals (raportat: fetița cu
    // pisica). Fraza despre moment cere ambele lipsuri MĂSURATE; altfel rezerva cinstită, tot fără orizont.
    const plain = explainWhy({ ...base, status: 'rejected', faceCount: 1, bestSmile: 0.3, sharpness: 55, aiFactors: [{ feature: 'horizonLevel', contribution: -0.5 }] }, none, tr);
    expect(plain.sentence).not.toContain('niciun zâmbet');
    expect(plain.sentence).not.toContain('orizont');
    const measured = explainWhy({ ...base, status: 'rejected', faceCount: 1, bestSmile: 0.05, sharpness: 55, contentNotes: ['noSmile', 'eyesDown'] }, none, tr);
    expect(measured.sentence).not.toContain('nu iese în evidență');
  });
});

describe('motivele din conținut, fără dubluri și fără contradicții', () => {
  const tr = trOf(ro as Record<string, string>);
  it('„zâmbește” nu e spus de două ori (din conținut și din motivele clasice)', () => {
    const r = explainWhy({ ...base, contentNotes: ['smiling', 'lookingAtCamera'] }, none, tr);
    expect(r.sentence).toContain('zâmbește');
    expect(r.sentence).not.toContain('are un zâmbet frumos');
  });
  it('„privește în jos” nu vine împreună cu „cineva are ochii închiși” pentru singurul om', () => {
    const r = explainWhy({ ...base, status: 'rejected', allEyesOpen: false, bestSmile: 0.1, contentNotes: ['eyesDown'] }, none, tr);
    expect(r.sentence).toContain('privește în jos');
    expect(r.sentence).not.toContain('ochii închiși');
  });
  it('„chipul se vede clar” nu stă lângă „e mișcată”', () => {
    const r = explainWhy({ ...base, sharpness: 20, contentNotes: ['closeUp'] }, none, tr);
    expect(r.sentence).not.toContain('se vede clar');
    expect(r.sentence).toContain('mișcată');
  });
  it('nu spune „nicio privire spre aparat” când omul chiar privește spre aparat', () => {
    const r = explainWhy({ ...base, status: 'rejected', bestSmile: 0.3, sharpness: 55, contentNotes: ['lookingAtCamera'] }, none, tr);
    expect(r.sentence).not.toContain('nicio privire');
    expect(r.sentence).not.toContain('nu are un subiect clar');
    expect(r.sentence).toContain('nu văd un cusur anume');
  });
  it('o poză cu oameni pusă la Nu păstrez nu primește niciodată „nu are un subiect clar”', () => {
    const noteSets: NonNullable<WhySignals['contentNotes']>[] = [[], ['lookingAway'], ['eyesDown'], ['smallSubject', 'noSmile'], ['cutOff'], ['lookingAtCamera'], ['smiling', 'closeUp']];
    for (const contentNotes of noteSets)
      for (const bestSmile of [0, 0.3, 0.8])
        for (const sharpness of [20, 55, 85]) {
          const r = explainWhy({ ...base, status: 'rejected', aiScore: 30, bestSmile, sharpness, contentNotes }, none, tr);
          expect(r.sentence, JSON.stringify({ contentNotes, bestSmile, sharpness })).not.toContain('nu are un subiect clar');
          expect(r.sentence).not.toContain('!');
        }
  });
  it('copil în picioare, față prea mică pentru detector, etichetat „child”: nu „nu are un subiect clar” (raportat cu video)', () => {
    const r = explainWhy({ ...base, status: 'rejected', aiScore: 45, faceCount: 0, bestSmile: 0, sharpness: 60, contentNotes: [], sceneTags: ['child', 'christmas tree'] }, none, tr);
    expect(r.sentence).not.toContain('nu are un subiect clar');
  });
  it('în engleză există toate textele noi', () => {
    const enTr = trOf(en as Record<string, string>);
    for (const n of ['faceHidden', 'peopleFar', 'eyesDown', 'lookingAway', 'smallSubject', 'cutOff', 'strangers', 'noSmile', 'tightHead', 'lookingAtCamera', 'closeUp', 'smiling', 'wholeFrame'])
      expect(enTr(`lx.note.${n}`)).not.toContain('!');
    expect(enTr('lx.why.peopleFallbackDrop')).not.toContain('!');
  });

  it('spune concret ce e în poză, iar „genul de poză pe care o păstrezi” vine la urmă (raportat: text standard)', () => {
    const r = explainWhy({ ...base, sceneTags: ['christmas tree', 'child'], ruleOfThirds: 0.8, avgEyeContact: 0.7 }, { loved: [], keptSubject: true }, tr);
    expect(r.sentence.startsWith('Am păstrat-o: zâmbește spre aparat, lângă bradul de Crăciun')).toBe(true);
    expect(r.sentence).not.toMatch(/^Am păstrat-o: e genul de poză/);
  });
});

describe('reasonOnly: motivul de pe cardul de sortare', () => {
  it('scoate „Am păstrat-o”, verdictul fiind scris deasupra', () => {
    expect(reasonOnly('Am păstrat-o: zâmbește și e clară.', tr)).toBe('Zâmbește și e clară.');
    expect(reasonOnly('Văd o fetiță. Am pus-o la Nu păstrez: e mișcată.', tr)).toBe('Văd o fetiță. E mișcată.');
    expect(reasonOnly('Am păstrat-o, deși e mișcată.', tr)).toBe('Deși e mișcată.');
  });
  it('la „Nu sunt sigur”, cusurul e primul, ca să nu se taie de pe card', () => {
    expect(reasonOnly('Am păstrat-o: zâmbește și lumina e bună, deși e mișcată.', tr, true)).toBe('E mișcată, dar zâmbește și lumina e bună.');
    expect(reasonOnly('Am păstrat-o: zâmbește, deși e mișcată.', tr)).toBe('Zâmbește, deși e mișcată.');
  });
  it('la „Nu sunt sigur” fără cusur, spune ce nu știe', () => {
    expect(reasonOnly('Cred că ai păstra-o: e clară.', tr, true)).toBe('E clară. Încă îți învăț gustul.');
  });
  it('ce a ales omul rămâne spus', () => {
    expect(reasonOnly('Ai păstrat-o: zâmbește.', tr)).toBe('Ai păstrat-o: zâmbește.');
  });
});
