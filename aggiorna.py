"""Aggiorna TheOfficina copiando i file dai progetti di lavoro.

Le cartelle Progetto_Camma, Progetto_Epicicloide, ... restano il posto dove si lavora.
Questo script copia dentro TheOfficina solo i file elencati in progetti.json e,
nelle pagine HTML copiate, aggiunge un piccolo link "← TheOfficina" in basso a destra
e le icone del sito (favicon) nel <head>. Gli originali non vengono toccati.

Uso:
    python aggiorna.py             copia i file cambiati
    python aggiorna.py --controlla mostra cosa cambierebbe, senza copiare nulla
"""
from __future__ import annotations

import fnmatch
import hashlib
import json
import re
import sys
from pathlib import Path

QUI = Path(__file__).resolve().parent          # .../TOP/TheOfficina
TOP = QUI.parent                               # .../TOP
MANIFESTO = QUI / "progetti.json"
MARCA = "<!-- TheOfficina:nav -->"
MARCA_ICONE = "<!-- TheOfficina:icone -->"
MARCA_TEMA = "<!-- TheOfficina:tema -->"


def link_home(destinazione_rel: Path, sezione: str) -> str:
    """Barra in alto: freccia per tornare alla sezione, link a TheOfficina e, a destra,
    il tasto del tema chiaro/scuro (lo mette assets/tema.js nel posto data-posto-tema).
    Iniettata subito dopo <body> nelle pagine copiate."""
    profondita = len(destinazione_rel.parts) - 1   # cartelle sotto la sezione
    sez = "../" * profondita + "index.html"
    home = "../" * (profondita + 1) + "index.html"
    return (
        f"{MARCA}<style>"
        ".tof-bar{flex:none;position:relative;z-index:50;display:flex;align-items:center;gap:10px;"
        "padding:5px 12px;background:#ebe6da;border-bottom:1px solid #d6cfbf;"
        "font:500 13px/1.2 'Segoe UI',system-ui,sans-serif;color:#7a7468}"
        ".tof-bar a{color:#4a4f58;text-decoration:none}"
        ".tof-bar a:hover{color:#1d2433;text-decoration:underline}"
        ".tof-bar a.tof-back{color:#1d2433;font-weight:600;padding:3px 11px 3px 8px;border:1px solid #d6cfbf;"
        "border-radius:20px;background:#fffdf9}"
        ".tof-bar a.tof-back:hover{border-color:#d9822b;text-decoration:none}"
        ".tof-bar .tof-posto{margin-left:auto;display:flex}"
        ".tof-bar .tof-tema{width:48px;height:24px}"
        ".tof-bar .tof-pomello{width:18px;height:18px}"
        ".tof-bar .tof-ico{width:13px;height:13px;margin-top:-6.5px}"
        "html[data-tema=scuro] .tof-bar .tof-pomello{transform:translateX(24px)}"
        "html[data-tema=scuro] .tof-bar{background:#2b3036;border-bottom-color:#454c55;color:#8a929c}"
        "html[data-tema=scuro] .tof-bar a{color:#c9ced5}"
        "html[data-tema=scuro] .tof-bar a:hover{color:#fff}"
        "html[data-tema=scuro] .tof-bar a.tof-back{color:#f1f3f5;border-color:#4d555f;background:#353b42}"
        "html[data-tema=scuro] .tof-bar a.tof-back:hover{border-color:#e8943a}"
        # nella finestra grande del modello 3D (cambio_automatico.html#full=...) la barra coprirebbe i comandi
        "@media print{.tof-bar{display:none}}body.full .tof-bar{display:none}"
        "</style>"
        f'<nav class="tof-bar" aria-label="Percorso"><a class="tof-back" href="{sez}" '
        f'title="Torna alla sezione {sezione}">&larr; {sezione}</a><span>&middot;</span>'
        f'<a href="{home}">TheOfficina</a><span class="tof-posto" data-posto-tema></span></nav>'
    )


def script_tema(dest_rel_radice: Path, nativo: str) -> str:
    """Script del tema chiaro/scuro; nativo = tema per cui la pagina è disegnata."""
    p = "../" * (len(dest_rel_radice.parts) - 1)
    return f'{MARCA_TEMA}<script src="{p}assets/tema.js" data-nativo="{nativo}"></script>'


def icone(dest_rel_radice: Path) -> str:
    """Favicon e manifest del sito, iniettati nel <head> delle pagine copiate."""
    p = "../" * (len(dest_rel_radice.parts) - 1)
    return (
        f'{MARCA_ICONE}<link rel="icon" href="{p}favicon.ico" sizes="32x32">'
        f'<link rel="icon" href="{p}favicon.svg" type="image/svg+xml">'
        f'<link rel="apple-touch-icon" href="{p}apple-touch-icon.png">'
        f'<link rel="manifest" href="{p}site.webmanifest">'
        '<meta name="theme-color" content="#2b3036">'
    )


def contenuto_finale(sorgente: Path, dest_rel_sezione: Path, dest_rel_radice: Path, sezione: str,
                     nativo: str = "chiaro") -> bytes:
    dati = sorgente.read_bytes()
    if sorgente.suffix.lower() not in (".html", ".htm"):
        return dati
    testo = dati.decode("utf-8")
    if MARCA in testo:
        return dati
    j = testo.lower().find("</head>")
    if j >= 0 and 'rel="icon"' not in testo:
        testo = testo[:j] + icone(dest_rel_radice) + "\n" + testo[j:]
    j = testo.lower().find("</head>")
    if j >= 0:
        testo = testo[:j] + script_tema(dest_rel_radice, nativo) + "\n" + testo[j:]
    nav = link_home(dest_rel_sezione, sezione)
    m = re.search(r"<body[^>]*>", testo, re.IGNORECASE)
    testo = testo[:m.end()] + "\n" + nav + testo[m.end():] if m else nav + "\n" + testo
    return testo.encode("utf-8")


def impronta(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def ignorato(rel: Path, schemi: list[str]) -> bool:
    return any(
        fnmatch.fnmatch(rel.name, s) or fnmatch.fnmatch(rel.as_posix(), s) or rel.parts[0] == s
        for s in schemi
    )


def main() -> int:
    solo_controllo = "--controlla" in sys.argv
    manifesto = json.loads(MANIFESTO.read_text(encoding="utf-8"))
    nuovi = aggiornati = uguali = mancanti = 0

    for prog in manifesto["progetti"]:
        src_dir = TOP / prog["sorgente"]
        dst_dir = QUI / prog["destinazione"]
        print(f"\n== {prog['nome']}  ({prog['sorgente']} -> TheOfficina/{prog['destinazione']})")
        elencati = set()

        for voce in prog["file"]:
            src = src_dir / voce["da"]
            dest_rel = Path(voce["a"])
            dst = dst_dir / dest_rel
            elencati.add(Path(voce["da"]).as_posix())

            if not src.exists():
                print(f"  !  manca la sorgente: {voce['da']}")
                mancanti += 1
                continue

            nuovo = contenuto_finale(src, dest_rel, Path(prog["destinazione"]) / dest_rel, prog["nome"],
                                     voce.get("tema", "chiaro"))
            if dst.exists() and impronta(dst.read_bytes()) == impronta(nuovo):
                uguali += 1
                continue

            stato = "aggiornato" if dst.exists() else "nuovo"
            if stato == "nuovo":
                nuovi += 1
            else:
                aggiornati += 1
            print(f"  {'+' if stato == 'nuovo' else '~'}  {stato:10} {dest_rel.as_posix()}")
            if not solo_controllo:
                dst.parent.mkdir(parents=True, exist_ok=True)
                dst.write_bytes(nuovo)

        # file presenti nel progetto ma non elencati né ignorati: forse vanno aggiunti
        for f in sorted(src_dir.rglob("*")):
            if not f.is_file():
                continue
            rel = f.relative_to(src_dir)
            if rel.as_posix() in elencati or ignorato(rel, prog.get("ignora", [])):
                continue
            print(f"  ?  non pubblicato: {rel.as_posix()}  (aggiungilo a progetti.json o a 'ignora')")

    verbo = "da copiare" if solo_controllo else "copiati"
    print(f"\nNuovi {nuovi}, aggiornati {aggiornati} ({verbo}), invariati {uguali}, sorgenti mancanti {mancanti}.")
    return 1 if mancanti else 0


if __name__ == "__main__":
    sys.exit(main())
