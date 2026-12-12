"""Capture the frames used in Keystone's demo video.

Runs the real page and answers like a real student: correct everywhere except
the two items that hide a percentage-change mistake, so the attribution panel
has something true to show.
"""
import os, sys, json, subprocess, time
os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.sysroot/usr/lib/x86_64-linux-gnu')
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'shots')
PORT = 8771
os.makedirs(OUT, exist_ok=True)


def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(0.6)
    shots = []
    try:
        with sync_playwright() as pw:
            b = pw.chromium.launch()
            pg = b.new_page(viewport={'width': 1440, 'height': 940}, device_scale_factor=2)
            pg.goto(f'http://localhost:{PORT}/index.html')
            pg.wait_for_selector('#start')
            pg.wait_for_timeout(300)
            pg.screenshot(path=f'{OUT}/k0.png')
            shots.append('k0')

            pg.click('#start')
            for i in range(5):
                pg.wait_for_selector('.opt')
                pg.wait_for_timeout(250)
                info = pg.evaluate("""() => {
                  const stem = document.querySelector('.stem').textContent;
                  const item = window.COURSE.items.find(x => x.q === stem);
                  return item ? {a: item.a, c: item.c, id: item.id, reqs: item.reqs} : null;
                }""")
                # A student with a real gap: three misses, two solid answers.
                wrong = len(info.get('reqs', [])) >= 2 if 'reqs' in info else i < 3
                print('item', i + 1, info)
                idx = 0 if wrong else info['a']
                if i == 0:
                    pg.screenshot(path=f'{OUT}/k1.png'); shots.append('k1')
                pg.query_selector_all('.opt')[idx].click()
                pg.wait_for_selector('.feedback')
                pg.wait_for_timeout(350)
                if i == 0 or wrong:
                    pg.screenshot(path=f'{OUT}/k_fb{i}.png'); shots.append(f'k_fb{i}')
                pg.click('#next-q')
                pg.wait_for_timeout(250)

            pg.wait_for_selector('.keystone-gap')
            pg.wait_for_timeout(400)
            pg.screenshot(path=f'{OUT}/k2.png'); shots.append('k2')

            pg.click('#to-plan')
            pg.wait_for_selector('.steps')
            pg.wait_for_timeout(400)
            pg.screenshot(path=f'{OUT}/k3.png'); shots.append('k3')

            pg.click('.tab[data-view=map]')
            pg.wait_for_selector('.node')
            pg.query_selector_all('.node')[3].click()
            pg.wait_for_timeout(400)
            pg.screenshot(path=f'{OUT}/k4.png'); shots.append('k4')

            pg.click('.tab[data-view=evidence]')
            pg.click('#run-eval')
            pg.wait_for_selector('table.eval', timeout=120000)
            pg.wait_for_timeout(400)
            pg.evaluate("window.scrollTo(0, 220)")
            pg.wait_for_timeout(300)
            pg.screenshot(path=f'{OUT}/k5.png'); shots.append('k5')

            report = pg.inner_text('#view-evidence')
            print('EVAL:', ' '.join(report.split())[:300])
            b.close()
    finally:
        srv.terminate()
    print('frames:', shots)


main()
