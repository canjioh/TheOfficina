"""Genera le icone del sito: ingranaggio arancio su quadrato grafite.

Uscite (nella cartella TheOfficina):
    favicon.svg, favicon.ico (16/32/48), apple-touch-icon.png (180),
    assets/icons/icon-192.png, icon-512.png, icon-maskable-512.png, site.webmanifest
Richiede Pillow:  python assets/genera_favicon.py
"""
import json
from math import cos, sin, pi
from pathlib import Path

from PIL import Image, ImageDraw

RADICE = Path(__file__).resolve().parent.parent
ICONE = RADICE / "assets" / "icons"

FONDO = "#2b3036"
ARANCIO = "#e8943a"
DENTI = 8
R_TESTA, R_PIEDE, R_FORO = 23.5, 17.0, 7.0      # in unità di un quadrato 64×64
ANGOLO = 14                                      # raggio degli angoli del fondo


def profilo(cx=32.0, cy=32.0, scala=1.0):
    passo = 2 * pi / DENTI
    pts = []
    for j in range(DENTI):
        a = j * passo - pi / 2
        for r, k in ((R_PIEDE, -0.29), (R_TESTA, -0.17), (R_TESTA, 0.17), (R_PIEDE, 0.29), (R_PIEDE, 0.71)):
            pts.append((cx + scala * r * cos(a + k * passo), cy + scala * r * sin(a + k * passo)))
    return pts


def svg():
    d = "M" + " L".join(f"{x:.2f} {y:.2f}" for x, y in profilo()) + " Z"
    foro = (f"M{32 + R_FORO} 32 A{R_FORO} {R_FORO} 0 1 0 {32 - R_FORO} 32 "
            f"A{R_FORO} {R_FORO} 0 1 0 {32 + R_FORO} 32 Z")
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
            f'<rect width="64" height="64" rx="{ANGOLO}" fill="{FONDO}"/>'
            f'<path fill-rule="evenodd" fill="{ARANCIO}" d="{d} {foro}"/></svg>\n')


def png(lato, arrotondato=True, margine=1.0):
    """Disegna a 8x e riduce: bordi puliti anche a 16 px.
    margine < 1 rimpicciolisce l'ingranaggio (zona sicura delle icone 'maskable')."""
    k = 8
    L = lato * k
    s = L / 64
    img = Image.new("RGBA", (L, L), (0, 0, 0, 0))
    g = ImageDraw.Draw(img)
    if arrotondato:
        g.rounded_rectangle((0, 0, L - 1, L - 1), radius=ANGOLO * s, fill=FONDO)
    else:
        g.rectangle((0, 0, L, L), fill=FONDO)
    g.polygon([(x * s, y * s) for x, y in profilo(32, 32, margine)], fill=ARANCIO)
    rf = R_FORO * margine * s
    g.ellipse((L / 2 - rf, L / 2 - rf, L / 2 + rf, L / 2 + rf), fill=FONDO)
    return img.resize((lato, lato), Image.LANCZOS)


def main():
    ICONE.mkdir(parents=True, exist_ok=True)
    (RADICE / "favicon.svg").write_text(svg(), encoding="utf-8")
    png(256).save(RADICE / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
    png(180, arrotondato=False).save(RADICE / "apple-touch-icon.png")   # iOS arrotonda da solo
    png(192).save(ICONE / "icon-192.png")
    png(512).save(ICONE / "icon-512.png")
    png(512, arrotondato=False, margine=0.78).save(ICONE / "icon-maskable-512.png")
    manifest = {
        "name": "TheOfficina",
        "short_name": "TheOfficina",
        "description": "Meccanica del motore e dell'automobile: simulatori e appunti.",
        "lang": "it",
        "start_url": "./index.html",
        "scope": "./",
        "display": "standalone",
        "background_color": FONDO,
        "theme_color": FONDO,
        "icons": [
            {"src": "assets/icons/icon-192.png", "sizes": "192x192", "type": "image/png"},
            {"src": "assets/icons/icon-512.png", "sizes": "512x512", "type": "image/png"},
            {"src": "assets/icons/icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"},
        ],
    }
    (RADICE / "site.webmanifest").write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print("Icone generate in", RADICE)


if __name__ == "__main__":
    main()
