// Seteaza tema inainte de orice randare, ca sa nu clipeasca tema gresita o
// fractiune de secunda la incarcare (FOUC) — citeste direct localStorage,
// fara sa astepte bootstrap-ul React/Zustand. Extras din index.html (script
// inline) ca sa poata ramane 'script-src' fara 'unsafe-inline' in CSP.
//
// 'auto' e rezolvat cu EXACT aceeasi logica ca resolveTheme din state/theme.ts:
// intai setarea de sistem (prefers-color-scheme), si doar daca sistemul nu spune
// nimic se cade pe intervalul orar fix 7:00-19:59. Duplicarea e deliberata —
// scriptul asta trebuie sa ruleze independent, inainte de orice modul JS — dar
// TREBUIE sa ramana in sincron: daca cele doua ar da raspunsuri diferite, pagina
// s-ar randa cu o tema si ar sari la alta in momentul in care porneste React,
// adica exact palpairea pe care acest fisier exista ca sa o previna.
(function () {
  try {
    var stored = localStorage.getItem('lumin-theme');
    var isLight = stored === 'light';
    if (stored === 'auto') {
      // Doua interogari separate, nu una negata: e singura cale de a distinge
      // "sistemul cere luminos" de "sistemul nu spune nimic" — ambele dau false
      // la interogarea pentru intunecat.
      var mm = typeof matchMedia === 'function' ? matchMedia : null;
      if (mm && mm('(prefers-color-scheme: dark)').matches) isLight = false;
      else if (mm && mm('(prefers-color-scheme: light)').matches) isLight = true;
      else {
        var hour = new Date().getHours();
        isLight = hour >= 7 && hour < 20;
      }
    }
    if (isLight) document.documentElement.dataset.theme = 'light';

    // theme-color, nu doar data-theme: pe Android (WebView/PWA) meta-ul asta
    // coloreaza bara de status si bara de navigare a SISTEMULUI. Pana acum era
    // atins doar de applyTheme (state/theme.ts), care ruleaza cand utilizatorul
    // SCHIMBA tema — deci la fiecare pornire in tema luminoasa aplicatia era
    // deschisa, dar barele sistemului ramaneau negre, pana cand comutai tema
    // manual inainte si inapoi. Valorile trebuie sa ramana identice cu cele din
    // applyTheme; vezi nota de sincronizare de mai sus.
    // Paleta (state/palette.ts): implicit „cherry”, culorile iconiței. „phone”
    // pune ultimele culori Material You citite, ca să nu clipească.
    var palette = localStorage.getItem('lumin-palette') || 'cherry';
    var root = document.documentElement;
    root.setAttribute('data-palette', palette === 'aurora' ? 'aurora' : 'cherry');
    if (palette === 'phone') {
      try {
        var c = JSON.parse(localStorage.getItem('lumin-phone-colors') || 'null');
        if (c) {
          var hex = function (h) { var n = parseInt(h.slice(1), 16); return ((n >> 16) & 255) + ' ' + ((n >> 8) & 255) + ' ' + (n & 255); };
          var a = isLight ? c.accent1['600'] : c.accent1['200'];
          var b = isLight ? c.accent3['600'] : c.accent3['200'];
          var mid = isLight ? c.accent2['500'] : c.accent2['200'];
          root.style.setProperty('--accent', a);
          root.style.setProperty('--accent-2', b);
          root.style.setProperty('--accent-rgb', hex(a));
          root.style.setProperty('--accent-2-rgb', hex(b));
          root.style.setProperty('--brand-grad', 'linear-gradient(120deg, ' + a + ' 0%, ' + mid + ' 50%, ' + b + ' 100%)');
          // Designul nou (--rc-*): aceleași reguli ca phoneRcVars din state/palette.ts.
          var lum = function (h) { var n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }).reduce(function (acc, v, i) { return acc + v * [0.2126, 0.7152, 0.0722][i]; }, 0); };
          var con = function (x, y) { var p = lum(x), q = lum(y); return (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05); };
          var pill = c.accent1['700'], acc = c.accent1['200'], ink = '#14111a';
          root.setAttribute('data-palette-src', 'phone');
          if (con('#ffffff', pill) >= 4.5) { root.style.setProperty('--rcp-pill', pill); root.style.setProperty('--rcp-pill-rgb', hex(pill)); }
          if (con(ink, acc) >= 4.5) {
            root.style.setProperty('--rcp-accent', acc); root.style.setProperty('--rcp-accent-rgb', hex(acc));
            root.style.setProperty('--rcp-accent-ink', ink);
            root.style.setProperty('--rcp-accent-dim', con(pill, acc) >= 4.5 ? pill : ink);
          }
        }
      } catch (e2) {}
    }
    var cherry = palette !== 'aurora';
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', isLight ? (cherry ? '#f7f2ea' : '#eff4f8') : (cherry ? '#100d0b' : '#0a0f15'));
  } catch (e) {}
})();

// Pornirea arată doar sigla (raportat: o poză apărea o clipă sub iconiță, după sigla nativă).
// Poza salvată de versiunile anterioare se șterge, ca să nu ocupe loc.
(function () {
  try { localStorage.removeItem('cp.splash'); localStorage.removeItem('cp.splash.id'); } catch (e) {}
})();
