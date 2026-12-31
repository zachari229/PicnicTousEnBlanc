// ─── Réservation : formulaire, puis suite sur WhatsApp ────
(async () => {
  if (!WE.pret) return; // sans base, « Réserver maintenant » ouvre WhatsApp directement
  const { el } = WE;
  const grille = document.querySelector(".tickets-grid");
  const zone = document.getElementById("reservation-form");
  let tarifs;
  try {
    [tarifs] = await Promise.all([WE.lire("tarifs"), window.contenuCharge]);
  } catch (err) {
    console.error(err);
    return;
  }

  if (!tarifs.length) {
    grille.replaceChildren(el("p", { class: "we-vide we-vide--clair" }, "Les réservations ne sont pas ouvertes pour le moment."));
    return;
  }

  // Cartes des billets
  grille.replaceChildren(...tarifs.map((t, i) =>
    el("div", { class: `ticket-card${i === 0 ? " featured" : ""}${tarifs.length > 1 ? " plusieurs" : ""}` },
      tarifs.length > 1 && el("div", { class: "ticket-name" }, t.nom),
      el("div", { class: "ticket-price" }, el("sup", {}, "XOF"), t.prix.toLocaleString("fr-FR"), el("span", {}, t.personnes > 1 ? `/${t.personnes} pers.` : "/pers.")),
      el("div", { class: "ticket-divider" }),
      el("ul", { class: "ticket-features" }, t.avantages.map((a) => el("li", {}, a))),
      el("button", { type: "button", class: `btn-ticket btn-ticket-${i === 0 ? "solid" : "outline"}`,
        onclick: () => {
          choix.value = t.id;
          majTotal();
          zone.scrollIntoView({ behavior: "smooth", block: "start" });
          form.elements.prenom.focus({ preventScroll: true });
        } }, "Réserver maintenant"))));

  // Formulaire
  const choix = el("select", { name: "tarif", id: "r-tarif", onchange: majTotal },
    tarifs.map((t) => el("option", { value: t.id }, `${t.nom} : ${WE.montant(t.prix)}`)));
  const quantite = el("select", { name: "quantite", id: "r-quantite", onchange: majTotal },
    Array.from({ length: 10 }, (_, i) => el("option", { value: String(i + 1) }, String(i + 1))));
  const total = el("strong", { "aria-live": "polite" });
  const erreur = el("p", { class: "r-erreur", role: "alert" });
  const bouton = el("button", { class: "btn-ticket btn-ticket-solid" }, "Valider ma réservation");
  const champ = (id, nom, controle, classe = "") =>
    el("div", { class: `r-champ ${classe}` }, el("label", { for: id }, nom), controle);
  const saisie = (id, name, attrs) => el("input", { id, name, required: true, maxlength: "80", ...attrs });

  function majTotal() {
    const t = tarifs.find((x) => x.id === choix.value);
    total.textContent = WE.montant(t.prix * Number(quantite.value));
  }

  // 8 anciens chiffres ou 10 nouveaux chiffres du Bénin, sinon indicatif obligatoire
  function telephone(brut) {
    const international = /^\s*(\+|00)/.test(brut);
    let n = brut.replace(/\D/g, "").replace(/^00/, "");
    if (!international && /^01\d{8}$/.test(n)) n = `229${n}`;
    else if (!international && /^\d{8}$/.test(n)) n = `22901${n}`;
    else if (/^229\d{8}$/.test(n)) n = `22901${n.slice(3)}`;
    else if (!international && !/^229\d{10}$/.test(n)) return null;
    return /^\d{10,15}$/.test(n) ? n : null;
  }

  const form = el("form", { class: "r-form", novalidate: true, onsubmit: envoyer },
    el("h2", {}, "Vos informations"),
    el("p", { class: "r-aide" }, "Votre ticket avec QR code apparaît sur votre page personnelle dès que le paiement est reçu."),
    el("div", { class: "r-grille" },
      champ("r-prenom", "Prénom", saisie("r-prenom", "prenom", { autocomplete: "given-name" })),
      champ("r-nom", "Nom", saisie("r-nom", "nom", { autocomplete: "family-name" })),
      champ("r-tel", "Numéro WhatsApp", saisie("r-tel", "telephone", { type: "tel", autocomplete: "tel", placeholder: "01 XX XX XX XX", maxlength: "25" }), "large"),
      champ("r-tarif", "Billet", choix),
      champ("r-quantite", "Nombre de billets", quantite)),
    el("p", { class: "r-total" }, "Total à payer : ", total),
    el("p", { class: "r-aide" }, "En validant, vous acceptez les ", el("a", { href: "conditions.html", target: "_blank" }, "conditions générales"),
      ". Vos informations servent à gérer votre réservation : voir la ", el("a", { href: "confidentialite.html", target: "_blank" }, "politique de confidentialité"), "."),
    erreur, bouton);
  zone.replaceChildren(form);
  majTotal();

  async function envoyer(ev) {
    ev.preventDefault();
    const f = form.elements;
    const tel = telephone(f.telephone.value);
    erreur.textContent = "";
    if (!f.prenom.value.trim() || !f.nom.value.trim()) return void (erreur.textContent = "Indiquez votre prénom et votre nom.");
    if (!tel) return void (erreur.textContent = "Vérifiez votre numéro. Hors du Bénin, commencez par l'indicatif, par exemple +33.");
    bouton.disabled = true;
    bouton.textContent = "Enregistrement…";
    try {
      const r = await WE.rpc("creer_reservation", {
        p_prenom: f.prenom.value, p_nom: f.nom.value, p_telephone: tel,
        p_tarif: choix.value, p_quantite: Number(quantite.value),
      });
      confirmer(r, `${f.prenom.value.trim()} ${f.nom.value.trim()}`);
    } catch (e) {
      erreur.textContent = e.message;
      bouton.disabled = false;
      bouton.textContent = "Valider ma réservation";
    }
  }

  function confirmer(r, nom) {
    const lien = new URL(`ticket.html#${r.jeton}`, location.href).href;
    try { localStorage.setItem("we-reservation", r.jeton); } catch { /* navigation privée */ }
    const texte = [
      "Bonjour, j'ai réservé sur le site Winner Event's.", `Référence : ${r.reference}`, `Nom : ${nom}`,
      `Billet : ${r.tarif} × ${r.quantite}`, `Total : ${WE.montant(r.montant)}`,
      "Comment puis-je payer ?",
    ].join("\n");
    const consigne = window.WE_REGLAGES?.evenement?.paiement;
    zone.replaceChildren(el("div", { class: "r-form r-fini", tabindex: "-1" },
      el("h2", {}, "Réservation enregistrée"),
      el("p", {}, "Référence ", el("strong", {}, r.reference), `, total à payer ${WE.montant(r.montant)}.`),
      el("p", {}, consigne || "Dernière étape : écrivez-nous sur WhatsApp pour payer. Votre place est garantie après réception du paiement."),
      el("a", { class: "btn-ticket btn-ticket-solid", href: lienMessage(texte), target: "_blank", rel: "noopener" }, "Continuer sur WhatsApp"),
      el("a", { class: "btn-ticket r-second", href: lien }, "Ouvrir ma page ticket"),
      el("p", { class: "r-aide" }, "Gardez cette page : votre ticket s'y affichera après le paiement.")));
    zone.firstChild.focus({ preventScroll: true });
    zone.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // Retrouver une réservation faite sur ce téléphone
  let deja = null;
  try { deja = localStorage.getItem("we-reservation"); } catch { /* navigation privée */ }
  if (deja) zone.append(el("p", { class: "r-deja" }, "Vous avez déjà réservé ? ",
    el("a", { href: `ticket.html#${encodeURIComponent(deja)}` }, "Voir mon ticket")));
})();
