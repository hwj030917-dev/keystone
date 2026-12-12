import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from video_lib import ROOT, SHOTS, scene, card, compose

S = lambda n: os.path.join(SHOTS, n + '.png')

scenes = []
scenes.append(card(0, 5.5, 'KEYSTONE', 'Your wrong answer rarely lives where you think it does.',
                   'CONSTRUCTED 2026  ·  UNDERSTAND & DIAGNOSE'))
scenes.append(scene(1, S('k0'), 9.0,
    'Every tool tells you what you got wrong. Keystone asks where the wrong answer came from.'))
scenes.append(scene(2, S('k1'), 6.5,
    'Five questions, each chosen to separate the explanations still standing.'))
scenes.append(scene(3, S('k_fb4'), 12.0,
    'One miss. The question says equilibrium — the blame model says otherwise.'))
scenes.append(scene(4, S('k2'), 10.0,
    'After five answers: one keystone concept, and the share of the paper that rests on it.'))
scenes.append(scene(5, S('k3'), 12.0,
    'Forty minutes, priced per mark. Repair the foundation; its children come with it.'))
scenes.append(scene(6, S('k4'), 10.0,
    'The map: a weak prerequisite caps everything downstream, however well you studied it.'))
scenes.append(scene(7, S('k5'), 12.5,
    '300 simulated students, same 45 minutes: 69.0% against 66.7% rereading — 70% of the oracle gain.'))
scenes.append(card(8, 4.5, 'Keystone',
                   'github.com/hwj030917-dev/keystone', 'An honest projection, not a promise'))

compose(scenes, 'demo.mp4')
