# TheOfficina

Simulatori interattivi e appunti di meccanica, raccolti in un unico sito statico
(pensato per GitHub Pages).

| Sezione | Contenuto |
|---|---|
| [Camma](camma/index.html) | Simulatori 2D, camma doppia, 3D; pagina di teoria; appunti ed esercizi svolti (PDF) |
| [Epicicloidi](epicicloidi/index.html) | Calcolatore e nomogramma del rotismo epicicloidale; cambio automatico a 1–3 rotismi; pagina di teoria |

## Come è organizzato

```
TOP/
├── Progetto_Camma/         ← qui si lavora (sorgenti, .tex, WiP, fonti)
├── Progetto_Epicicloide/   ← qui si lavora
└── TheOfficina/            ← il sito pubblicato
    ├── index.html          home
    ├── assets/officina.css stile comune di home (tema scuro) e sezioni
    ├── assets/logo_*.svg   loghi, generati da assets/genera_loghi.py
    ├── assets/icons/       icone PWA, generate da assets/genera_favicon.py (insieme a
    ├── favicon.ico/.svg    favicon.*, apple-touch-icon.png e site.webmanifest)
    ├── camma/              index.html e teoria.html scritti a mano + file copiati
    ├── epicicloidi/        index.html e teoria.html scritti a mano + file copiati
    ├── progetti.json       quali file copiare, e da dove
    ├── aggiorna.py         la copia
    └── aggiorna.bat        doppio clic per lanciare aggiorna.py
```

I file dentro `camma/` e `epicicloidi/` (a parte `index.html` e `teoria.html`) **non vanno modificati qui**:
vengono sovrascritti a ogni aggiornamento. Si modificano nelle cartelle `Progetto_*`.

## Aggiornare dopo aver modificato un progetto

1. Lavora come sempre in `Progetto_Camma` o `Progetto_Epicicloide`.
2. Doppio clic su `aggiorna.bat` (oppure `python aggiorna.py`).
   - copia solo i file cambiati;
   - nelle pagine HTML copiate aggiunge in alto la barra "← Sezione · TheOfficina" con il tasto del tema, lo script del tema e le icone del sito nel `<head>`;
   - segnala con `?` i file nuovi del progetto che non sono né pubblicati né ignorati.
3. `python aggiorna.py --controlla` mostra cosa cambierebbe senza copiare nulla.

## Aggiungere un file o un progetto

- **File nuovo** (es. un nuovo simulatore): aggiungi una riga in `progetti.json`
  e un link nella pagina `index.html` della sezione.
- **PDF degli appunti**: ricompila il `.tex` nel progetto; il PDF viene copiato al prossimo aggiornamento.
- **Progetto nuovo**: aggiungi un blocco in `progetti.json`, crea la cartella con il suo `index.html`
  e una card nella home.

## Tema chiaro / scuro

Il tasto in alto a destra (script `assets/tema.js`) passa tutto il sito al tema chiaro o scuro; la scelta
resta salvata nel browser, e la prima volta segue il tema del sistema. Le pagine del sito usano le
variabili di colore di `assets/officina.css`. I simulatori invece sono disegnati per un solo tema
(in `progetti.json` `"tema": "scuro"` indica quelli scuri, di base sono chiari): nell'altro tema
vengono ribaltati con un filtro, che inverte la luminosità e lascia riconoscibili i colori.

## Pagine di teoria

- `camma/teoria.html` riassume `Progetto_Camma/appunti_camma_2D.tex` e `appunti_camma_3D.tex`;
- `epicicloidi/teoria.html` riassume `Progetto_Epicicloide/teoria_nomogramma_epicicloidale.tex`.

Sono scritte a mano: se le note cambiano in modo sostanziale vanno aggiornate anche loro.

## Non pubblicati

Le cartelle `fonti/`, `WiP/` (Camma) e `Appunti/` (Epicicloide) contengono materiale di terzi o
in lavorazione e sono escluse di proposito.
