"""Genera i loghi SVG di TheOfficina (logo_camma.svg, logo_epicicloide.svg, logo_cambio_manuale.svg).

I disegni sono calcolati, non a mano: modificare i parametri qui sotto e rilanciare
    python assets/genera_loghi.py
"""
from math import cos, sin, pi, radians
from pathlib import Path

QUI = Path(__file__).resolve().parent

ARANCIO = "#e8943a"
BLU = "#4fb0e0"
GRIGIO = "#8a929c"


def f(x):
    return f"{x:.2f}".rstrip("0").rstrip(".")


def pt(cx, cy, r, a):
    """Punto in coordinate SVG (y verso il basso), angolo a in radianti antiorario da destra."""
    return cx + r * cos(a), cy - r * sin(a)


def percorso(punti, chiuso=True):
    d = "M" + " L".join(f"{f(x)} {f(y)}" for x, y in punti)
    return d + (" Z" if chiuso else "")


# ---------------------------------------------------------------- ruote dentate
def ruota_esterna(cx, cy, z, m, fase=0.0):
    """Profilo dentato semplificato (dente trapezio) di una ruota esterna."""
    rp = z * m / 2
    rt, rf = rp + m, rp - 1.25 * m
    passo = 2 * pi / z
    punti = []
    for j in range(z):
        a = fase + j * passo
        # semiampiezze angolari: piede, testa
        punti += [pt(cx, cy, rf, a - 0.30 * passo), pt(cx, cy, rt, a - 0.16 * passo),
                  pt(cx, cy, rt, a + 0.16 * passo), pt(cx, cy, rf, a + 0.30 * passo),
                  pt(cx, cy, rf, a + 0.70 * passo)]
    return percorso(punti)


def ruota_interna(cx, cy, z, m, fase=0.0):
    """Profilo dentato della corona (denti rivolti verso il centro)."""
    rp = z * m / 2
    rt, rf = rp - m, rp + 1.25 * m
    passo = 2 * pi / z
    punti = []
    for j in range(z):
        a = fase + j * passo
        punti += [pt(cx, cy, rf, a - 0.30 * passo), pt(cx, cy, rt, a - 0.16 * passo),
                  pt(cx, cy, rt, a + 0.16 * passo), pt(cx, cy, rf, a + 0.30 * passo),
                  pt(cx, cy, rf, a + 0.70 * passo)]
    return percorso(punti)


def cerchio_d(cx, cy, r):
    """Cerchio come percorso (per i fori con fill-rule evenodd)."""
    return (f"M{f(cx + r)} {f(cy)} A{f(r)} {f(r)} 0 1 0 {f(cx - r)} {f(cy)} "
            f"A{f(r)} {f(r)} 0 1 0 {f(cx + r)} {f(cy)} Z")


def logo_epicicloide():
    S = 200
    c = S / 2
    zs, zp, zr = 24, 12, 48           # zr = zs + 2 zp ; (zs+zr)/3 intero -> 3 satelliti equidistanti
    m = 3.1
    a_sat = (zs + zp) * m / 2         # interasse solare-satellite
    rr_est = zr * m / 2 + 1.25 * m + 6

    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {S} {S}" fill="none">',
           f'<title>Rotismo epicicloidale</title>']
    # corona: anello esterno liscio + dentatura interna
    out.append(f'<path fill-rule="evenodd" fill="{BLU}" fill-opacity=".14" stroke="{BLU}" stroke-width="2" '
               f'stroke-linejoin="round" d="{cerchio_d(c, c, rr_est)} {ruota_interna(c, c, zr, m)}"/>')
    # cerchio dei centri dei satelliti (portatreno), solo traccia
    out.append(f'<circle cx="{f(c)}" cy="{f(c)}" r="{f(a_sat)}" stroke="{GRIGIO}" stroke-width="1" '
               f'stroke-dasharray="6 3 1.5 3"/>')
    # satelliti
    for k in range(3):
        th = pi / 2 + k * 2 * pi / 3
        px, py = pt(c, c, a_sat, th)
        fase = th + pi + 0.5 * 2 * pi / zp          # vano rivolto verso il dente del solare
        out.append(f'<path fill="{BLU}" fill-opacity=".22" stroke="{BLU}" stroke-width="2" '
                   f'stroke-linejoin="round" d="{ruota_esterna(px, py, zp, m, fase)}"/>')
        out.append(f'<circle cx="{f(px)}" cy="{f(py)}" r="4.2" fill="#2b3036" stroke="{BLU}" stroke-width="2"/>')
    # solare con foro e linguetta
    out.append(f'<path fill-rule="evenodd" fill="{ARANCIO}" fill-opacity=".22" stroke="{ARANCIO}" stroke-width="2" '
               f'stroke-linejoin="round" d="{ruota_esterna(c, c, zs, m, pi / 2)} {cerchio_d(c, c, 9)}"/>')
    out.append(f'<rect x="{f(c - 2.5)}" y="{f(c - 12)}" width="5" height="5" fill="{ARANCIO}"/>')
    # assi
    out.append(f'<path stroke="{GRIGIO}" stroke-width="1" stroke-dasharray="10 3 2 3" '
               f'd="M{f(c)} 4 V{S - 4} M4 {f(c)} H{S - 4}"/>')
    out.append("</svg>")
    return "\n".join(out)


# ---------------------------------------------------------------- camma
def profilo_camma(cx, cy, r0, rn, d):
    """Camma a flanchi tangenti: cerchio base r0, cerchio di punta rn a distanza d, raccordati da rette."""
    from math import acos
    b = acos((r0 - rn) / d)                       # angolo dei punti di tangenza dall'asse
    p1 = (cx + r0 * sin(b), cy - r0 * cos(b))     # tangenza a destra sul cerchio base
    q1 = (cx + rn * sin(b), cy - d - rn * cos(b)) # tangenza a destra sul cerchio di punta
    q2 = (cx - rn * sin(b), cy - d - rn * cos(b))
    p2 = (cx - r0 * sin(b), cy - r0 * cos(b))
    return (f"M{f(p1[0])} {f(p1[1])} L{f(q1[0])} {f(q1[1])} "
            f"A{rn} {rn} 0 0 0 {f(q2[0])} {f(q2[1])} L{f(p2[0])} {f(p2[1])} "
            f"A{r0} {r0} 0 1 0 {f(p1[0])} {f(p1[1])} Z")


def logo_camma():
    S = 200
    cx, cy = 100, 130
    r0, h = 38, 36
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {S} {S}" fill="none">',
           '<title>Camma con punteria a piattello</title>']
    # profilo: lobo rivolto in alto (verso la punteria)
    rn = 15                                         # raggio del cerchio di punta
    profilo = profilo_camma(cx, cy, r0, rn, r0 + h - rn)
    # cerchio base tratteggiato
    out.append(f'<circle cx="{cx}" cy="{cy}" r="{r0}" stroke="{GRIGIO}" stroke-width="1" stroke-dasharray="4 3"/>')
    out.append(f'<path fill-rule="evenodd" fill="{ARANCIO}" fill-opacity=".18" stroke="{ARANCIO}" stroke-width="2.4" '
               f'stroke-linejoin="round" d="{profilo} {cerchio_d(cx, cy, 11)}"/>')
    # cava per linguetta
    out.append(f'<rect x="{cx - 3}" y="{cy - 15}" width="6" height="5" fill="{ARANCIO}"/>')
    # punteria a piattello (bicchiere) appoggiata sulla sommità del lobo
    top = cy - r0 - h
    out.append(f'<path stroke="{BLU}" stroke-width="2.4" stroke-linejoin="round" fill="{BLU}" fill-opacity=".18" '
               f'd="M{cx - 30} {top} H{cx + 30} V{top - 9} H{cx + 7} V{top - 30} H{cx - 7} V{top - 9} H{cx - 30} Z"/>')
    # guida della punteria
    out.append(f'<path stroke="{GRIGIO}" stroke-width="1.6" d="M{cx - 13} {top - 14} V{top - 34} M{cx + 13} {top - 14} V{top - 34}"/>')
    # verso di rotazione
    ra = r0 + 15
    a1, a2 = radians(-15), radians(-70)
    x1, y1 = pt(cx, cy, ra, a1)
    x2, y2 = pt(cx, cy, ra, a2)
    out.append(f'<path stroke="{GRIGIO}" stroke-width="1.6" d="M{f(x1)} {f(y1)} A{ra} {ra} 0 0 1 {f(x2)} {f(y2)}"/>')
    tx, ty = sin(a2), cos(a2)         # tangente oraria in coordinate SVG
    nx, ny = cos(a2), -sin(a2)
    ax, ay = x2 + 7 * tx, y2 + 7 * ty
    out.append(f'<path fill="{GRIGIO}" d="M{f(ax)} {f(ay)} L{f(x2 + 4 * nx)} {f(y2 + 4 * ny)} '
               f'L{f(x2 - 4 * nx)} {f(y2 - 4 * ny)} Z"/>')
    # assi
    out.append(f'<path stroke="{GRIGIO}" stroke-width="1" stroke-dasharray="10 3 2 3" '
               f'd="M{cx} {top - 40} V{S - 4} M{cx - 70} {cy} H{cx + 70}"/>')
    out.append("</svg>")
    return "\n".join(out)


# ---------------------------------------------------------------- cambio manuale
def ruota_di_taglio(xc, yc, r, w, z, colore, opacita):
    """Ruota vista di lato: rettangolo con le tracce dei denti, più fitte verso i bordi."""
    out = [f'<rect x="{f(xc - w / 2)}" y="{f(yc - r)}" width="{f(w)}" height="{f(2 * r)}" rx="2.5" '
           f'fill="{colore}" fill-opacity="{opacita}" stroke="{colore}" stroke-width="2"/>']
    d = ""
    for j in range(z):
        a = (j + 0.5) * 2 * pi / z
        if cos(a) > 0.25:                          # solo la metà rivolta verso chi guarda
            y = yc - r * sin(a)
            d += f"M{f(xc - w / 2 + 3)} {f(y)} H{f(xc + w / 2 - 3)} "
    out.append(f'<path stroke="{colore}" stroke-width="1.2" stroke-opacity=".7" d="{d.strip()}"/>')
    return out


def logo_cambio_manuale():
    """Due alberi paralleli con tre coppie sempre in presa (1a, 3a e 5a: denti del Toyota C50)."""
    S = 200
    y1, y2 = 62, 138                               # albero primario e secondario
    a = y2 - y1                                    # interasse, uguale per tutte le coppie
    w = 26
    coppie = [(56, 38, 31), (100, 29, 38), (152, 11, 39)]      # x, Z primario, Z secondario
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {S} {S}" fill="none">',
           '<title>Cambio manuale a due alberi</title>']
    for y, colore in ((y1, ARANCIO), (y2, BLU)):
        out.append(f'<rect x="22" y="{y - 4}" width="156" height="8" rx="2" fill="{colore}" fill-opacity=".3" '
                   f'stroke="{colore}" stroke-width="1.6"/>')
    for x, z1, z2 in coppie:
        r1 = a * z1 / (z1 + z2)
        out += ruota_di_taglio(x, y1, r1, w, round(z1 / 2.2), ARANCIO, ".22")
        out += ruota_di_taglio(x, y2, a - r1, w, round(z2 / 2.2), BLU, ".22")
    # manicotto del sincronizzatore, sul secondario, accostato alla 1a
    out.append(f'<rect x="121" y="{y2 - 13}" width="14" height="26" rx="2" fill="{GRIGIO}" fill-opacity=".45" '
               f'stroke="{GRIGIO}" stroke-width="1.8"/>')
    # assi
    out.append(f'<path stroke="{GRIGIO}" stroke-width="1" stroke-dasharray="10 3 2 3" '
               f'd="M6 {y1} H{S - 6} M6 {y2} H{S - 6}"/>')
    out.append("</svg>")
    return "\n".join(out)


if __name__ == "__main__":
    (QUI / "logo_cambio_manuale.svg").write_text(logo_cambio_manuale(), encoding="utf-8")
    (QUI / "logo_camma.svg").write_text(logo_camma(), encoding="utf-8")
    (QUI / "logo_epicicloide.svg").write_text(logo_epicicloide(), encoding="utf-8")
    print("Loghi generati in", QUI)
