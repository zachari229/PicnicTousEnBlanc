// ─── Page personnelle du client : état et tickets QR ──────
(async () => {
  const { el } = WE;
  const zone = document.getElementById("ticket-zone");
  const message = (titre, ...suite) => zone.replaceChildren(
    el("div", { class: "r-form r-fini" }, el("h2", {}, titre), ...suite));
  const jeton = decodeURIComponent(location.hash.slice(1));
  const reserver = () => el("a", { class: "btn-ticket btn-ticket-solid", href: "billeterie.html" }, "Réserver une place");

  addEventListener("hashchange", () => location.reload());
  if (!WE.pret || !/^[0-9a-f-]{36}$/i.test(jeton)) {
    return message("Ticket introuvable", el("p", {}, "Ouvrez le lien complet reçu après votre réservation."), reserver());
  }

  let r;
  try {
    [r] = await Promise.all([WE.rpc("mon_ticket", { p_jeton: jeton }), window.contenuCharge, document.fonts?.ready]);
  } catch (e) {
    return message("Ticket indisponible", el("p", {}, e.message),
      el("button", { class: "btn-ticket btn-ticket-solid", onclick: () => location.reload() }, "Réessayer"));
  }
  if (!r) return message("Ticket introuvable", el("p", {}, "Vérifiez le lien reçu après votre réservation."), reserver());

  if (r.statut === "en_attente") {
    return message("Paiement en cours de vérification",
      el("p", {}, "Référence ", el("strong", {}, r.reference), `, ${r.quantite} billet${r.quantite > 1 ? "s" : ""} ${r.tarif}, total ${WE.montant(r.montant)}.`),
      el("p", {}, "Votre ticket s'affichera ici dès que nous aurons confirmé votre paiement."),
      el("a", { class: "btn-ticket btn-ticket-solid", target: "_blank", rel: "noopener",
        href: lienMessage(`Bonjour, merci de confirmer mon paiement pour la réservation ${r.reference}, au nom de ${r.prenom} ${r.nom}, afin que je puisse télécharger mon ticket.`) }, "Nous écrire sur WhatsApp"),
      el("button", { class: "btn-ticket r-second", onclick: () => location.reload() }, "Actualiser"));
  }
  if (r.statut === "annulee") {
    return message("Réservation annulée", el("p", {}, `La réservation ${r.reference} a été annulée. Écrivez-nous en cas de question.`), reserver());
  }

  const e = window.WE_REGLAGES?.evenement || {};
  const jour = e.date ? new Date(`${e.date}T12:00:00Z`).toLocaleDateString("fr-FR",
    { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" }) : "";

  function dessiner(t) {
    const L = 720, H = 1180, c = el("canvas", { width: String(L), height: String(H) });
    const x = c.getContext("2d");
    const texte = (s, y, taille, couleur, police = "Outfit", poids = 600) => {
      let t2 = taille;
      do x.font = `${poids} ${t2}px "${police}", sans-serif`; while (x.measureText(s).width > L - 90 && --t2 > 14);
      x.fillStyle = couleur;
      x.fillText(s, L / 2, y);
    };
    x.textAlign = "center";
    x.fillStyle = "#ffffff"; x.fillRect(0, 0, L, H);
    x.fillStyle = "#145a34"; x.fillRect(0, 0, L, 290);
    x.fillStyle = "#f5c518"; x.fillRect(0, 290, L, 8);
    texte("PICNIC TOUS EN BLANC", 100, 48, "#ffffff", "Bricolage Grotesque", 800);
    texte([jour, e.debut && `à partir de ${e.debut.replace(":", "h")}`].filter(Boolean).join(", "), 172, 28, "#f5c518");
    texte(e.lieu || "", 220, 25, "#ffffff", "Outfit", 400);
    // QR code : modules entiers et marge blanche, pour une lecture facile
    const qr = qrcode(0, "M");
    qr.addData(t.code); qr.make();
    const n = qr.getModuleCount(), m = Math.floor(470 / n), cote = m * n;
    const x0 = Math.round((L - cote) / 2), y0 = 345;
    x.fillStyle = "#000000";
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (qr.isDark(i, j)) x.fillRect(x0 + j * m, y0 + i * m, m, m);
    texte(WE.codeLisible(t.code_court), y0 + cote + 62, 46, "#0c2318");
    texte(`${r.prenom} ${r.nom}`, 965, 44, "#145a34", "Bricolage Grotesque", 800);
    texte(`${r.tarif}, ticket ${t.numero} sur ${r.entrees}`, 1015, 27, "#0c2318");
    texte(`Réservation ${r.reference}`, 1058, 24, "#4b6b59", "Outfit", 400);
    texte("Valable pour une seule entrée. Ne partagez pas ce code.", 1108, 23, "#4b6b59", "Outfit", 400);
    texte("Après l'événement, il ouvre aussi les photos et vidéos du site.", 1144, 23, "#4b6b59", "Outfit", 400);
    return c.toDataURL("image/png");
  }

  zone.replaceChildren(
    el("p", { class: "t-intro" }, `Bonjour ${r.prenom}, présentez ${r.entrees > 1 ? "un ticket par personne" : "ce ticket"} à l'entrée. Enregistrez-le dans votre téléphone pour l'avoir même sans connexion.`),
    el("div", { class: "t-liste" }, r.tickets.map((t) => {
      const src = dessiner(t);
      return el("article", { class: "t-ticket" },
        t.statut === "utilise" && el("p", { class: "t-utilise" }, "Ce ticket a déjà été utilisé à l'entrée."),
        el("img", { src, alt: `Ticket ${t.numero} sur ${r.entrees}, code ${WE.codeLisible(t.code_court)}` }),
        el("a", { class: "btn-ticket btn-ticket-solid", href: src, download: `ticket-${r.reference}-${t.numero}.png` }, "Enregistrer ce ticket"),
        el("a", { class: "btn-ticket t-photos", href: "galerie.html", onclick: () => {
          try { localStorage.setItem("we-code-photos", t.code_court); } catch { /* navigation privée */ }
        } }, "Voir les photos et vidéos"));
    })));
})();
