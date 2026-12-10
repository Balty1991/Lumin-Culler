"""
Capturile „pro” pentru fișa Play: fiecare imagine spune UN beneficiu, cu un ecran real din
aplicație și, unde ajută, o ilustrație a ce face AI-ul (pozele unei serii cu verdictul lor).

De ce nu doar ecranul pus în ramă (scripts/store-screenshots.py): în magazin oamenii se uită
~2 secunde la fiecare imagine. Un titlu scurt, cu un cuvânt colorat, și o imagine care se
înțelege fără să citești interfața (4 poze cu tortul, una cu „Cea mai bună”) vând mai bine
decât un ecran micșorat. Etichetele din ilustrații sunt chiar cele din aplicație.

Rulează:
  LUMIN_PROMO_PHOTOS=<pozele de prezentare> LUMIN_PROMO_SCREENS=<ecranele, pe limbi> \\
    python3 scripts/store-promo.py [ro] [en]
Pozele de prezentare sunt generate (fără oameni reali), ca în antetul store-screenshots.py.
"""
import importlib.util
import os
import sys
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont, ImageOps

_spec = importlib.util.spec_from_file_location('baza', os.path.join(os.path.dirname(__file__), 'store-screenshots.py'))
baza = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(baza)

W, H = 1080, 1920
PHOTOS = os.environ.get('LUMIN_PROMO_PHOTOS', '')
SCREENS = os.environ.get('LUMIN_PROMO_SCREENS', '')
OUT = 'store/screenshots-pro'
WHITE = (247, 248, 252)
SUB = (176, 182, 198)
PINK = (255, 112, 160)
GREEN = (74, 214, 140)
RED = (255, 98, 98)
AMBER = (255, 196, 84)

BOLD, MED = baza.pregateste_fonturile()


def font(size, bold=True):
    return ImageFont.truetype(BOLD if bold else MED, size)


def photo(name, w, h):
    im = Image.open(os.path.join(PHOTOS, name)).convert('RGB')
    return ImageOps.fit(im, (w, h), Image.LANCZOS, centering=(0.5, 0.4))


def shadowed(bg, im, x, y, r=34, blur=36, alpha=170, dy=26):
    """Lipește `im` (RGBA rotunjit) cu umbră moale dedesubt."""
    pad = blur * 3
    sh = Image.new('RGBA', (im.width + pad * 2, im.height + pad * 2), (0, 0, 0, 0))
    sh.paste((0, 0, 0, alpha), (pad, pad + dy, pad + im.width, pad + dy + im.height), im.split()[3])
    sh = sh.filter(ImageFilter.GaussianBlur(blur))
    bg.paste(sh, (x - pad, y - pad), sh)
    bg.paste(im, (x, y), im)


SYMBOLS = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'


def pill(text, color, size=34, fg=(12, 8, 12), icon=''):
    """Eticheta rotunjită; simbolul (✓ ✕ ★ ≈) cu un font care îl are, textul cu fontul aplicației."""
    f = font(size)
    fi = ImageFont.truetype(SYMBOLS, size)
    d = ImageDraw.Draw(Image.new('RGB', (1, 1)))
    iw = int(d.textlength(icon, font=fi)) + (size // 2 if text else 0) if icon else 0
    w = int(d.textlength(text, font=f)) + iw + size * 2 if text else iw + size * 2
    h = int(size * 2.0)
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    dd = ImageDraw.Draw(im)
    dd.rounded_rectangle([0, 0, w - 1, h - 1], h // 2, fill=color + (255,))
    if icon:
        dd.text((size, (h - size * 1.2) / 2), icon, font=fi, fill=fg)
    if text:
        dd.text((size + iw, (h - size * 1.25) / 2), text, font=f, fill=fg)
    return im


def card(name, w, h, verdict=None, dim=False, border=None, r=34):
    im = photo(name, w, h)
    if dim:
        im = ImageEnhance.Brightness(im).enhance(0.55)
    out = baza.rotunjeste(im, r)
    if border:
        ImageDraw.Draw(out).rounded_rectangle([2, 2, w - 3, h - 3], r, outline=border, width=8)
    if verdict:
        text, color, icon = verdict
        p = pill(text, color, 34, icon=icon)
        out.paste(p, (22, 22 if dim else h - p.height - 22), p)
    return out


def phone(screen_name, width, lang):
    im = Image.open(os.path.join(SCREENS, lang, screen_name)).convert('RGB')
    height = round(width * im.height / im.width)
    im = baza.rotunjeste(im.resize((width, height), Image.LANCZOS), 40)
    frame = 14
    body = Image.new('RGB', (width + frame * 2, height + frame * 2), (16, 10, 14))
    body = baza.rotunjeste(body, 56)
    ImageDraw.Draw(body).rounded_rectangle([0, 0, body.width - 1, body.height - 1], 56, outline=(96, 58, 78), width=3)
    body.paste(im, (frame, frame), im)
    return body


def headline(bg, kicker, title, accent, sub, y=96):
    """Eticheta mică, titlul mare (cu un cuvânt colorat) și o propoziție de dovadă."""
    d = ImageDraw.Draw(bg)
    baza.centrat(d, y, kicker.upper(), font(30), PINK, spatiere=5)
    y += 70
    f = font(88)
    for line in baza.randuri(d, title, f, W - 120):
        lat = d.textlength(line, font=f)
        x = (W - lat) / 2
        # Cuvântul accentuat, în roz; restul alb.
        for word in line.split(' '):
            color = PINK if word.strip('.,!?„”').lower() in accent else WHITE
            d.text((x, y), word, font=f, fill=color)
            x += d.textlength(word + ' ', font=f)
        y += 100
    y += 16
    for line in baza.randuri(d, sub, font(40, False), W - 160):
        baza.centrat(d, y, line, font(40, False), SUB)
        y += 54
    return y


def footer(bg):
    d = ImageDraw.Draw(bg)
    baza.centrat(d, H - 92, 'CHERRYPIC', font(30), (150, 120, 150), spatiere=6)


T = {
    'ro': {
        'hero': ('AI-ul tău de poze', 'Doar pozele bune rămân', {'bune'}, 'Alege din mii de poze ca tine, direct pe telefon.'),
        'best': ('Serii', 'Din 4 la fel, păstrez cea mai bună', {'cea', 'mai', 'bună'}, 'Pe celelalte le pun deoparte și îți spun de ce.'),
        'swipe': ('Alege ca tine', 'Învață gustul tău', {'gustul'}, 'Glisezi Păstrez sau Nu păstrez. Fiecare alegere îl face mai bun.'),
        'why': ('Fără cutie neagră', 'Îți spune de ce', {'de', 'ce'}, 'Și tu îi spui când greșește — dintr-o atingere.'),
        'aside': ('Ordine', 'Capturile nu-ți mai încurcă galeria', {'capturile'}, 'Bonuri, liste și capturi de ecran, puse deoparte singure.'),
        'memories': ('Amintiri', 'Anul tău 2026, într-un card', {'2026,'}, 'Cele mai reușite cadre te găsesc singure.'),
        'create': ('Creații', 'Colaje și coperte gata de trimis', {'gata'}, 'Pentru bunici, pentru prieteni, într-o atingere.'),
        'privacy': ('Confidențialitate', '100% pe telefonul tău', {'100%'}, 'Nicio poză nu pleacă nicăieri.'),
        'labels': {'keep': 'Păstrez', 'drop': 'Nu păstrez', 'best': 'Cea mai bună', 'blur': 'Mișcată', 'dark': 'Întunecată', 'same': 'Aproape la fel',
                   'aside': 'Pus deoparte', 'copy': 'Copie', 'cut': 'Capul tăiat', 'summary': ('4 poze', '1 păstrată'), 'checks': ['Fără cont', 'Fără reclame', 'AI-ul rulează pe telefon', 'Nimic nu se șterge fără tine']},
    },
    'en': {
        'hero': ('Your photo AI', 'Only the good photos stay', {'good'}, 'Picks from thousands of photos like you would, right on your phone.'),
        'best': ('Bursts', 'Of 4 alike, I keep the best one', {'best'}, 'The rest go aside, and I tell you why.'),
        'swipe': ('Picks like you', 'It learns your taste', {'taste'}, 'Swipe Keep or Don’t keep. Every choice makes it better.'),
        'why': ('No black box', 'It tells you why', {'why'}, 'And you tell it when it’s wrong — with one tap.'),
        'aside': ('Tidy', 'Screenshots stop cluttering your gallery', {'screenshots'}, 'Receipts, lists and screenshots, set aside on their own.'),
        'memories': ('Memories', 'Your 2026, in one card', {'2026,'}, 'Your best shots find you on their own.'),
        'create': ('Create', 'Collages and covers, ready to send', {'ready'}, 'For grandparents and friends, in one tap.'),
        'privacy': ('Privacy', '100% on your phone', {'100%'}, 'No photo ever leaves it.'),
        'labels': {'keep': 'Keep', 'drop': 'Don’t keep', 'best': 'The best one', 'blur': 'Blurry', 'dark': 'Too dark', 'same': 'Near duplicate',
                   'aside': 'Set aside', 'copy': 'Copy', 'cut': 'Head cut off', 'summary': ('4 photos', '1 kept'), 'checks': ['No account', 'No ads', 'The AI runs on your phone', 'Nothing is deleted without you']},
    },
}


def save(bg, lang, n, key):
    footer(bg)
    os.makedirs(f'{OUT}/{lang}', exist_ok=True)
    path = f'{OUT}/{lang}/{n:02d}-{key}.png'
    bg.convert('RGB').save(path)
    print(path)


def s_hero(lang):
    t = T[lang]; L = t['labels']
    bg = baza.fundal().convert('RGBA')
    y = headline(bg, *t['hero'])
    # Un evantai de poze, fiecare cu verdictul ei: păstratele în față, cele scoase în spate.
    top = y + 90
    shots = [
        ('IMG_12c.jpg', (L['blur'], RED, '✕'), True, -8, 20, top - 10),
        ('IMG_01d.jpg', (L['dark'], RED, '✕'), True, 8, 590, top - 20),
        ('IMG_29.jpg', (L['keep'], GREEN, '✓'), False, -5, 40, top + 640),
        ('IMG_32.jpg', (L['keep'], GREEN, '✓'), False, 5, 590, top + 620),
        ('IMG_01.jpg', (L['keep'], GREEN, '✓'), False, 0, 325, top + 330),
    ]
    for name, verdict, dim, rot, x, yy in shots:
        c = card(name, 430, 540, verdict, dim=dim, border=GREEN if not dim else None)
        c = c.rotate(rot, resample=Image.BICUBIC, expand=True)
        shadowed(bg, c, x, yy)
    save(bg, lang, 1, 'hero')


def s_best(lang):
    """Cea mai bună, mare, sus; dedesubt cele trei cadre scoase, fiecare cu defectul ei vizibil."""
    t = T[lang]; L = t['labels']
    bg = baza.fundal().convert('RGBA')
    y = headline(bg, *t['best'])
    top = y + 80
    big_w, big_h = 800, 700
    c = card('IMG_01.jpg', big_w, big_h, (L['keep'], GREEN, '✓'), border=PINK, r=40)
    x = (W - big_w) // 2
    shadowed(bg, c, x, top, blur=44, alpha=190)
    p = pill(L['best'], PINK, 40, icon='★')
    bg.paste(p, (x + (big_w - p.width) // 2, top - p.height // 2), p)
    small_w, small_h, gap = 300, 360, 30
    x0 = (W - small_w * 3 - gap * 2) // 2
    yy = top + big_h + 70
    for i, (name, label) in enumerate([('IMG_01c.jpg', L['blur']), ('IMG_01d.jpg', L['dark']), ('IMG_01b.jpg', L['cut'])]):
        sc = card(name, small_w, small_h, r=28)
        ImageDraw.Draw(sc).rounded_rectangle([2, 2, small_w - 3, small_h - 3], 28, outline=RED, width=6)
        px = x0 + i * (small_w + gap)
        shadowed(bg, sc, px, yy, blur=26)
        lp = pill(label, RED, 30, icon='✕')
        bg.paste(lp, (px + (small_w - lp.width) // 2, yy + small_h - lp.height // 2), lp)
    # „4 poze → 1 păstrată”: săgeata din fontul cu simboluri, textul cu al aplicației.
    d = ImageDraw.Draw(bg)
    left, right = L['summary']
    f, fa = font(46), ImageFont.truetype(SYMBOLS, 46)
    parts = [(left + '  ', f, WHITE), ('→', fa, PINK), ('  ' + right, f, GREEN)]
    total = sum(d.textlength(t_, font=f_) for t_, f_, _ in parts)
    x = (W - total) / 2
    ys = yy + small_h + 58
    for t_, f_, c_ in parts:
        d.text((x, ys), t_, font=f_, fill=c_)
        x += d.textlength(t_, font=f_)
    save(bg, lang, 2, 'serii')


def s_phone(lang, n, key, screen, width=640):
    t = T[lang]
    bg = baza.fundal().convert('RGBA')
    y = headline(bg, *t[key])
    ph = phone(screen, width, lang)
    avail = H - (y + 60) - 130
    if ph.height > avail:
        ph = phone(screen, round(width * avail / ph.height), lang)
    shadowed(bg, ph, (W - ph.width) // 2, y + 60, blur=44, alpha=190)
    save(bg, lang, n, key)


def s_aside(lang):
    t = T[lang]; L = t['labels']
    bg = baza.fundal().convert('RGBA')
    y = headline(bg, *t['aside'])
    top = y + 90
    # Stânga: capturile și bonul, puse deoparte. Dreapta: pozele care contează, rămase în galerie.
    for i, (name, rot) in enumerate([('Screenshot_20261210-093012.png', -7), ('IMG_bon.jpg', 4), ('Screenshot_20261210-121544.png', -2)]):
        c = card(name, 380, 640, dim=True, r=30)
        c = c.rotate(rot, resample=Image.BICUBIC, expand=True)
        shadowed(bg, c, 40 + i * 30, top + i * 120)
    p = pill(L['aside'], AMBER, 40, icon='↓')
    shadowed(bg, p, 70, top + 560, blur=18, alpha=140, dy=8)
    for i, name in enumerate(['IMG_17.jpg', 'IMG_09.jpg', 'IMG_29.jpg']):
        c = card(name, 420, 340, (L['keep'], GREEN, '✓') if i == 0 else None, border=GREEN, r=28)
        shadowed(bg, c, 600, top + i * 370)
    save(bg, lang, 5, 'deoparte')


def s_create(lang):
    t = T[lang]
    bg = baza.fundal().convert('RGBA')
    y = headline(bg, *t['create'])
    a = phone('create.png', 470, lang).rotate(6, resample=Image.BICUBIC, expand=True)
    b = phone('cover.png', 500, lang).rotate(-4, resample=Image.BICUBIC, expand=True)
    shadowed(bg, a, 470, y + 120, blur=40)
    shadowed(bg, b, 50, y + 60, blur=44, alpha=200)
    save(bg, lang, 7, 'creatii')


def s_privacy(lang):
    t = T[lang]; L = t['labels']
    bg = baza.fundal().convert('RGBA')
    y = headline(bg, *t['privacy'])
    ph = phone('today.png', 430, lang)
    shadowed(bg, ph, 50, y + 90, blur=44)
    d = ImageDraw.Draw(bg)
    yy = y + 200
    for line in L['checks']:
        p = pill('', GREEN, 30, icon='✓')
        bg.paste(p, (540, yy), p)
        x = 540 + p.width + 18
        rows = baza.randuri(d, line, font(42), W - x - 40)
        for k, r in enumerate(rows):
            d.text((x, yy + 4 + k * 52), r, font=font(42), fill=WHITE)
        yy += max(130, 52 * len(rows) + 70)
    save(bg, lang, 8, 'privat')


if __name__ == '__main__':
    for lang in sys.argv[1:] or ['ro', 'en']:
        s_hero(lang)
        s_best(lang)
        s_phone(lang, 3, 'swipe', 'sort.png')
        s_phone(lang, 4, 'why', 'why.png')
        s_aside(lang)
        s_phone(lang, 6, 'memories', 'year.png')
        s_create(lang)
        s_privacy(lang)
