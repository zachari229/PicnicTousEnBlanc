// ─── Contrôle des tickets à l'entrée ──────────────────────
(async () => {
  const { el } = WE;
  const $ = (id) => document.getElementById(id);
  const info = (t) => ($("info").textContent = t);
  if (!WE.pret) return info("La base de données n'est pas encore connectée.");

  // Accès : lien d'équipe (après le #), gardé sur ce téléphone, ou session administrateur
  const recu = decodeURIComponent(location.hash.slice(1));
  if (recu) {
    localStorage.setItem("we-scan", recu);
    history.replaceState(null, "", location.pathname);
  }
  const acces = localStorage.getItem("we-scan");
  const sb = supabase.createClient(WE_CONFIG.url, WE_CONFIG.cle);
  async function rpc(nom, args = {}) {
    const { data, error } = await sb.rpc(nom, { ...args, p_acces: acces });
    if (error) throw new Error(error.code === "P0001" ? error.message
      : "Pas de réponse du serveur. Vérifiez la connexion internet, puis scannez à nouveau.");
    return data;
  }
  async function compter() {
    const e = await rpc("etat_entree");
    $("compte").textContent = `${e.entres} entrés sur ${e.total}`;
    return e;
  }
  const bloquer = () => { $("demarrer").disabled = true; $("manuel").hidden = true; };
  try {
    const e = await compter();
    info(`Poste : ${e.agent}`);
  } catch (e) {
    if (/accès/i.test(e.message)) bloquer();
    info(e.message);
  }

  // ── Résultat plein écran ──
  let occupe = false;
  const ETATS = {
    accepte: ["ok", "Entrée acceptée"],
    deja_utilise: ["non", "Ticket déjà utilisé"],
    annule: ["non", "Ticket annulé"],
    inconnu: ["non", "Ticket inconnu"],
    erreur: ["attente", "Vérification impossible"],
  };
  function montrer(r) {
    const [classe, titre] = ETATS[r.resultat];
    const heure = r.utilise_le && new Date(r.utilise_le).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
    const suite = el("button", { class: "bouton grand", onclick: fermer }, "Ticket suivant");
    $("resultat").className = classe;
    $("resultat").replaceChildren(
      el("div", { class: "signe", "aria-hidden": "true" }, { ok: "✓", non: "✕", attente: "!" }[classe]),
      el("h1", { id: "res-titre" }, titre),
      r.nom && el("p", { class: "res-nom" }, r.nom),
      r.nom && el("p", {}, `${r.tarif}, ticket ${r.numero} sur ${r.quantite}, ${r.reference}`),
      r.resultat === "deja_utilise" && el("p", {}, `Entré le ${heure} (${r.utilise_par})`),
      r.message && el("p", {}, r.message),
      suite);
    [...$("resultat").childNodes].forEach((n) => n.nodeType === 3 && n.remove());
    $("resultat").hidden = false;
    suite.focus();
    navigator.vibrate?.(classe === "ok" ? 120 : [200, 100, 200]);
  }
  function fermer() {
    $("resultat").hidden = true;
    occupe = false;
  }
  async function verifier(code) {
    if (occupe) return;
    occupe = true;
    info("Vérification…");
    try {
      montrer(await rpc("scanner_ticket", { p_code: code }));
      compter().catch(() => {});
    } catch (e) {
      montrer({ resultat: "erreur", message: e.message });
    }
    info("");
  }

  $("manuel").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const code = $("code").value.replace(/[^0-9a-z]/gi, "");
    if (code.length !== 8) return info("Le code contient 8 lettres et chiffres.");
    $("code").value = "";
    verifier(code);
  });

  // ── Caméra ──
  const video = $("camera");
  const toile = document.createElement("canvas");
  const ctx = toile.getContext("2d", { willReadFrequently: true });
  $("demarrer").addEventListener("click", async () => {
    try {
      video.srcObject = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } } });
      await video.play();
    } catch {
      return info("La caméra n'est pas disponible. Autorisez-la dans le navigateur, ou saisissez le code.");
    }
    $("viseur").hidden = false;
    $("demarrer").hidden = true;
    info("Placez le QR code dans le cadre.");
    lire();
  });
  function lire() {
    if (!occupe && video.readyState >= 2) {
      const e = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
      toile.width = video.videoWidth * e;
      toile.height = video.videoHeight * e;
      ctx.drawImage(video, 0, 0, toile.width, toile.height);
      const q = jsQR(ctx.getImageData(0, 0, toile.width, toile.height).data, toile.width, toile.height, { inversionAttempts: "dontInvert" });
      if (q?.data) verifier(q.data.slice(0, 200));
    }
    setTimeout(lire, 120);
  }
})();
