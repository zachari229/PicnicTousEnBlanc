// ─── Galerie : téléchargement avec le code écrit sur le ticket ───
// Le code est vérifié par le serveur à chaque demande ; ici on évite seulement de le retaper.
(() => {
  const { el } = WE;
  const CLE = "we-code-photos";
  let code = "";
  try { code = localStorage.getItem(CLE) || ""; } catch { /* navigation privée */ }
  const garder = (c) => {
    code = c;
    try { c ? localStorage.setItem(CLE, c) : localStorage.removeItem(CLE); } catch { /* navigation privée */ }
  };

  const MESSAGES = {
    refuse: "Ce code n'est pas reconnu. Vérifiez les 8 caractères écrits sous le QR code de votre ticket.",
    trop_essais: "Trop d'essais. Attendez 15 minutes avant de recommencer.",
    absent: "Ce fichier n'est plus disponible.",
  };
  async function demander(c, media) {
    let r;
    try {
      const res = await fetch(`${WE_CONFIG.url}/functions/v1/photos`, {
        method: "POST",
        headers: { apikey: WE_CONFIG.cle, "Content-Type": "application/json" },
        body: JSON.stringify({ code: c, media }),
      });
      r = await res.json();
    } catch {
      throw new Error("Connexion impossible. Vérifiez votre réseau et réessayez.");
    }
    if (r.etat !== "ok") {
      if (r.etat === "refuse") garder("");
      throw new Error(MESSAGES[r.etat] || "Une erreur est survenue. Réessayez dans un instant.");
    }
    return r;
  }

  // Demande le code une seule fois
  function saisir() {
    return new Promise((fin) => {
      let valide = false;
      const champ = el("input", { id: "code-photos", autocomplete: "off", autocapitalize: "characters", spellcheck: "false", placeholder: "XXXX-XXXX", maxlength: "20", required: true });
      const erreur = el("p", { class: "dl-erreur", role: "alert" });
      const envoi = el("button", { class: "dl-bouton" }, "Valider mon code");
      const d = el("dialog", { class: "dl-fenetre", "aria-labelledby": "dl-titre" },
        el("h2", { id: "dl-titre" }, "Votre code de ticket"),
        el("p", {}, "Les photos et vidéos sont réservées aux participants. Entrez le code écrit sous le QR code de votre ticket, une seule fois."),
        el("form", { onsubmit: async (ev) => {
          ev.preventDefault();
          envoi.disabled = true;
          erreur.textContent = "";
          try {
            await demander(champ.value);
            garder(champ.value.trim());
            valide = true;
            d.close();
          } catch (e) { erreur.textContent = e.message; }
          envoi.disabled = false;
        } }, el("label", { for: "code-photos" }, "Code du ticket"), champ, erreur, envoi,
          el("button", { type: "button", class: "dl-bouton dl-second", onclick: () => d.close() }, "Fermer")));
      d.addEventListener("close", () => { d.remove(); majBandeau(); fin(valide); });
      document.body.append(d);
      d.showModal();
    });
  }

  let annonce;
  async function ouvrir(bouton, media, action) {
    if (!code && !(await saisir())) return;
    const texte = bouton.textContent;
    bouton.disabled = true;
    bouton.textContent = "Un instant…";
    annonce.textContent = "";
    try { action(await demander(code, media)); } catch (e) {
      annonce.textContent = e.message;
      majBandeau();
      annonce.scrollIntoView({ block: "center" });
    }
    bouton.disabled = false;
    bouton.textContent = texte;
  }

  window.WE_PHOTOS = {
    telecharger: (media) => el("button", { type: "button", class: "dl-bouton dl-petit", onclick: (ev) => {
      ev.stopPropagation();
      ouvrir(ev.currentTarget, media, (r) => { location.href = r.telechargement; });
    } }, "Télécharger"),
    lire: (media, zone) => el("button", { type: "button", class: "dl-bouton dl-lire", onclick: (ev) => {
      ev.stopPropagation();
      ouvrir(ev.currentTarget, media, (r) => {
        const v = el("video", { src: r.lecture, controls: true, playsinline: true, class: "we-media" });
        zone().replaceChildren(v);
        v.play().catch(() => {});
      });
    } }, "▶ Voir la vidéo"),
    bandeau: () => bandeau,
  };

  const etat = el("p", { class: "dl-etat" });
  const action = el("button", { type: "button", class: "dl-bouton", onclick: () => {
    if (code) { garder(""); majBandeau(); } else saisir();
  } });
  annonce = el("p", { class: "dl-erreur", role: "alert" });
  const bandeau = el("div", { class: "dl-bandeau" }, etat, action, annonce);
  function majBandeau() {
    etat.textContent = code
      ? "Votre code est enregistré sur cet appareil. Vous pouvez télécharger les photos et vidéos."
      : "Vous étiez au picnic ? Entrez une fois le code de votre ticket pour télécharger les photos et vidéos.";
    action.textContent = code ? "Oublier mon code" : "Entrer mon code";
    action.classList.toggle("dl-second", Boolean(code));
  }
  majBandeau();
})();
