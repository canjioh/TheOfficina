/* TheOfficina — tema chiaro / scuro, uguale su tutte le pagine.
   Va caricato nel <head> (senza defer): così la pagina compare subito con il tema giusto.
   La scelta si ricorda nel browser (localStorage); la prima volta segue il tema del sistema.

   Nei simulatori lo script è iniettato da aggiorna.py con l'attributo data-nativo="chiaro|scuro"
   (il tema per cui il simulatore è disegnato). Se il tema scelto è l'altro, la pagina viene
   ribaltata con un filtro (invert + hue-rotate), che lascia riconoscibili i colori. */
(function () {
  var CHIAVE = "tof-tema";
  var html = document.documentElement;
  var script = document.currentScript;
  var nativo = script && script.getAttribute("data-nativo");

  // stile del tasto (vale sia nelle pagine del sito sia nei simulatori)
  var css =
    ".tof-tema{position:relative;flex:none;width:54px;height:28px;padding:0;border-radius:20px;cursor:pointer;" +
    "border:1px solid #e2ddd0;background:#fffdf9;box-shadow:0 1px 3px rgba(40,30,10,.12);vertical-align:middle}" +
    "html[data-tema=scuro] .tof-tema{border-color:#5a636e;background:#353b42;box-shadow:0 1px 3px rgba(0,0,0,.35)}" +
    ".tof-tema:focus-visible{outline:3px solid #e8943a;outline-offset:2px}" +
    ".tof-ico{position:absolute;top:50%;width:15px;height:15px;margin-top:-7.5px;display:block}" +
    ".tof-ico svg{display:block;width:100%;height:100%;fill:none;stroke:#8a929c;stroke-width:2;stroke-linecap:round}" +
    ".tof-luna svg path{fill:#8a929c;stroke:none}" +
    ".tof-sole{left:6px}.tof-luna{right:6px}" +
    ".tof-pomello{position:absolute;top:2px;left:2px;width:22px;height:22px;border-radius:50%;background:#e8943a;" +
    "box-shadow:0 1px 3px rgba(0,0,0,.3);transition:transform .18s ease}" +
    "html[data-tema=scuro] .tof-pomello{transform:translateX(26px)}" +
    ".tof-tema-fisso{position:absolute;top:14px;right:16px;z-index:60}" +
    "html.tof-inverti{filter:invert(.9) hue-rotate(180deg)}" +
    "html.tof-inverti .tof-bar,html.tof-inverti img{filter:invert(1) hue-rotate(180deg)}" +
    "@media print{.tof-tema{display:none}html.tof-inverti{filter:none}}";
  var st = document.createElement("style");
  st.textContent = css;
  document.head.appendChild(st);

  function leggi() {
    try {
      var t = localStorage.getItem(CHIAVE);
      if (t === "chiaro" || t === "scuro") return t;
    } catch (e) {}
    return window.matchMedia && matchMedia("(prefers-color-scheme: light)").matches ? "chiaro" : "scuro";
  }

  function applica(t) {
    html.setAttribute("data-tema", t);
    if (nativo) html.classList.toggle("tof-inverti", t !== nativo);
    var b = document.querySelectorAll(".tof-tema");
    for (var i = 0; i < b.length; i++) {
      b[i].setAttribute("aria-checked", t === "scuro" ? "true" : "false");
      b[i].title = t === "scuro" ? "Passa al tema chiaro" : "Passa al tema scuro";
    }
  }

  function cambia() {
    var t = html.getAttribute("data-tema") === "scuro" ? "chiaro" : "scuro";
    try { localStorage.setItem(CHIAVE, t); } catch (e) {}
    applica(t);
  }

  var SOLE = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/>' +
    '<path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/></svg>';
  var LUNA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.6A8.3 8.3 0 0 1 9.4 4a8.3 8.3 0 1 0 10.6 10.6z"/></svg>';

  function tasto() {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "tof-tema";
    b.setAttribute("role", "switch");
    b.setAttribute("aria-label", "Tema scuro");
    b.innerHTML = '<span class="tof-ico tof-sole">' + SOLE + '</span><span class="tof-ico tof-luna">' + LUNA +
      '</span><span class="tof-pomello"></span>';
    b.addEventListener("click", cambia);
    return b;
  }

  applica(leggi());

  document.addEventListener("DOMContentLoaded", function () {
    var posto = document.querySelector("[data-posto-tema]");
    if (posto) posto.appendChild(tasto());
    else {
      var b = tasto();
      b.classList.add("tof-tema-fisso");
      document.body.appendChild(b);
    }
    applica(html.getAttribute("data-tema"));
  });

  // tiene allineate le altre schede aperte del sito
  window.addEventListener("storage", function (e) {
    if (e.key === CHIAVE && (e.newValue === "chiaro" || e.newValue === "scuro")) applica(e.newValue);
  });
})();
