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
import sys
from pathlib import Path

QUI = Path(__file__).resolve().parent          # .../TOP/TheOfficina
TOP = QUI.parent                               # .../TOP
MANIFESTO = QUI / "progetti.json"
MARCA = "<!-- TheOfficina:nav -->"
MARCA_ICONE = "<!-- TheOfficina:icone -->"


def link_home(destinazione_rel: Path) -> str:
    """Link fisso verso la pagina della sezione, iniettato nelle pagine copiate."""
    profondita = len(destinazione_rel.parts) - 1   # cartelle sotto la sezione
    href = "../" * profondita + "index.html"
    return (
        f'{MARCA}<style>@media (max-width:640px){{.tof-nav{{font-size:11px!important;padding:4px 9px!important;'
        'right:6px!important;bottom:6px!important;opacity:.88}}</style>'
        f'<a class="tof-nav" href="{href}" title="Torna a TheOfficina" '
        'style="position:fixed;right:10px;bottom:10px;z-index:9999;'
        'font:600 12px/1 \'Segoe UI\',system-ui,sans-serif;color:#1f3a68;'
        'background:rgba(255,253,249,.92);border:1px solid #e2ddd0;border-radius:20px;'
        'padding:6px 11px;text-decoration:none;box-shadow:0 2px 8px rgba(40,30,10,.12)">'
        "&larr; TheOfficina</a>"
    )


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


def contenuto_finale(sorgente: Path, dest_rel_sezione: Path, dest_rel_radice: Path) -> bytes:
    dati = sorgente.read_bytes()
    if sorgente.suffix.lower() not in (".html", ".htm"):
        return dati
    testo = dati.decode("utf-8")
    if MARCA in testo:
        return dati
    j = testo.lower().find("</head>")
    if j >= 0 and 'rel="icon"' not in testo:
        testo = testo[:j] + icone(dest_rel_radice) + "\n" + testo[j:]
    nav = link_home(dest_rel_sezione)
    i = testo.lower().rfind("</body>")
    testo = testo[:i] + nav + "\n" + testo[i:] if i >= 0 else testo + "\n" + nav + "\n"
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

            nuovo = contenuto_finale(src, dest_rel, Path(prog["destinazione"]) / dest_rel)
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
