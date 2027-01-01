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
    [r] = await Promise.all([WE.rpc("mon_ticket", { p_jeton: jeton }), window.contenuCharge, WE_TICKET.polices()]);
  } catch (e) {
    return message("Ticket indisponible", el("p", {}, e.message),
      el("button", { class: "btn-ticket btn-ticket-solid", onclick: () => location.reload() }, "Réessayer"));
  }
  if (!r) return message("Ticket introuvable", el("p", {}, "Vérifiez le lien reçu après votre réservation."), reserver());

  if (r.statut === "en_attente") {
    const capture = await WE.lienCapture(jeton, true);
    return message("Paiement en cours de vérification",
      el("p", {}, "Référence ", el("strong", {}, r.reference), `, ${r.quantite} billet${r.quantite > 1 ? "s" : ""} ${r.tarif}, total ${WE.montant(r.montant)}.`),
      el("p", {}, "Votre ticket s'affichera ici dès que nous aurons confirmé votre paiement."),
      el("a", { class: "btn-ticket btn-ticket-solid", target: "_blank", rel: "noopener",
        href: lienMessage(`Bonjour, merci de confirmer mon paiement pour la réservation ${r.reference}, au nom de ${r.prenom} ${r.nom}, afin que je puisse télécharger mon ticket.${capture ? `\nCapture du paiement : ${capture}` : ""}`) }, "Nous écrire sur WhatsApp"),
      el("button", { class: "btn-ticket r-second", onclick: () => location.reload() }, "Actualiser"));
  }
  if (r.statut === "annulee") {
    return message("Réservation annulée", el("p", {}, `La réservation ${r.reference} a été annulée. Écrivez-nous en cas de question.`), reserver());
  }

  const e = window.WE_REGLAGES?.evenement || {};
  zone.replaceChildren(
    el("p", { class: "t-intro" }, `Bonjour ${r.prenom}, présentez ${r.entrees > 1 ? "un ticket par personne" : "ce ticket"} à l'entrée. Enregistrez-le dans votre téléphone pour l'avoir même sans connexion.`),
    el("div", { class: "t-liste" }, r.tickets.map((t) => {
      const src = WE_TICKET.dessiner(r, t, e).toDataURL("image/png");
      return el("article", { class: "t-ticket" },
        t.statut === "utilise" && el("p", { class: "t-utilise" }, "Ce ticket a déjà été utilisé à l'entrée."),
        el("img", { src, alt: `Ticket ${t.numero} sur ${r.entrees}, code ${WE.codeLisible(t.code_court)}` }),
        el("a", { class: "btn-ticket btn-ticket-solid", href: src, download: `ticket-${r.reference}-${t.numero}.png` }, "Enregistrer ce ticket"),
        el("a", { class: "btn-ticket t-photos", href: "galerie.html", onclick: () => {
          try { localStorage.setItem("we-code-photos", t.code_court); } catch { /* navigation privée */ }
        } }, "Voir les photos et vidéos"));
    })));
})();
