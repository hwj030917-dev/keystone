"""Headless smoke test + stills for Keystone.
Usage: python3 tools/check.py [--stills]
Runs the real page in Chromium: start diagnostic, answer all five items,
follow the plan, run the 300-student evaluation, and fail loudly on any
console error or NaN on screen.
"""
import sys, os, json, subprocess, time
os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.sysroot/usr/lib/x86_64-linux-gnu')
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8731
STILLS = '--stills' in sys.argv

def serve():
    p = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT,
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(0.6)
    return p

def main():
    srv = serve()
    errors, logs = [], []
    try:
        with sync_playwright() as pw:
            b = pw.chromium.launch()
            pg = b.new_page(viewport={'width': 1440, 'height': 1000}, device_scale_factor=2)
            pg.on('console', lambda m: (errors.append(m.text) if m.type == 'error' else logs.append(m.text)))
            pg.on('pageerror', lambda e: errors.append(str(e)))
            pg.goto(f'http://localhost:{PORT}/index.html')
            pg.wait_for_selector('#start', timeout=8000)
            pg.screenshot(path=os.path.join(ROOT, 'docs', '01-intro.png'), full_page=True) if STILLS else None

            # Answer five items: miss the first, third and fifth (option B every
            # time is wrong on some items on purpose - a real learner pattern).
            pg.click('#start')
            for i in range(5):
                pg.wait_for_selector('.opt')
                opts = pg.query_selector_all('.opt')
                assert len(opts) == 4, f'item {i} has {len(opts)} options'
                pick = [0, 1, 0, 2, 1][i]
                opts[pick].click()
                pg.wait_for_selector('.feedback')
                if STILLS and i == 0:
                    pg.screenshot(path=os.path.join(ROOT, 'docs', '02-attribution.png'), full_page=True)
                pg.click('#next-q')
            pg.wait_for_selector('.keystone-gap', timeout=5000)
            if STILLS:
                pg.screenshot(path=os.path.join(ROOT, 'docs', '03-diagnosis.png'), full_page=True)

            # Fingerprint of the diagnosis on screen
            report = pg.inner_text('#view-diagnose')
            print('--- REPORT ---')
            print(report[:900])

            pg.click('#to-plan')
            pg.wait_for_selector('.steps', timeout=5000)
            plan_txt = pg.inner_text('#view-plan')
            print('--- PLAN ---')
            print(plan_txt[:700])
            if STILLS:
                pg.screenshot(path=os.path.join(ROOT, 'docs', '04-plan.png'), full_page=True)

            pg.click('.tab[data-view=map]')
            pg.wait_for_selector('.node')
            nodes = pg.query_selector_all('.node')
            assert len(nodes) == 26, f'{len(nodes)} nodes drawn'
            pg.query_selector_all('.node')[4].click()
            if STILLS:
                pg.screenshot(path=os.path.join(ROOT, 'docs', '05-map.png'), full_page=True)

            pg.click('.tab[data-view=evidence]')
            pg.click('#run-eval')
            pg.wait_for_selector('table.eval', timeout=120000)
            ev = pg.inner_text('#eval-out')
            print('--- EVAL ---')
            print(ev[:900])
            if STILLS:
                pg.screenshot(path=os.path.join(ROOT, 'docs', '06-evidence.png'), full_page=True)

            pg.click('.tab[data-view=method]')
            pg.wait_for_selector('.method')

            body = pg.inner_text('body')
            for bad in ('NaN', 'undefined', 'Infinity', 'null%'):
                if bad in body:
                    errors.append(f'found "{bad}" in page text')
            b.close()
    finally:
        srv.terminate()
    print('--- CONSOLE ERRORS ---')
    print(json.dumps(errors, indent=1))
    if errors:
        sys.exit(1)
    print('OK: no console errors')

main()
