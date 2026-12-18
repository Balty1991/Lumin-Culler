import importlib.util, os, sys
RC = sys.argv[1]; SCR = sys.argv[2]; OUT = sys.argv[3]
os.environ['LUMIN_PROMO_SCREENS'] = SCR
os.chdir(RC)
spec = importlib.util.spec_from_file_location('promo', os.path.join(RC, 'scripts/store-promo.py'))
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
from PIL import Image
T = {
 'ro': [
  (1, 'hero', 'today.png', ('AI-ul tău de poze', 'Sortează pozele ca tine', {'ca', 'tine'}, 'Păstrează amintirile, pune deoparte restul. Un minut pe zi.')),
  (2, 'serii', 'series.png', ('Serii', 'Din 4 la fel, rămâne cea mai bună', {'cea', 'mai', 'bună'}, 'Celelalte trec deoparte. Nimic nu se șterge fără tine.')),
  (3, 'swipe', 'sort.png', ('Alege ca tine', 'Păstrez sau nu, dintr-un gest', {'gest'}, 'Fiecare alegere îl învață gustul tău.')),
  (6, 'ghicit', 'today2.png', ('AI-ul tău', 'Alege deja în locul tău', {'locul', 'tău'}, 'Verifici ce a ales și vezi cât de bine te cunoaște.')),
 ],
 'en': [
  (1, 'hero', 'today.png', ('Your photo AI', 'Sorts your photos like you', {'like', 'you'}, 'Keep the memories, set the rest aside. One minute a day.')),
  (2, 'serii', 'series.png', ('Bursts', 'Of 4 alike, the best one stays', {'best', 'one'}, 'The others go aside. Nothing is deleted without you.')),
  (3, 'swipe', 'sort.png', ('Picks like you', 'Keep or not, in one swipe', {'swipe'}, 'Every choice teaches it your taste.')),
  (6, 'ghicit', 'today2.png', ('Your AI', 'It already picks for you', {'picks'}, 'Check its picks and see how well it knows you.')),
 ]}
for lang, rows in T.items():
    os.makedirs(f'{OUT}/{lang}', exist_ok=True)
    for n, key, scr, txt in rows:
        bg = m.baza.fundal().convert('RGBA')
        y = m.headline(bg, *txt)
        top = y + 50
        avail = m.H - top - 150
        ph = m.phone(scr, 600, lang)
        if ph.height > avail:
            ph = m.phone(scr, round(600 * avail / ph.height) - 2, lang)
        m.shadowed(bg, ph, (m.W - ph.width) // 2, top, blur=44, alpha=190)
        m.footer(bg)
        p = f'{OUT}/{lang}/{n:02d}-{key}.png'
        bg.convert('RGB').save(p); print(p)
