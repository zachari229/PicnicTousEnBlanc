// ─── Vente en espèces par un vendeur partenaire ───────────
(async () => {
  const { el, montant } = WE;
  const zone = document.getElementById("vente");
  const message = (texte) => zone.replaceChildren(el("p", { class: "bloc" }, texte));
  if (!WE.pret) return message("La base de données n'est pas encore connectée.");

  // Le lien personnel contient l'accès après le # ; il est gardé sur ce téléphone
  const recu = decodeURIComponent(location.hash.slice(1));
  if (recu) {
    localStorage.setItem("we-vente", recu);
    history.replaceState(null, "", location.pathname);
  }
  const acces = localStorage.getItem("we-vente");
  if (!acces) return message("Ouvrez le lien de vente que l'organisateur vous a envoyé.");

  let etat, tarifs;
  async function charger() {
    [etat, tarifs] = await Promise.all([WE.rpc("etat_vente", { p_acces: acces }), WE.lire("tarifs")]);
    document.getElementById("vendeur").textContent = etat.vendeur;
  }
  const nouvelleCle = () => "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
    (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
  const champ = (id, nom, controle) => el("div", { class: "champ" }, el("label", { for: id }, nom), controle);

  function accueil() {
    let cle = nouvelleCle();
    const erreur = el("p", { class: "erreur", role: "alert" });
    const c = {
      prenom: el("input", { id: "v-prenom", maxlength: "80", autocomplete: "off" }),
      nom: el("input", { id: "v-nom", maxlength: "80", autocomplete: "off" }),
      tel: el("input", { id: "v-tel", type: "tel", maxlength: "25", autocomplete: "off", placeholder: "01 XX XX XX XX" }),
      tarif: el("select", { id: "v-tarif", onchange: () => total() }, tarifs.map((t) => el("option", { value: t.id }, `${t.nom} : ${montant(t.prix)}`))),
      quantite: el("select", { id: "v-quantite", onchange: () => total() }, Array.from({ length: 10 }, (_, i) => el("option", { value: String(i + 1) }, String(i + 1)))),
    };
    const somme = el("strong", {});
    const prix = () => (tarifs.find((t) => t.id === c.tarif.value)?.prix || 0) * Number(c.quantite.value);
    const total = () => { somme.textContent = montant(prix()); };
    total();
    const envoi = el("button", { class: "bouton grand" }, "Espèces reçues, créer le ticket");
    const du = etat.encaisse - etat.remis;
    zone.replaceChildren(
      tarifs.length ? el("form", { class: "bloc", novalidate: true, onsubmit: async (ev) => {
        ev.preventDefault();
        erreur.textContent = "";
        if (!c.prenom.value.trim() || !c.nom.value.trim()) { erreur.textContent = "Indiquez le prénom et le nom de l'acheteur."; return; }
        let tel = c.tel.value.replace(/\D/g, "").replace(/^00/, "");
        if (/^01\d{8}$/.test(tel)) tel = `229${tel}`;
        if (tel && !/^\d{11,15}$/.test(tel)) { erreur.textContent = "Ce numéro n'est pas complet. Vous pouvez aussi le laisser vide."; return; }
        envoi.disabled = true;
        envoi.textContent = "Création du ticket…";
        try {
          const v = await WE.rpc("vendre_ticket", { p_acces: acces, p_cle: cle, p_prenom: c.prenom.value, p_nom: c.nom.value,
            p_telephone: tel, p_tarif: c.tarif.value, p_quantite: Number(c.quantite.value) });
          await charger().catch(() => {});
          return remettre(v, true);
        } catch (e) { erreur.textContent = e.message; }
        envoi.disabled = false;
        envoi.textContent = "Espèces reçues, créer le ticket";
      } }, el("h1", {}, "Vendre un ticket"),
        champ("v-prenom", "Prénom de l'acheteur", c.prenom), champ("v-nom", "Nom de l'acheteur", c.nom),
        champ("v-tel", "Son téléphone (facultatif)", c.tel), champ("v-tarif", "Billet", c.tarif), champ("v-quantite", "Nombre de billets", c.quantite),
        el("p", { class: "v-total" }, "À encaisser : ", somme), erreur, envoi)
        : el("p", { class: "bloc" }, "Aucun billet n'est en vente pour le moment."),
      el("section", { class: "bloc" }, el("h2", {}, "Mes ventes"),
        el("p", {}, `Encaissé : ${montant(etat.encaisse)}. Déjà remis : ${montant(etat.remis)}.`),
        el("p", { class: "v-total" }, "À remettre à l'organisateur : ", el("strong", {}, montant(du))),
        etat.ventes.map((v) => el("div", { class: "element sans" },
          el("div", {}, el("p", { class: "titre" }, `${v.prenom} ${v.nom}`),
            el("p", { class: "aide" }, `${v.tarif} × ${v.quantite}, ${montant(v.montant)}, ${v.reference}${v.statut === "confirmee" ? "" : ", annulée"}`)),
          v.statut === "confirmee" && el("div", { class: "actions" }, el("button", { type: "button", class: "bouton petit second", onclick: () => remettre(v) }, "Revoir le ticket")))),
        !etat.ventes.length && el("p", { class: "aide" }, "Aucune vente pour le moment."),
        el("p", { class: "aide" }, "Une erreur ? Demandez à l'organisateur d'annuler la vente.")));
  }

  function remettre(v, neuf) {
    const lien = `${location.origin}/pages/ticket.html#${v.jeton}`;
    const codes = v.codes.map(WE.codeLisible);
    const plusieurs = codes.length > 1;
    const debut = `Bonjour ${v.prenom}, voici ${plusieurs ? "vos tickets" : "votre ticket"} pour le PicNic Tous en Blanc`;
    const sms = `PicNic Tous en Blanc. ${plusieurs ? "Vos codes d'entree" : "Votre code d'entree"} : ${codes.join(", ")}. Une seule entree par code, ne le partagez pas.`;
    zone.replaceChildren(el("div", { class: "bloc", tabindex: "-1" },
      el("h1", {}, neuf ? "Ticket créé" : "Ticket"),
      el("p", {}, `${v.prenom} ${v.nom}, ${v.tarif} × ${v.quantite}, ${montant(v.montant)}`),
      el("p", { class: "v-consigne" }, plusieurs ? "Codes à donner, un par personne :" : "Code à donner à l'acheteur :"),
      el("div", { class: "v-codes" }, codes.map((x) => el("strong", {}, x))),
      el("p", { class: "aide" }, "Sans smartphone, écrivez ce code sur un papier avec le nom de l'acheteur. À l'entrée, l'équipe le saisit à la place du QR code."),
      el("div", { class: "v-boutons" },
        WE_TICKET.envoi({ jeton: v.jeton, prenom: v.prenom, telephone: v.telephone,
          texte: `${debut}. Présentez le QR code à l'entrée.\nSi vous perdez ${plusieurs ? "ces photos, téléchargez de nouveau vos tickets" : "cette photo, téléchargez de nouveau votre ticket"} ici : ${lien}\nÀ bientôt !`,
          texteLien: `${debut} : ${lien}\nPrésentez le QR code à l'entrée. À bientôt !` }),
        v.telephone && el("a", { class: "bouton second", href: `sms:+${v.telephone}?body=${encodeURIComponent(sms)}` }, "Envoyer le code par SMS"),
        el("a", { class: "bouton second", target: "_blank", rel: "noopener", href: lien }, "Voir le QR code"),
        el("button", { class: "bouton second", onclick: accueil }, neuf ? "Vendre un autre ticket" : "Retour"))));
    zone.firstChild.focus({ preventScroll: true });
    scrollTo(0, 0);
  }

  try {
    await charger();
    accueil();
  } catch (e) {
    zone.replaceChildren(el("div", { class: "bloc" }, el("p", {}, e.message), el("button", { class: "bouton", onclick: () => location.reload() }, "Réessayer")));
  }
})();
