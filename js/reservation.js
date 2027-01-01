// ─── Réservation : formulaire, paiement, puis enregistrement ───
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
          if (!form.isConnected) zone.replaceChildren(form);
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
  const bouton = el("button", { class: "btn-ticket btn-ticket-solid" }, "Continuer vers le paiement");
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
    el("p", { class: "r-aide" }, "Étape 1 sur 2. Vous paierez à l'étape suivante, puis votre réservation sera enregistrée."),
    el("div", { class: "r-grille" },
      champ("r-prenom", "Prénom", saisie("r-prenom", "prenom", { autocomplete: "given-name" })),
      champ("r-nom", "Nom", saisie("r-nom", "nom", { autocomplete: "family-name" })),
      champ("r-tel", "Numéro WhatsApp", saisie("r-tel", "telephone", { type: "tel", autocomplete: "tel", placeholder: "01 XX XX XX XX", maxlength: "25" }), "large"),
      champ("r-tarif", "Billet", choix),
      champ("r-quantite", "Nombre de billets", quantite)),
    el("p", { class: "r-total" }, "Total à payer : ", total),
    el("p", { class: "r-aide" }, "En continuant, vous acceptez les ", el("a", { href: "conditions.html", target: "_blank" }, "conditions générales"),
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
    bouton.textContent = "Un instant…";
    try {
      // Personne ne doit payer pour un billet épuisé
      if (!(await WE.rpc("places_disponibles", { p_tarif: choix.value, p_quantite: Number(quantite.value) }))) {
        throw new Error("Il ne reste plus assez de places pour ce billet.");
      }
      const d = { prenom: f.prenom.value.trim(), nom: f.nom.value.trim(), tel, tarif: choix.value, quantite: Number(quantite.value) };
      garder(d);
      payer(d);
    } catch (e) { erreur.textContent = e.message; }
    bouton.disabled = false;
    bouton.textContent = "Continuer vers le paiement";
  }

  // On quitte souvent la page pour payer : les réponses restent dans cet onglet
  const OPERATEURS = [["mtn", "MTN"], ["moov", "Moov"], ["celtiis", "Celtiis"]];
  const BROUILLON = "we-brouillon";
  function garder(d) {
    try { d ? sessionStorage.setItem(BROUILLON, JSON.stringify(d)) : sessionStorage.removeItem(BROUILLON); } catch { /* navigation privée */ }
  }
  function montrer(contenu) {
    zone.replaceChildren(contenu);
    contenu.focus({ preventScroll: true });
    zone.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  const whatsapp = (texte, lien) => el("a", { href: lienMessage(texte), target: "_blank", rel: "noopener" }, lien);

  function payer(d) {
    const t = tarifs.find((x) => x.id === d.tarif);
    const e = window.WE_REGLAGES?.evenement || {};
    const montant = t.prix * d.quantite;
    const alerte = el("p", { class: "r-erreur", role: "alert" });
    const envoi = el("button", { class: "btn-ticket btn-ticket-solid" }, "J'ai payé, enregistrer ma réservation");
    let capture = "";
    const apercu = el("img", { class: "r-apercu", alt: "Votre capture d'écran", hidden: true });
    const nomBouton = el("span", {}, "Choisir la capture d'écran");
    const fichier = el("input", { id: "r-capture", type: "file", accept: "image/*", onchange: async () => {
      if (!fichier.files[0]) return;
      alerte.textContent = "";
      capture = "";
      apercu.hidden = true;
      nomBouton.textContent = "Préparation de l'image…";
      try {
        const image = await alleger(fichier.files[0]);
        apercu.src = image;
        apercu.hidden = false;
        capture = image.split(",")[1];
      } catch { alerte.textContent = "Cette image n'est pas lisible. Choisissez une autre capture d'écran."; }
      nomBouton.textContent = capture ? "Changer la capture" : "Choisir la capture d'écran";
      fichier.value = "";
    } });
    const ligne = (nom, valeur, aCopier) => el("div", { class: "r-info" }, el("span", {}, nom), el("strong", {}, valeur),
      aCopier && el("button", { type: "button", onclick: async (ev) => {
        const b = ev.currentTarget;
        try { await navigator.clipboard.writeText(aCopier); b.textContent = "Copié"; } catch { b.textContent = "Copie impossible"; }
        setTimeout(() => { b.textContent = "Copier"; }, 2000);
      } }, "Copier"));
    // Sans numéro pour l'opérateur choisi, on envoie vers le premier numéro disponible
    const numeros = OPERATEURS.filter(([cle]) => e[`paiement_${cle}`]);
    const vers = el("div");
    const envoiAutre = el("p", { class: "r-aide" });
    function majNumero() {
      const choisi = OPERATEURS.find(([cle]) => cle === d.operateur);
      const cible = numeros.find((o) => o === choisi) || numeros[0];
      if (!cible) return;
      const numero = e[`paiement_${cible[0]}`];
      vers.replaceChildren(...[ligne(`Numéro ${cible[1]}`, numero, numero.replace(/[^\d+]/g, "")), e.paiement_nom && ligne("Au nom de", e.paiement_nom)].filter(Boolean));
      envoiAutre.textContent = choisi && cible !== choisi
        ? `C'est un numéro ${cible[1]}. Depuis ${choisi[1]}, choisissez l'envoi vers un autre réseau. Votre opérateur peut ajouter des frais : le montant reçu doit être complet.` : "";
    }
    majNumero();
    montrer(el("form", { class: "r-form", tabindex: "-1", novalidate: true, onsubmit: async (ev) => {
      ev.preventDefault();
      alerte.textContent = "";
      if (!d.operateur) {
        alerte.textContent = "Choisissez votre opérateur de paiement.";
        return;
      }
      if (!capture) {
        alerte.textContent = "Ajoutez la capture d'écran de votre paiement.";
        return;
      }
      envoi.disabled = true;
      envoi.textContent = "Enregistrement…";
      try {
        const r = await WE.rpc("creer_reservation", {
          p_prenom: d.prenom, p_nom: d.nom, p_telephone: d.tel, p_tarif: d.tarif, p_quantite: d.quantite, p_capture: capture,
          p_operateur: { mtn: "MTN Mobile Money", moov: "Moov Money", celtiis: "Celtiis Cash" }[d.operateur],
        });
        garder(null);
        await confirmer(r, `${d.prenom} ${d.nom}`, OPERATEURS.find(([cle]) => cle === d.operateur)[1]);
      } catch (err) {
        alerte.textContent = err.message;
        envoi.disabled = false;
        envoi.textContent = "J'ai payé, enregistrer ma réservation";
      }
    } },
      el("h2", {}, "Payez pour terminer"),
      el("p", { class: "r-aide" }, `Étape 2 sur 2. ${d.prenom} ${d.nom}, ${t.nom} × ${d.quantite}. Votre réservation n'est pas encore enregistrée.`),
      el("fieldset", { class: "r-ops" }, el("legend", {}, "1. Avec quel opérateur payez-vous ?"), OPERATEURS.map(([cle, nom]) =>
        el("label", {}, el("input", { type: "radio", name: "operateur", value: cle, checked: d.operateur === cle, onchange: () => { d.operateur = cle; garder(d); majNumero(); } }), nom))),
      el("p", {}, el("strong", {}, "2. Envoyez ce montant exact :")),
      el("div", { class: "r-paie" },
        ligne("Montant", WE.montant(montant), String(montant)),
        vers),
      envoiAutre,
      !numeros.length && el("p", {}, whatsapp("Bonjour, je souhaite payer ma réservation. Quel est le numéro de paiement ?", "Demandez-nous le numéro de paiement sur WhatsApp.")),
      e.paiement && el("p", {}, e.paiement),
      el("div", { class: "r-champ" }, el("p", {}, el("strong", {}, "3. Ajoutez la capture d'écran du paiement")),
        apercu, el("label", { class: "btn-ticket r-second r-fichier" }, fichier, nomBouton),
        el("p", { class: "r-aide" }, "Faites une capture du message ou du SMS qui confirme le paiement. Le montant et la date doivent se lire. Elle accompagnera votre message WhatsApp à l'organisateur. Ne montrez jamais votre code secret.")),
      alerte, envoi,
      el("button", { type: "button", class: "btn-ticket r-second", onclick: () => { garder(null); montrer(form); } }, "Modifier mes informations"),
      el("p", { class: "r-aide" }, "Autre moyen de paiement ou capture impossible ? ",
        whatsapp(`Bonjour, j'ai une question sur le paiement de ma réservation : ${d.prenom} ${d.nom}, ${t.nom} × ${d.quantite}, ${WE.montant(montant)}.`, "Écrivez-nous sur WhatsApp"), ".")));
  }

  // Image réduite avant l'envoi : rapide même avec une connexion lente
  async function alleger(f) {
    const img = new Image();
    img.src = URL.createObjectURL(f);
    try {
      await img.decode();
      for (const [cote, qualite] of [[1500, 0.7], [1200, 0.6], [900, 0.5], [700, 0.4]]) {
        const e = Math.min(1, cote / Math.max(img.naturalWidth, img.naturalHeight));
        const c = el("canvas", { width: String(Math.max(1, Math.round(img.naturalWidth * e))), height: String(Math.max(1, Math.round(img.naturalHeight * e))) });
        const x = c.getContext("2d");
        x.fillStyle = "#fff";
        x.fillRect(0, 0, c.width, c.height);
        x.drawImage(img, 0, 0, c.width, c.height);
        const image = c.toDataURL("image/jpeg", qualite);
        if (image.length < 270000) return image;
      }
      throw new Error("trop lourde");
    } finally { URL.revokeObjectURL(img.src); }
  }

  async function confirmer(r, nom, operateur) {
    const lien = new URL(`ticket.html#${r.jeton}`, location.href).href;
    try { localStorage.setItem("we-reservation", r.jeton); } catch { /* navigation privée */ }
    const capture = await WE.lienCapture(r.jeton);
    const texte = [
      "Bonjour, je viens de payer ma réservation sur le site Winner Event's. Merci de confirmer mon paiement pour que je puisse télécharger mon ticket.",
      `Réservation : ${r.reference}`, `Nom : ${nom}`, `Billet : ${r.tarif} × ${r.quantite}`,
      `Montant payé : ${WE.montant(r.montant)}`, `Payé avec : ${operateur}`, capture ? `Capture du paiement : ${capture}` : "La capture d'écran du paiement est jointe à ma réservation.",
    ].join("\n");
    montrer(el("div", { class: "r-form r-fini", tabindex: "-1" },
      el("h2", {}, "Réservation enregistrée"),
      el("p", {}, "Référence ", el("strong", {}, r.reference), `, ${WE.montant(r.montant)}. Nous devons encore vérifier votre paiement.`),
      el("p", {}, "Prévenez-nous sur WhatsApp : le message est déjà écrit et votre capture d'écran l'accompagne. Votre ticket apparaîtra sur votre page ticket dès que le paiement est confirmé."),
      el("a", { class: "btn-ticket btn-ticket-solid", href: lienMessage(texte), target: "_blank", rel: "noopener" }, "Demander la confirmation sur WhatsApp"),
      el("a", { class: "btn-ticket r-second", href: lien }, "Ouvrir ma page ticket")));
  }

  // Retrouver une réservation faite sur ce téléphone
  let deja = null;
  try { deja = localStorage.getItem("we-reservation"); } catch { /* navigation privée */ }
  if (deja) zone.append(el("p", { class: "r-deja" }, "Vous avez déjà réservé ? ",
    el("a", { href: `ticket.html#${encodeURIComponent(deja)}` }, "Voir mon ticket")));

  // Retour sur la page après être allé payer
  let brouillon = null;
  try { brouillon = JSON.parse(sessionStorage.getItem(BROUILLON)); } catch { /* rien à reprendre */ }
  if (brouillon && tarifs.some((t) => t.id === brouillon.tarif)) {
    Object.assign(form.elements.prenom, { value: brouillon.prenom });
    Object.assign(form.elements.nom, { value: brouillon.nom });
    Object.assign(form.elements.telephone, { value: `+${brouillon.tel}` });
    choix.value = brouillon.tarif;
    quantite.value = String(brouillon.quantite);
    majTotal();
    payer(brouillon);
  }
})();
