// ─── Fond de l'accueil : photos ou vidéo, au choix dans /we-admin ───
// Réglage « accueil » de la base. Sans réglage : la vidéo livrée avec le site.
window.WE_FOND = (() => {
  const hero = document.querySelector(".hero");
  if (!hero) return null;
  const { el } = WE;
  const cadre = hero.querySelector(".hero-video");
  const titre = hero.querySelector("h1");
  const calme = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const PHRASES = [
    "La danse, la musique\net une *ambiance*\nqui ne retombe pas",
    "Un grand pique-nique,\ndes *amis*,\ndes saveurs",
    "Viens en *blanc*,\nrepars avec\ndes souvenirs",
  ];
  let video, minuterie, visible = true, pauseVoulue = false;

  // Le choix précédent évite de montrer un instant le mauvais fond
  try { if (localStorage.getItem("we-fond") === "images") hero.dataset.fond = "images"; } catch {}

  const icone = (nom) => el("i", { class: `fa-solid ${nom}`, "aria-hidden": "true" });

  function defiler(phrases) {
    clearInterval(minuterie);
    hero.querySelectorAll(".hero-phrase").forEach((p) => p.remove());
    titre.classList.remove("sortie");
    if (!phrases.length || calme) return;
    // Même case de grille que le titre : la hauteur ne saute pas quand le texte change
    const lignes = phrases.map((t) => {
      const p = el("p", { class: "hero-phrase", "aria-hidden": "true" });
      WE_TEXTE(p, t);
      return p;
    });
    titre.after(...lignes);
    const tout = [titre, ...lignes];
    let i = 0;
    minuterie = setInterval(() => {
      if (!visible || document.hidden) return;
      const avant = tout[i];
      i = (i + 1) % tout.length;
      avant.classList.remove("active");
      avant.classList.add("sortie");
      tout[i].classList.remove("sortie");
      tout[i].classList.add("active");
    }, 4500);
  }

  function lireOuPauser() {
    if (!video) return;
    if (visible && !document.hidden && !pauseVoulue) {
      video.play().catch(() => {
        // Lecture refusée (économie d'énergie) : l'image fixe reste, le bouton permet de lancer
        if (video.paused && visible && !document.hidden) { pauseVoulue = true; boutons(); }
      });
    } else video.pause();
  }

  let bPause, bSon;
  function boutons() {
    if (!video) return;
    bPause.replaceChildren(icone(pauseVoulue ? "fa-play" : "fa-pause"));
    bPause.setAttribute("aria-label", pauseVoulue ? "Lire la vidéo" : "Mettre la vidéo en pause");
    bSon.replaceChildren(icone(video.muted ? "fa-volume-xmark" : "fa-volume-high"), 
      el("span", { class: "long" }, video.muted ? "Activer le son" : "Couper le son"), el("span", { class: "court" }, "Son"));
    bSon.setAttribute("aria-label", video.muted ? "Activer le son" : "Couper le son");
  }

  function lancerVideo(r) {
    const debout = matchMedia("(max-aspect-ratio: 1/1)").matches;
    const adresse = r.video_url || `video/accueil-${debout ? "telephone" : "ordinateur"}.mp4`;
    cadre.style.backgroundImage = r.video_url ? (r.affiche_url ? `url("${r.affiche_url}")` : "none") : "";
    video = el("video", { loop: true, playsinline: true, preload: "auto", tabindex: "-1", "aria-hidden": "true" });
    video.muted = true; // obligatoire pour démarrer seule dans tous les navigateurs
    video.addEventListener("playing", () => video.classList.add("prete"), { once: true });
    video.addEventListener("error", () => { cadre.querySelector("video")?.remove(); hero.querySelector(".hero-commandes")?.remove(); video = null; });
    video.src = adresse;
    cadre.replaceChildren(video);
    pauseVoulue = calme || Boolean(navigator.connection?.saveData);
    if (pauseVoulue) video.preload = "none";
    bPause = el("button", { type: "button", onclick: () => { pauseVoulue = !pauseVoulue; boutons(); lireOuPauser(); } });
    bSon = el("button", { type: "button", class: "son", onclick: () => {
      video.muted = !video.muted;
      if (!video.muted) pauseVoulue = false;
      boutons();
      lireOuPauser();
    } });
    hero.append(el("div", { class: "hero-commandes" }, bPause, r.son === false ? null : bSon));
    boutons();
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; lireOuPauser(); }, { threshold: 0.15 }).observe(hero);
    document.addEventListener("visibilitychange", lireOuPauser);
  }

  // Appelé une seule fois, quand le réglage est connu (ou la base injoignable)
  let fait = false;
  function appliquer(r = {}) {
    if (fait) return;
    fait = true;
    const mode = r.mode === "images" ? "images" : "video";
    hero.dataset.fond = mode;
    try { localStorage.setItem("we-fond", mode); } catch {}
    if (mode === "images") return;
    hero.dataset.flou = r.flou || "leger";
    defiler(r.phrases || PHRASES);
    lancerVideo(r);
  }
  return { appliquer };
})();
