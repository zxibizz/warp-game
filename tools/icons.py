"""Draws the game's icons with the ship of the 0.1–0.3 fights (drawShip of view.js up to v0.3.0; the duel's view.js has no such function — to redraw, take view.js from the tag v0.3.0): pwpy tools/icons.py [game-kit checkout]

The ship flying up through space, full bleed (the icons are maskable: the picture keeps inside the middle 80 %,
which every launcher shape keeps). Writes public/icons/*.png.
"""
import base64
import pathlib
import sys

KIT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parents[2] / 'game-kit')
sys.path.insert(0, str(KIT / 'e2e'))
from common import serve  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

GAME = pathlib.Path(__file__).resolve().parents[1]
JS = '''async ([size, inner]) => {
  const { drawShip } = await import('./view.js');
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  const sky = ctx.createLinearGradient(0, 0, 0, size);
  sky.addColorStop(0, '#0a0e26'); sky.addColorStop(1, '#27357a');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, size, size);
  const glow = ctx.createRadialGradient(size * 0.5, size * 0.62, 0, size * 0.5, size * 0.62, size * 0.6);
  glow.addColorStop(0, 'rgba(120, 170, 255, .45)'); glow.addColorStop(1, 'rgba(120, 170, 255, 0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, size, size);
  const h = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  ctx.strokeStyle = '#ffffff'; ctx.lineCap = 'round';
  for (let i = 0; i < 26; i++) {   // stars streaking past: the jump
    const x = h(i) * size, y = h(i + 50) * size, l = (0.03 + 0.09 * h(i + 9)) * size;
    ctx.globalAlpha = 0.25 + 0.5 * h(i + 3); ctx.lineWidth = Math.max(1, size * 0.008);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + l); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const u = (size * inner) / 1.15;   // the ship is about a unit wide and 1.15 tall with its flame
  ctx.setTransform(u, 0, 0, -u, size / 2, size / 2 + 0.06 * u);
  ctx.lineJoin = 'round';
  drawShip(ctx, { weapon: 'blaster', weaponLvl: 1, engine: 'dash', shield: 'accu' }, 0.02, { flame: 1.1 });
  return cv.toDataURL('image/png');
}'''

with sync_playwright() as p, serve(GAME) as base:
    page = p.chromium.launch().new_page()
    page.goto(base + '/manifest.webmanifest')   # a page of the origin at its root, for the modules
    for name, size, inner in [('icon-512.png', 512, 0.62), ('icon-192.png', 192, 0.62), ('apple-touch-icon.png', 180, 0.7), ('favicon-64.png', 64, 0.86)]:
        url = page.evaluate(JS, [size, inner])
        (GAME / 'public/icons' / name).write_bytes(base64.b64decode(url.split(',', 1)[1]))
        print(name)
