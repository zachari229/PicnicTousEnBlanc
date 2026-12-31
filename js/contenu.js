// ─── Affiche sur le site le contenu géré dans /we-admin ───
// Si la base est absente ou injoignable, le contenu d'origine de la page reste affiché.
(() => {
  const { el } = WE;
  const $ = (s) => document.querySelector(s);

  const texteRiche = window.WE_TEXTE;

  const heure = (h) => h.replace(":", "h");
  function infosEvenement(e) {
    const infos = {};
    if (e.date) {
      const d = new Date(`${e.date}T12:00:00Z`);
      const f = (o) => d.toLocaleDateString("fr-FR", { timeZone: "UTC", ...o });
      infos.date = f({ day: "2-digit", month: "long", year: "numeric" });
      const jour = f({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
      infos.jour = jour[0].toUpperCase() + jour.slice(1);
    }
    if (e.debut) infos.debut = heure(e.debut);
    if (e.fin) infos.fin = heure(e.fin);
    if (e.debut && e.fin) infos.horaires = `${infos.debut} – ${infos.fin}`;
    if (infos.date && infos.horaires) infos.date_horaires = `${infos.date} · ${infos.horaires}`;
    if (e.lieu) infos.lieu = e.lieu;
    if (e.email) infos.email = e.email;
    return infos;
  }

  let reglages = {};
  function appliquerReglages(racine = document) {
    const e = reglages.evenement || {};
    const infos = infosEvenement(e);
    racine.querySelectorAll("[data-we]").forEach((n) => {
      if (infos[n.dataset.we]) n.textContent = infos[n.dataset.we];
    });
    if (e.date && e.debut) cible = new Date(`${e.date}T${e.debut}:00+01:00`).getTime();
    if (e.whatsapp) {
      WHATSAPP_NUMERO = e.whatsapp;
      initWhatsApp(racine);
    }
    racine.querySelectorAll("[data-reseau]").forEach((a) => {
      const lien = e[a.dataset.reseau];
      a.hidden = !lien;
      if (lien) Object.assign(a, { href: lien, target: "_blank", rel: "noopener" });
    });
    const zones = reglages.zones || {};
    for (const z of window.WE_ZONES) {
      const n = zones[z.cle] && racine.querySelector(z.cible);
      if (!n) continue;
      if (z.type === "image") n.src = zones[z.cle];
      else texteRiche(n, zones[z.cle]);
    }
  }

  function programme(liste) {
    const g = $(".obj-grid");
    const numerote = Boolean(g.querySelector(".obj-num"));
    g.replaceChildren(...liste.map((p, i) => el("div", { class: "obj-card" },
      numerote && el("div", { class: "obj-num" }, String(i + 1).padStart(2, "0")),
      el("div", { class: "obj-title" }, p.titre),
      el("div", { class: "obj-desc" }, p.description))));
  }

  function faq(liste) {
    $(".faq-list").replaceChildren(...liste.map((f) => el("div", { class: "faq-item" },
      el("div", { class: "faq-question", onclick: (ev) => toggleFaq(ev.currentTarget) }, f.question,
        el("span", { class: "faq-chevron" }, el("i", { class: "fa-solid fa-chevron-down" }))),
      el("div", { class: "faq-answer" }, f.reponse))));
  }

  // Accueil : partenaires et sponsors circulent en boucle, toujours vers la gauche
  function defile(liste) {
    const bande = $(".defile");
    bande.hidden = !liste.length;
    if (!liste.length) return;
    const carte = (p, copie) => {
      const initiales = p.nom.split(/\s+/).map((m) => m[0]).slice(0, 2).join("").toUpperCase();
      const repli = () => el("span", { class: "defile-image defile-initiales", "aria-hidden": "true" }, initiales);
      const image = p.image_url
        ? el("img", { src: p.image_url, alt: "", class: `defile-image${p.type === "sponsor" ? " defile-logo" : ""}`,
            onerror: (ev) => ev.currentTarget.replaceWith(repli()) })
        : repli();
      return el(p.lien ? "a" : "div", { class: "defile-carte", href: p.lien, target: p.lien && "_blank",
        rel: p.lien && "noopener", tabindex: p.lien && copie && "-1" },
        image, el("span", { class: "defile-texte" }, el("strong", {}, p.nom), p.role && el("span", {}, p.role)));
    };
    // Deux groupes identiques : quand le premier est sorti, le second a pris sa place
    const groupe = (copie) => el("div", { class: "defile-groupe", "aria-hidden": copie && "true" },
      ...liste.map((p) => carte(p, copie)));
    const premier = groupe(false);
    const piste = el("div", { class: "defile-piste" }, premier, groupe(true));
    bande.replaceChildren(piste);
    // Même vitesse (40 pixels par seconde) quels que soient l'écran et le nombre de partenaires
    const regler = () => { piste.style.animationDuration = `${Math.max(premier.offsetWidth / 40, 8)}s`; };
    regler();
    if (window.ResizeObserver) new ResizeObserver(regler).observe(premier);
  }

  function partenaires(liste) {
    $(".iv-grid").replaceChildren(...liste.filter((p) => p.type === "partenaire").map((p) => {
      const initiales = p.nom.split(/\s+/).map((m) => m[0]).slice(0, 2).join("").toUpperCase();
      const repli = () => el("div", { class: "iv-photo-fallback" }, initiales);
      const photo = el("div", { class: "iv-card-photo" }, p.image_url
        ? el("img", { src: p.image_url, alt: `Photo de ${p.nom}`, loading: "lazy",
            onerror: (ev) => ev.currentTarget.replaceWith(repli()) })
        : repli());
      const [premier, ...reste] = p.nom.split(/\s+/);
      const nom = reste.length
        ? [el("p", { class: "iv-prenom" }, premier), el("h3", { class: "iv-nom" }, reste.join(" "))]
        : [el("h3", { class: "iv-nom" }, premier)];
      return el(p.lien ? "a" : "div", { class: "iv-card", href: p.lien, target: p.lien && "_blank",
        rel: p.lien && "noopener", style: p.lien && "text-decoration:none;color:inherit" },
        photo, el("div", { class: "iv-card-info" }, ...nom, el("p", { class: "iv-role" }, p.role)));
    }));
  }

  function media(m, vignette) {
    const yt = m.type === "video" && WE.youtube(m.url);
    if (m.type === "photo") return el("img", { src: m.url, alt: m.titre || "Photo de l'événement", loading: "lazy", class: "we-media" });
    if (m.original_chemin && !vignette) {
      return [m.url && el("img", { src: m.url, alt: m.titre || "Aperçu de la vidéo", loading: "lazy", class: "we-media" }),
        WE_PHOTOS.lire(m.id, () => document.querySelector(`[data-media="${m.id}"] .slide-media`))];
    }
    if (vignette) {
      const affiche = yt ? `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` : m.original_chemin && m.url;
      return [affiche ? el("img", { src: affiche, alt: "", loading: "lazy", class: "we-media" }) : null,
        el("span", { class: "play-btn-sm we-play" }, "▶")];
    }
    if (yt) return el("iframe", { src: `https://www.youtube-nocookie.com/embed/${yt}`, title: m.titre || "Vidéo", loading: "lazy", allowfullscreen: true, class: "we-media" });
    if (/\.(mp4|webm|mov)(\?|$)/i.test(m.url)) return el("video", { src: m.url, controls: true, preload: "metadata", playsinline: true, class: "we-media" });
    return el("a", { href: m.url, target: "_blank", rel: "noopener", class: "btn-primary" }, "Voir la vidéo");
  }

  function galerie(liste) {
    if (!liste.length) {
      document.querySelectorAll(".galerie-filtres, .galerie-grid-section").forEach((s) => s.remove());
      $(".galerie-section").replaceChildren(el("p", { class: "we-vide" }, "Les photos et les vidéos arrivent bientôt."));
      return;
    }
    const nomType = (m) => (m.type === "photo" ? "Photo" : "Vidéo");
    $("#carrouselTrack").replaceChildren(...liste.map((m) =>
      el("div", { class: "carrousel-slide", "data-type": m.type, "data-media": m.id },
        el("div", { class: `slide-media slide-placeholder${m.type === "video" ? " video-placeholder" : ""}` }, media(m, false)),
        el("div", { class: "slide-caption" },
          el("span", { class: `slide-tag ${m.type}-tag` }, nomType(m)), el("p", {}, m.titre),
          m.original_chemin && WE_PHOTOS.telecharger(m.id)))));
    $("#galerieGrid").replaceChildren(...liste.map((m, i) =>
      el("div", { class: "galerie-item", "data-type": m.type, "data-index": String(i) },
        el("div", { class: `galerie-thumb ${m.type}-thumb` }, media(m, true),
          el("div", { class: "galerie-overlay" }, el("span", {}, m.type === "photo" ? "Voir" : "Lire"))),
        el("span", { class: `galerie-item-tag ${m.type}-tag` }, nomType(m)),
        m.original_chemin && WE_PHOTOS.telecharger(m.id))));
    if (liste.some((m) => m.original_chemin)) $(".galerie-filtres-inner").after(WE_PHOTOS.bandeau());
  }

  async function charger() {
    if (!WE.pret) return window.WE_FOND?.appliquer();
    // Réseau très lent : la vidéo n'attend pas la base plus de 4 secondes
    setTimeout(() => window.WE_FOND?.appliquer(), 4000);
    const taches = [
      WE.lire("reglages").then((lignes) => {
        reglages = Object.fromEntries(lignes.map((l) => [l.cle, l.valeur]));
        window.WE_REGLAGES = reglages;
        appliquerReglages();
        window.WE_FOND?.appliquer(reglages.accueil);
      }).catch((e) => { window.WE_FOND?.appliquer(); throw e; }),
    ];
    const si = (selecteur, table, afficher) => {
      if ($(selecteur)) taches.push(WE.lire(table).then(afficher));
    };
    si(".obj-grid", "programme", programme);
    si(".faq-list", "faq", faq);
    si(".defile", "partenaires", defile);
    si(".iv-grid", "partenaires", partenaires);
    si("#carrouselTrack", "galerie", galerie);
    (await Promise.allSettled(taches)).forEach((r) => r.status === "rejected" && console.error(r.reason));
  }

  // Le menu et le pied de page arrivent après coup : main.js prévient ici
  window.appliquerReglages = appliquerReglages;
  window.contenuCharge = charger();
})();
