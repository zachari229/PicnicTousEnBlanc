// ─── Tableau de bord administrateur ───────────────────────
// Les droits sont vérifiés par la base (supabase/schema.sql), pas par cette page.
(async () => {
  const { el, montant } = WE;
  const app = document.getElementById("app");
  if (!WE.pret) {
    app.replaceChildren(el("div", { class: "centre" }, el("h1", {}, "Administration"),
      el("p", {}, "La base de données n'est pas encore connectée (js/config.js).")));
    return;
  }
  const sb = supabase.createClient(WE_CONFIG.url, WE_CONFIG.cle);

  // ── Outils ──────────────────────────────────────────────
  const avisZone = document.getElementById("avis");
  let minuterie;
  function avis(t) {
    avisZone.textContent = t;
    clearTimeout(minuterie);
    minuterie = setTimeout(() => (avisZone.textContent = ""), 5000);
  }
  async function ok(requete) {
    const { data, error } = await requete;
    if (error) {
      console.error(error);
      throw new Error(error.code === "P0001" ? error.message : `L'action a échoué : ${error.message}`);
    }
    return data;
  }
  // Désactive le bouton pendant l'action et affiche l'erreur éventuelle
  const agir = (fn) => async (ev) => {
    const b = ev?.currentTarget;
    if (b) b.disabled = true;
    try { await fn(); } catch (e) { avis(e.message); } finally { if (b) b.disabled = false; }
  };
  const bouton = (texte, fn, classe = "") => el("button", { type: "button", class: `bouton ${classe}`, onclick: agir(fn) }, texte);
  const date = (d) => new Date(d).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });
  async function tout(table, colonnes, tri) {
    const lignes = [];
    for (let i = 0; ; i += 1000) {
      const lot = await ok(sb.from(table).select(colonnes).order(tri, { ascending: false }).order("id").range(i, i + 999));
      lignes.push(...lot);
      if (lot.length < 1000) return lignes;
    }
  }
  function fenetre(titre, ...contenu) {
    const d = el("dialog", {}, el("h2", {}, titre), ...contenu);
    d.addEventListener("close", () => d.remove());
    document.body.append(d);
    d.showModal();
    return d;
  }
  function confirmer(titre, texte, action) {
    return new Promise((fin) => {
      let oui = false;
      const d = fenetre(titre, el("p", {}, texte), el("div", { class: "actions" },
        el("button", { class: "bouton second", onclick: () => d.close() }, "Retour"),
        el("button", { class: "bouton danger", onclick: () => { oui = true; d.close(); } }, action)));
      d.addEventListener("close", () => fin(oui));
    });
  }
  async function copier(texte) {
    try { await navigator.clipboard.writeText(texte); avis("Lien copié."); }
    catch { fenetre("Copiez ce lien", el("p", { class: "lien-copie" }, texte)); }
  }

  // ── Fichiers : les photos sont réduites avant l'envoi ───
  async function reduire(fichier, cote = 1600, format = "image/webp", qualite = 0.82) {
    const img = await createImageBitmap(fichier, { imageOrientation: "from-image" }).catch(() => {
      throw new Error(`« ${fichier.name} » n'est pas une photo lisible. Utilisez JPG, PNG ou WebP.`);
    });
    const e = Math.min(1, cote / Math.max(img.width, img.height));
    const c = el("canvas", { width: String(Math.round(img.width * e)), height: String(Math.round(img.height * e)) });
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    if (format === "image/jpeg") return new Promise((r) => c.toBlob(r, format, qualite));
    // WebP garde la transparence des logos ; Safari renvoie du PNG s'il ne sait pas le créer
    let b = await new Promise((r) => c.toBlob(r, "image/webp", qualite));
    if (b.type !== "image/webp" && fichier.type !== "image/png") b = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.85));
    return b;
  }
  async function deposer(espace, corps, dossier, nom) {
    const ext = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png", "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov" }[corps.type];
    if (!ext) throw new Error(`Le format de « ${nom} » n'est pas accepté. Utilisez MP4 pour une vidéo.`);
    const chemin = `${dossier}/${crypto.randomUUID()}.${ext}`;
    await ok(sb.storage.from(espace).upload(chemin, corps, { contentType: corps.type, cacheControl: "31536000" }));
    return chemin;
  }
  const adresse = (chemin) => sb.storage.from("medias").getPublicUrl(chemin).data.publicUrl;
  async function envoyer(fichier, dossier) {
    const chemin = await deposer("medias", await reduire(fichier), dossier, fichier.name);
    return { chemin, url: adresse(chemin) };
  }
  const effacerFichier = async (chemin, espace = "medias") => { if (chemin) await ok(sb.storage.from(espace).remove([chemin])); };

  // Première image d'une vidéo, pour l'aperçu public. Null si le navigateur ne sait pas la lire.
  function affiche(fichier) {
    return new Promise((fin) => {
      const v = el("video", { muted: true, playsinline: true, preload: "auto" });
      const terminer = (b) => { clearTimeout(limite); URL.revokeObjectURL(v.src); fin(b); };
      const limite = setTimeout(() => terminer(null), 15000);
      v.muted = true;
      v.onerror = () => terminer(null);
      v.onloadeddata = () => { v.currentTime = Math.min(1, (v.duration || 2) / 2); };
      v.onseeked = () => {
        const e = Math.min(1, 1000 / Math.max(v.videoWidth, v.videoHeight));
        const c = el("canvas", { width: String(Math.round(v.videoWidth * e)), height: String(Math.round(v.videoHeight * e)) });
        c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
        c.toBlob(terminer, "image/jpeg", 0.75);
      };
      v.src = URL.createObjectURL(fichier);
    });
  }
  // Galerie : aperçu réduit pour tous, original dans l'espace privé pour les participants
  async function envoyerMedia(fichier) {
    const video = fichier.type.startsWith("video/");
    if (video && fichier.size > 50 * 1024 * 1024) throw new Error(`« ${fichier.name} » dépasse 50 Mo. Publiez-la sur YouTube, puis ajoutez son lien.`);
    const apercu = video ? await affiche(fichier) : await reduire(fichier, 1000, "image/webp", 0.75);
    const original = await deposer("originaux", video ? fichier : await reduire(fichier, 2560, "image/jpeg", 0.88), "galerie", fichier.name);
    let chemin = null;
    try { if (apercu) chemin = await deposer("medias", apercu, "galerie", fichier.name); }
    catch (e) { await effacerFichier(original, "originaux"); throw e; }
    return { type: video ? "video" : "photo", chemin, url: chemin && adresse(chemin), original_chemin: original };
  }

  // ── Connexion ───────────────────────────────────────────
  function pageConnexion() {
    const erreur = el("p", { class: "erreur", role: "alert" });
    const email = el("input", { type: "email", id: "email", autocomplete: "username", required: true });
    const passe = el("input", { type: "password", id: "passe", autocomplete: "current-password", required: true });
    app.replaceChildren(el("form", { class: "connexion", onsubmit: async (ev) => {
      ev.preventDefault();
      erreur.textContent = "";
      const { error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: passe.value });
      if (error) {
        erreur.textContent = error.code === "invalid_credentials" ? "E-mail ou mot de passe incorrect." : "Connexion impossible. Réessayez dans un instant.";
        return;
      }
      demarrer();
    } }, el("h1", {}, "Administration"), erreur,
      el("div", { class: "champ" }, el("label", { for: "email" }, "E-mail"), email),
      el("div", { class: "champ" }, el("label", { for: "passe" }, "Mot de passe"), passe),
      el("button", { class: "bouton" }, "Se connecter"),
      bouton("Mot de passe oublié", async () => {
        if (!email.value.trim()) { erreur.textContent = "Écrivez d'abord votre e-mail."; return; }
        await ok(sb.auth.resetPasswordForEmail(email.value.trim(), { redirectTo: `${location.origin}/we-admin/` }));
        avis("Si ce compte existe, un e-mail vient d'être envoyé.");
      }, "second")));
  }
  function changerMotDePasse() {
    const p = el("input", { type: "password", id: "nouveau", autocomplete: "new-password", minlength: "10", required: true });
    const erreur = el("p", { class: "erreur", role: "alert" });
    const d = fenetre("Nouveau mot de passe", erreur, el("form", { onsubmit: async (ev) => {
      ev.preventDefault();
      const { error } = await sb.auth.updateUser({ password: p.value });
      if (error) { erreur.textContent = `Mot de passe refusé : ${error.message}`; return; }
      d.close();
      avis("Mot de passe changé.");
    } }, el("div", { class: "champ" }, el("label", { for: "nouveau" }, "Au moins 10 caractères"), p),
      el("div", { class: "actions" }, el("button", { type: "button", class: "bouton second", onclick: () => d.close() }, "Retour"), el("button", { class: "bouton" }, "Enregistrer"))));
  }

  // ── Tableau de bord ─────────────────────────────────────
  const chiffre = (valeur, nom) => el("div", { class: "chiffre" }, el("b", {}, valeur), el("span", {}, nom));
  async function pageAccueil(page) {
    const [res, tickets, tarifs] = await Promise.all([
      tout("reservations", "id,statut,quantite,montant,tarif_id", "cree_le"),
      tout("tickets", "id,statut", "id"),
      ok(sb.from("tarifs").select("*").order("ordre")),
    ]);
    const conf = res.filter((r) => r.statut === "confirmee");
    const att = res.filter((r) => r.statut === "en_attente");
    const somme = (l, c) => l.reduce((s, r) => s + r[c], 0);
    page.append(
      el("div", { class: "tete" }, el("h1", {}, "Tableau de bord")),
      el("div", { class: "chiffres" },
        chiffre(montant(somme(conf, "montant")), "encaissés (réservations validées)"),
        chiffre(String(somme(conf, "quantite")), "billets vendus"),
        chiffre(String(att.length), `réservations à valider (${montant(somme(att, "montant"))})`),
        chiffre(`${tickets.filter((t) => t.statut === "utilise").length} / ${tickets.filter((t) => t.statut !== "annule").length}`, "personnes entrées")),
      el("div", { class: "bloc" }, el("h2", {}, "Ventes par billet"), tarifs.map((t) => {
        const v = somme(conf.filter((r) => r.tarif_id === t.id), "quantite");
        return el("div", { class: "element sans" }, el("p", { class: "titre" }, t.nom),
          el("p", {}, t.places === null ? `${v} vendus, sans limite` : `${v} vendus sur ${t.places}, reste ${Math.max(0, t.places - v)}`));
      })),
      att.length ? bouton("Voir les réservations à valider", () => aller("reservations")) : "");
  }

  // ── Réservations ────────────────────────────────────────
  const ETATS = { en_attente: "À valider", confirmee: "Validée", annulee: "Annulée" };
  const lienTicket = (r) => `${location.origin}/pages/ticket.html#${r.jeton}`;
  async function pageReservations(page) {
    let liste = await tout("reservations", "*,tickets(id,numero,code_court,statut,utilise_le,utilise_par),preuves(taille)", "cree_le");
    const cherche = el("input", { type: "search", placeholder: "Nom, téléphone, vendeur, référence", "aria-label": "Rechercher", oninput: () => afficher() });
    const filtre = el("select", { "aria-label": "État", onchange: () => afficher() },
      el("option", { value: "" }, "Toutes"), Object.entries(ETATS).map(([k, v]) => el("option", { value: k }, v)));
    const zone = el("div");
    page.append(el("div", { class: "tete" }, el("h1", {}, "Réservations"), el("div", { class: "actions" }, bouton("Ajouter", ajouter), bouton("Exporter la liste (Excel)", exporter, "second"))),
      el("div", { class: "bloc" }, el("div", { class: "filtres" }, cherche, filtre), zone));
    const recharger = async () => {
      liste = await tout("reservations", "*,tickets(id,numero,code_court,statut,utilise_le,utilise_par),preuves(taille)", "cree_le");
      afficher();
    };

    function afficher() {
      const q = cherche.value.trim().toLowerCase();
      const visibles = liste.filter((r) => (!filtre.value || r.statut === filtre.value)
        && (!q || `${r.prenom} ${r.nom} ${r.reference} ${r.telephone || ""} ${r.vendeur_nom || ""} ${r.paiement_declare || ""}`.toLowerCase().includes(q) || (/^[\d\s+]+$/.test(q) && (r.telephone || "").includes(q.replace(/\D/g, "")))));
      zone.replaceChildren(...visibles.slice(0, 200).map(ligne),
        visibles.length > 200 ? el("p", { class: "aide" }, `200 premières sur ${visibles.length}. Utilisez la recherche.`) : "",
        visibles.length ? "" : el("p", { class: "centre aide" }, "Aucune réservation ici pour le moment."));
    }
    function ligne(r) {
      const entres = r.tickets.filter((t) => t.statut === "utilise").length;
      return el("div", { class: "element sans" }, el("div", {},
        el("p", {}, el("span", { class: "titre" }, `${r.prenom} ${r.nom} `), el("span", { class: `etat ${r.statut}` }, ETATS[r.statut])),
        el("p", {}, `${r.tarif_nom} × ${r.quantite}, ${montant(r.montant)}${r.telephone ? `, +${r.telephone}` : ", sans téléphone"}`),
        el("p", { class: "aide" }, `${r.reference}, le ${date(r.cree_le)}`, r.paiement_mode && r.confirmee_le ? `, payé par ${r.paiement_mode}${r.paiement_reference ? ` (${r.paiement_reference})` : ""}` : "", r.vendeur_nom && `, vendu par ${r.vendeur_nom}`, entres ? `, ${entres} entrée(s)` : ""),
        r.statut === "en_attente" && el("p", {}, r.preuves ? `Paiement ${r.paiement_mode || ""} à vérifier, capture jointe` : r.paiement_declare ? `Paiement ${r.paiement_mode || ""} à vérifier, référence : ` : "Aucune preuve de paiement", r.paiement_declare && el("strong", {}, r.paiement_declare)),
        r.note && el("p", { class: "aide" }, `Note : ${r.note}`)),
      el("div", { class: "actions serre" },
        r.statut === "en_attente" && bouton("Valider le paiement", () => valider(r), "petit"),
        r.statut === "confirmee" && bouton("Envoyer le ticket", () => envoyerTicket(r, "Envoyer le ticket"), "petit"),
        bouton("Détails", () => details(r), "petit second"), bouton("Supprimer", () => supprimer(r), "petit danger")));
    }
    // Vente en espèces ou par carte : l'administrateur saisit la réservation lui-même
    async function ajouter() {
      const tarifs = await ok(sb.from("tarifs").select("id,nom,prix").eq("visible", true).order("ordre"));
      const c = {
        prenom: el("input", { id: "a-prenom", maxlength: "80", required: true }), nom: el("input", { id: "a-nom", maxlength: "80", required: true }),
        tel: el("input", { id: "a-tel", type: "tel", maxlength: "25", required: true, placeholder: "+229 01 XX XX XX XX" }),
        tarif: el("select", { id: "a-tarif" }, tarifs.map((t) => el("option", { value: t.id }, `${t.nom} : ${montant(t.prix)}`))),
        quantite: el("input", { id: "a-quantite", type: "number", min: "1", max: "10", value: "1", required: true }),
      };
      const erreur = el("p", { class: "erreur", role: "alert" });
      const d = fenetre("Ajouter une réservation", el("p", { class: "aide", style: "margin-bottom:14px" }, "Pour une personne qui paie en espèces ou autrement. Validez ensuite le paiement pour créer son ticket."), erreur,
        el("form", { onsubmit: async (ev) => {
          ev.preventDefault();
          let tel = c.tel.value.replace(/\D/g, "").replace(/^00/, "");
          if (/^01\d{8}$/.test(tel)) tel = `229${tel}`;
          try {
            await ok(sb.rpc("creer_reservation", { p_prenom: c.prenom.value, p_nom: c.nom.value, p_telephone: tel, p_tarif: c.tarif.value, p_quantite: Number(c.quantite.value) }));
            d.close();
            await recharger();
            avis("Réservation ajoutée.");
          } catch (e) { erreur.textContent = e.message; }
        } }, [["prenom", "Prénom"], ["nom", "Nom"], ["tel", "Numéro WhatsApp"], ["tarif", "Billet"], ["quantite", "Nombre de billets"]].map(([k, nom]) =>
          el("div", { class: "champ" }, el("label", { for: `a-${k}` }, nom), c[k])),
          el("div", { class: "actions" }, el("button", { type: "button", class: "bouton second", onclick: () => d.close() }, "Retour"), el("button", { class: "bouton" }, "Ajouter"))));
    }
    async function supprimer(r) {
      const texte = `La réservation ${r.reference} de ${r.prenom} ${r.nom} sera effacée.${r.statut === "confirmee" ? " Elle est validée : ses tickets seront refusés à l'entrée." : ""} Cette action est irréversible.`;
      if (!(await confirmer("Supprimer définitivement ?", texte, "Supprimer"))) return;
      await ok(sb.rpc("supprimer_reservation", { p_id: r.id }));
      await recharger();
      avis("Réservation supprimée.");
    }
    function envoyerTicket(r, titre) {
      const n = r.quantite * r.personnes, lien = lienTicket(r);
      const debut = `Bonjour ${r.prenom}, votre paiement est bien reçu. Voici ${n > 1 ? `vos ${n} tickets` : "votre ticket"} pour le PicNic Tous en Blanc`;
      const f = fenetre(titre, el("p", {}, `${r.prenom} ${r.nom}, ${r.tarif_nom} × ${r.quantite}`),
        WE_TICKET.envoi({ jeton: r.jeton, prenom: r.prenom, telephone: r.telephone,
          texte: `${debut}. Présentez le QR code à l'entrée.\nSi vous perdez ${n > 1 ? "ces photos, téléchargez de nouveau vos tickets" : "cette photo, téléchargez de nouveau votre ticket"} ici : ${lien}\nÀ bientôt !`,
          texteLien: `${debut} : ${lien}\nPrésentez le QR code à l'entrée. À bientôt !` }),
        el("div", { class: "actions" }, bouton("Copier le lien", () => copier(lien), "second"), el("button", { type: "button", class: "bouton second", onclick: () => f.close() }, "Fermer")));
    }

    // Capture d'écran jointe par le client, chargée seulement quand on ouvre la réservation
    function capture(r) {
      if (!r.preuves) return "";
      const zone = el("div", { class: "preuve" }, el("p", { class: "aide" }, "Chargement de la capture…"));
      ok(sb.from("preuves").select("image").eq("reservation_id", r.id).single()).then((p) => {
        const image = el("img", { src: `data:image/jpeg;base64,${p.image}`, alt: "Capture d'écran du paiement" });
        zone.replaceChildren(el("button", { type: "button", "aria-label": "Agrandir la capture", onclick: () => zone.classList.toggle("grande") }, image),
          el("p", { class: "aide" }, "Touchez l'image pour l'agrandir."));
      }).catch((e) => zone.replaceChildren(el("p", { class: "erreur" }, e.message)));
      return zone;
    }
    function valider(r) {
      const mode = el("select", { id: "mode" }, ["MTN Mobile Money", "Moov Money", "Celtiis Cash", "Espèces", "Autre"].map((m) => el("option", {}, m)));
      if (r.paiement_mode) mode.value = r.paiement_mode;
      const ref = el("input", { id: "ref", maxlength: "80", value: r.paiement_declare || "" });
      const erreur = el("p", { class: "erreur", role: "alert" });
      const d = fenetre("Valider le paiement", erreur,
        el("p", { style: "margin-bottom:16px" }, `${r.prenom} ${r.nom}, ${r.quantite} × ${r.tarif_nom}${r.personnes > 1 ? ` (${r.quantite * r.personnes} personnes)` : ""} : ${montant(r.montant)}`),
        capture(r),
        el("p", { style: "margin-bottom:16px" }, r.paiement_declare
          ? `Vérifiez d'abord dans vos SMS que vous avez bien reçu ${montant(r.montant)} avec la référence ${r.paiement_declare}.`
          : `Vérifiez d'abord sur votre compte ou dans vos SMS que vous avez bien reçu ${montant(r.montant)}. Une capture peut être modifiée.`),
        el("div", { class: "champ" }, el("label", { for: "mode" }, "Payé par"), mode),
        el("div", { class: "champ" }, el("label", { for: "ref" }, "Référence du paiement (facultatif)"), ref),
        el("div", { class: "actions" }, el("button", { class: "bouton second", onclick: () => d.close() }, "Retour"),
          bouton("Paiement reçu, créer le ticket", async () => {
            try { await ok(sb.rpc("confirmer_reservation", { p_id: r.id, p_mode: mode.value, p_reference: ref.value })); }
            catch (e) { erreur.textContent = e.message; return; }
            d.close();
            await recharger();
            envoyerTicket(r, "Ticket créé");
          })));
    }
    function details(r) {
      const note = el("textarea", { id: "note", maxlength: "500" }, r.note);
      const fini = async (texte) => { d.close(); await recharger(); avis(texte); };
      const d = fenetre(`${r.prenom} ${r.nom}`,
        el("p", {}, `${r.reference}, ${ETATS[r.statut].toLowerCase()}, ${r.telephone ? `+${r.telephone}` : "sans téléphone"}`),
        capture(r),
        el("div", {}, r.tickets.sort((a, b) => a.numero - b.numero).map((t) => el("div", { class: "element sans" },
          el("div", {}, el("p", {}, `Ticket ${t.numero} : ${WE.codeLisible(t.code_court)}`),
            el("p", { class: "aide" }, { valide: "Pas encore utilisé", annule: "Annulé", utilise: `Entré le ${t.utilise_le && date(t.utilise_le)} (${t.utilise_par})` }[t.statut])),
          el("div", {}, t.statut === "utilise" && bouton("Annuler cette entrée", async () => {
            await ok(sb.rpc("remettre_ticket", { p_ticket: t.id }));
            await fini("Le ticket peut de nouveau servir.");
          }, "petit second"))))),
        el("div", { class: "champ", style: "margin-top:16px" }, el("label", { for: "note" }, "Note interne"), note),
        el("div", { class: "actions" },
          bouton("Copier le lien du client", () => copier(lienTicket(r)), "second"),
          r.statut !== "annulee" && bouton("Annuler la réservation", async () => {
            if (!(await confirmer("Annuler cette réservation ?", "Ses tickets seront refusés à l'entrée. Pensez au remboursement si elle est payée.", "Annuler la réservation"))) return;
            await ok(sb.rpc("annuler_reservation", { p_id: r.id }));
            await fini("Réservation annulée.");
          }, "danger"),
          r.statut === "annulee" && bouton("Valider à nouveau", () => { d.close(); valider(r); }, "second"),
          bouton("Enregistrer la note", async () => {
            await ok(sb.from("reservations").update({ note: note.value.trim() }).eq("id", r.id));
            await fini("Note enregistrée.");
          })));
    }
    function exporter() {
      // L'apostrophe empêche Excel d'exécuter une cellule qui commence comme une formule
      const cellule = (v) => `"${String(v ?? "").replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;
      const lignes = [["Référence", "Prénom", "Nom", "Téléphone", "Billet", "Billets", "Montant (XOF)", "État", "Payé par", "Vendeur", "Référence paiement", "Codes tickets", "Entrées", "Date", "Note"],
        ...liste.map((r) => [r.reference, r.prenom, r.nom, r.telephone, r.tarif_nom, r.quantite, r.montant, ETATS[r.statut], r.paiement_mode, r.vendeur_nom, r.paiement_reference || r.paiement_declare,
          r.tickets.map((t) => WE.codeLisible(t.code_court)).join(" "), r.tickets.filter((t) => t.statut === "utilise").length, date(r.cree_le), r.note])];
      const url = URL.createObjectURL(new Blob(["\ufeff", lignes.map((l) => l.map(cellule).join(";")).join("\r\n")], { type: "text/csv" }));
      el("a", { href: url, download: "reservations-winner-events.csv" }).click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    }
    afficher();
  }

  // ── Listes de contenu : même éditeur pour toutes ────────
  const LISTES = {
    partenaires: { titre: "Partenaires et sponsors", un: "Ajouter un partenaire", nom: (x) => x.nom, detail: (x) => `${x.type === "sponsor" ? "Sponsor" : "Partenaire"}${x.role ? `, ${x.role}` : ""}`, image: true,
      champs: [["nom", "Nom", "texte", true], ["type", "Affiché comme", "choix", { partenaire: "Partenaire (accueil et page Partenaires)", sponsor: "Sponsor (accueil seulement)" }], ["role", "Métier ou fonction", "texte"], ["lien", "Site ou page (facultatif)", "url"], ["image_url", "Photo ou logo", "image"]] },
    programme: { titre: "Programme", un: "Ajouter une activité", nom: (x) => x.titre, detail: (x) => x.description,
      champs: [["titre", "Titre", "texte", true], ["description", "Description", "long"]] },
    tarifs: { titre: "Billets et prix", un: "Ajouter un billet", nom: (x) => x.nom, detail: (x) => `${montant(x.prix)}, ${x.personnes > 1 ? `${x.personnes} personnes par billet, ` : ""}${x.places === null ? "vente sans limite" : `${x.places} billets en vente`}`,
      champs: [["nom", "Nom du billet", "texte", true], ["prix", "Prix du billet (XOF)", "nombre", true], ["personnes", "Nombre de personnes par billet (4 pour un pass Famille : 4 tickets QR)", "nombre", true, 1], ["places", "Nombre de billets à vendre (vide : sans limite)", "nombre"], ["avantages", "Ce que le billet comprend (un par ligne)", "lignes"]] },
    faq: { titre: "Questions fréquentes", un: "Ajouter une question", nom: (x) => x.question, detail: (x) => x.reponse,
      champs: [["question", "Question", "texte", true], ["reponse", "Réponse", "long"]] },
  };
  const visibilite = (table, x, recharger) => bouton(x.visible ? "Masquer" : "Afficher", async () => {
    await ok(sb.from(table).update({ visible: !x.visible }).eq("id", x.id));
    await recharger();
  }, "petit second");
  async function deplacer(table, liste, i, sens) {
    const copie = [...liste];
    [copie[i], copie[i + sens]] = [copie[i + sens], copie[i]];
    for (const [n, x] of copie.entries()) if (x.ordre !== n + 1) await ok(sb.from(table).update({ ordre: n + 1 }).eq("id", x.id));
  }
  const fleches = (table, liste, i, recharger) => [
    i > 0 && el("button", { class: "bouton petit second", "aria-label": "Monter", onclick: agir(async () => { await deplacer(table, liste, i, -1); await recharger(); }) }, "↑"),
    i < liste.length - 1 && el("button", { class: "bouton petit second", "aria-label": "Descendre", onclick: agir(async () => { await deplacer(table, liste, i, 1); await recharger(); }) }, "↓"),
  ];

  const pageListe = (table) => async (page) => {
    const L = LISTES[table];
    const zone = el("div", { class: "bloc" });
    let liste = [];
    const recharger = async () => {
      liste = await ok(sb.from(table).select("*").order("ordre").order("id"));
      zone.replaceChildren(...liste.map((x, i) => el("div", { class: `element ${L.image ? "" : "sans"}` },
        L.image && (x.image_url ? el("img", { class: "vignette", src: x.image_url, alt: "" }) : el("div", { class: "vignette" }, "Sans photo")),
        el("div", { class: x.visible ? "" : "masque" }, el("p", { class: "titre" }, L.nom(x)), el("p", { class: "aide" }, x.visible ? L.detail(x) : `Masqué. ${L.detail(x)}`)),
        el("div", { class: "actions serre" }, fleches(table, liste, i, recharger), visibilite(table, x, recharger), bouton("Modifier", () => editer(x), "petit"), bouton("Supprimer", () => supprimer(x), "petit danger")))),
        liste.length ? "" : el("p", { class: "centre aide" }, "La liste est vide."));
    };
    page.append(el("div", { class: "tete" }, el("h1", {}, L.titre), bouton(L.un, () => editer(null))), zone);
    await recharger();

    async function supprimer(x) {
      if (!(await confirmer("Supprimer définitivement ?", `« ${L.nom(x)} » sera effacé du site et de cette liste. Cette action est irréversible.`, "Supprimer"))) return;
      await ok(sb.from(table).delete().eq("id", x.id));
      await effacerFichier(x.image_chemin);
      await recharger();
      avis("Supprimé définitivement.");
    }
    function editer(x) {
      const erreur = el("p", { class: "erreur", role: "alert" });
      const controles = {};
      const champs = L.champs.map(([cle, nom, type, option, defaut]) => {
        const v = x ? x[cle] : defaut, id = `c-${cle}`;
        const c = type === "long" || type === "lignes" ? el("textarea", { id }, type === "lignes" ? (v || []).join("\n") : v || "")
          : type === "choix" ? el("select", { id }, Object.entries(option).map(([k, t]) => el("option", { value: k, selected: v === k }, t)))
          : type === "image" ? el("input", { id, type: "file", accept: "image/jpeg,image/png,image/webp" })
          : el("input", { id, type: { nombre: "number", url: "url" }[type] || "text", min: type === "nombre" && String(defaut ?? 0), step: type === "nombre" && "1", required: option === true, value: v ?? "", placeholder: type === "url" && "https://" });
        controles[cle] = [c, type];
        return el("div", { class: "champ" }, el("label", { for: id }, nom), type === "image" && v && el("img", { class: "apercu", src: v, alt: "" }), c);
      });
      const enregistrer = el("button", { class: "bouton" }, "Enregistrer");
      const d = fenetre(x ? "Modifier" : L.un, erreur, el("form", { onsubmit: async (ev) => {
        ev.preventDefault();
        enregistrer.disabled = true;
        erreur.textContent = "";
        try {
          const ligne = {};
          let ancien = null;
          for (const [cle, [c, type]] of Object.entries(controles)) {
            if (type === "image") {
              if (!c.files[0]) continue;
              const f = await envoyer(c.files[0], table);
              ligne.image_url = f.url;
              ligne.image_chemin = f.chemin;
              ancien = x?.image_chemin;
            } else if (type === "nombre") ligne[cle] = c.value === "" ? null : Number(c.value);
            else if (type === "lignes") ligne[cle] = c.value.split("\n").map((s) => s.trim()).filter(Boolean);
            else ligne[cle] = c.value.trim() || (type === "url" ? null : "");
          }
          if (x) await ok(sb.from(table).update(ligne).eq("id", x.id));
          else await ok(sb.from(table).insert({ ...ligne, ordre: Math.max(0, ...liste.map((y) => y.ordre)) + 1 }));
          await effacerFichier(ancien);
          d.close();
          await recharger();
          avis("Enregistré. Le site est à jour.");
        } catch (e) { erreur.textContent = e.message; }
        enregistrer.disabled = false;
      } }, champs, el("div", { class: "actions" },
        el("button", { type: "button", class: "bouton second", onclick: () => d.close() }, "Retour"), enregistrer)));
    }
  };

  // ── Galerie ─────────────────────────────────────────────
  async function pageGalerie(page) {
    const zone = el("div", { class: "medias" });
    let liste = [];
    const recharger = async () => {
      liste = await ok(sb.from("galerie").select("*").order("ordre").order("id"));
      zone.replaceChildren(...liste.map((m, i) => {
        const yt = WE.youtube(m.url || "");
        const vue = m.url && (m.type === "photo" || m.original_chemin) ? el("img", { src: m.url, alt: "", loading: "lazy" })
          : yt ? el("img", { src: `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`, alt: "" })
          : m.chemin ? el("video", { src: m.url, preload: "metadata", controls: true }) : el("div", { class: "vignette" }, m.original_chemin ? "Vidéo sans aperçu" : "Lien vidéo");
        return el("div", { class: `media ${m.visible ? "" : "masque"}` }, vue, el("div", {},
          el("p", {}, `${m.type === "photo" ? "Photo" : "Vidéo"}${m.titre ? ` : ${m.titre}` : ""}${m.visible ? "" : " (masquée)"}`),
          el("p", { class: "aide" }, m.original_chemin ? "Téléchargeable avec un code de ticket" : m.type === "photo" ? "Non téléchargeable : ajoutez-la de nouveau pour l'activer" : "Vidéo publique, sans téléchargement"),
          el("div", { class: "actions" }, fleches("galerie", liste, i, recharger), bouton("Légende", () => legende(m), "petit second"), visibilite("galerie", m, recharger),
            bouton("Supprimer", async () => {
              if (!(await confirmer("Supprimer définitivement ?", "Ce média sera retiré du site et effacé.", "Supprimer"))) return;
              await ok(sb.from("galerie").delete().eq("id", m.id));
              await effacerFichier(m.chemin);
              await effacerFichier(m.original_chemin, "originaux");
              await recharger();
              avis("Supprimé.");
            }, "petit danger"))));
      }), liste.length ? "" : el("p", { class: "aide" }, "Aucune photo ni vidéo pour le moment."));
    };
    const suivant = () => Math.max(0, ...liste.map((y) => y.ordre)) + 1;
    const choix = el("input", { type: "file", multiple: true, hidden: true, accept: "image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime", onchange: async () => {
      const fichiers = [...choix.files];
      const erreurs = [];
      choix.value = "";
      for (const [i, f] of fichiers.entries()) {
        avis(`Envoi ${i + 1} sur ${fichiers.length}…`);
        try {
          await ok(sb.from("galerie").insert({ ...(await envoyerMedia(f)), ordre: suivant() }));
          await recharger();
        } catch (e) { erreurs.push(e.message); }
      }
      avis(erreurs.length ? erreurs.join(" ") : "Envoi terminé. La galerie du site est à jour.");
    } });
    function legende(m) {
      const c = el("input", { id: "legende", maxlength: "200", value: m.titre });
      const d = fenetre("Légende", el("form", { onsubmit: async (ev) => {
        ev.preventDefault();
        try { await ok(sb.from("galerie").update({ titre: c.value.trim() }).eq("id", m.id)); d.close(); await recharger(); } catch (e) { avis(e.message); }
      } }, el("div", { class: "champ" }, el("label", { for: "legende" }, "Texte affiché sous le média"), c), el("div", { class: "actions" }, el("button", { class: "bouton" }, "Enregistrer"))));
    }
    function lienVideo() {
      const url = el("input", { id: "url", type: "url", required: true, placeholder: "https://www.youtube.com/watch?v=…" });
      const titre = el("input", { id: "t", maxlength: "200" });
      const d = fenetre("Ajouter une vidéo par lien", el("form", { onsubmit: async (ev) => {
        ev.preventDefault();
        try { await ok(sb.from("galerie").insert({ type: "video", url: url.value.trim(), titre: titre.value.trim(), ordre: suivant() })); d.close(); await recharger(); avis("Vidéo ajoutée."); } catch (e) { avis(e.message); }
      } }, el("div", { class: "champ" }, el("label", { for: "url" }, "Lien de la vidéo"), url, el("p", { class: "aide" }, "Une vidéo YouTube se lit sur le site. Les autres liens (Facebook, TikTok) s'ouvrent dans un nouvel onglet.")),
        el("div", { class: "champ" }, el("label", { for: "t" }, "Légende"), titre), el("div", { class: "actions" }, el("button", { class: "bouton" }, "Ajouter"))));
    }
    page.append(el("div", { class: "tete" }, el("h1", {}, "Galerie"), el("div", { class: "actions" }, bouton("Ajouter une vidéo par lien", lienVideo, "second"), bouton("Ajouter des photos ou vidéos", () => choix.click()), choix)),
      el("p", { class: "aide", style: "margin-bottom:16px" }, "Tout le monde voit un aperçu réduit. Les participants entrent le code de leur ticket pour télécharger les photos et pour voir et télécharger les vidéos. Une vidéo ne doit pas dépasser 50 Mo. Une vidéo ajoutée par lien reste publique et ne se télécharge pas."), zone);
    await recharger();
  }

  // ── Textes, images et informations ──────────────────────
  const lireReglage = async (cle) => (await ok(sb.from("reglages").select("valeur").eq("cle", cle).maybeSingle()))?.valeur || {};
  const ecrireReglage = (cle, valeur) => ok(sb.from("reglages").upsert({ cle, valeur }));

  // Fond de l'accueil : les photos ou une vidéo. Lu par js/fond.js sur le site
  async function blocFond() {
    let r = await lireReglage("accueil");
    const sauver = async (change) => {
      r = { ...(await lireReglage("accueil")), ...change }; // relu pour ne rien écraser
      await ecrireReglage("accueil", r);
      avis("Enregistré. Le site est à jour.");
    };
    const mode = () => (r.mode === "images" ? "images" : "video");
    const reglagesVideo = el("div");
    const choix = [["video", "Vidéo"], ["images", "Photos"]].map(([cle, nom]) => {
      const b = el("button", { type: "button", class: "bouton second", onclick: agir(async () => { await sauver({ mode: cle }); marquer(); }) }, nom);
      b.dataset.mode = cle;
      return b;
    });
    const marquer = () => {
      choix.forEach((b) => {
        const actif = b.dataset.mode === mode();
        b.classList.toggle("second", !actif);
        b.setAttribute("aria-pressed", String(actif));
      });
      reglagesVideo.hidden = mode() !== "video";
    };

    const apercu = el("video", { controls: true, playsinline: true, preload: "metadata", class: "apercu-video" });
    const origine = bouton("Remettre la vidéo d'origine", async () => {
      const ancien = [r.video_chemin, r.affiche_chemin];
      await sauver({ video_url: null, video_chemin: null, affiche_url: null, affiche_chemin: null });
      montrer();
      for (const c of ancien) await effacerFichier(c);
    }, "petit second");
    const montrer = () => {
      apercu.src = r.video_url || "/video/accueil-telephone.mp4";
      apercu.poster = r.video_url ? r.affiche_url || "" : "/video/accueil-telephone.jpg";
      origine.hidden = !r.video_url;
    };
    const fichier = el("input", { type: "file", id: "f-video", accept: "video/mp4,video/webm,video/quicktime", onchange: agir(async () => {
      const f = fichier.files[0];
      if (!f) return;
      fichier.value = "";
      if (f.size > 20 * 1024 * 1024) throw new Error("Cette vidéo dépasse 20 Mo : elle serait trop lente sur téléphone. Raccourcissez-la à 30 secondes environ.");
      avis("Envoi de la vidéo…");
      const image = await affiche(f);
      const ancien = [r.video_chemin, r.affiche_chemin];
      const video = await deposer("medias", f, "site", f.name);
      let vignette = null;
      try {
        if (image) vignette = await deposer("medias", image, "site", f.name);
        await sauver({ video_url: adresse(video), video_chemin: video, affiche_url: vignette && adresse(vignette), affiche_chemin: vignette });
      } catch (e) { await effacerFichier(video); await effacerFichier(vignette); throw e; }
      montrer();
      for (const c of ancien) await effacerFichier(c);
    }) });
    const flou = el("select", { id: "f-flou", onchange: agir(() => sauver({ flou: flou.value })) },
      [["aucun", "Aucun"], ["leger", "Léger"], ["fort", "Fort"]].map(([v, t]) => el("option", { value: v, selected: (r.flou || "leger") === v }, t)));
    const son = el("input", { type: "checkbox", id: "f-son", checked: r.son !== false, onchange: agir(() => sauver({ son: son.checked })) });
    // Une phrase par bloc, séparée par une ligne vide ; une phrase peut tenir sur plusieurs lignes
    const PHRASES = "La danse, la musique\net une *ambiance*\nqui ne retombe pas\n\nUn grand pique-nique,\ndes *amis*,\ndes saveurs\n\nViens en *blanc*,\nrepars avec\ndes souvenirs";
    const phrases = el("textarea", { id: "f-phrases", rows: "9" }, r.phrases ? r.phrases.join("\n\n") : PHRASES);
    reglagesVideo.append(
      el("div", { class: "champ" }, el("label", { for: "f-video" }, "Vidéo affichée en arrière-plan"), apercu, fichier,
        el("p", { class: "aide" }, "MP4, 20 Mo au plus, 30 secondes environ. Elle démarre sans le son : les navigateurs l'imposent."), origine),
      el("div", { class: "champ" }, el("label", { for: "f-flou" }, "Flou de la vidéo"), flou),
      el("div", { class: "champ" }, el("label", { class: "coche", for: "f-son" }, son, "Montrer le bouton « Activer le son »")),
      el("div", { class: "champ" }, el("label", { for: "f-phrases" }, "Phrases qui défilent après le grand titre"), phrases,
        el("p", { class: "aide" }, "Laissez une ligne vide entre deux phrases. Videz tout pour garder seulement le grand titre."),
        el("div", { class: "ligne", style: "margin-top:10px" }, bouton("Enregistrer les phrases", () =>
          sauver({ phrases: phrases.value.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean) }), "petit"),
          bouton("Remettre les phrases d'origine", async () => { await sauver({ phrases: null }); phrases.value = PHRASES; }, "petit second"))));
    marquer();
    montrer();
    return el("div", { class: "bloc" }, el("h2", {}, "Accueil : photos ou vidéo"),
      el("p", { class: "aide", style: "margin-bottom:12px" }, "Les photos restent enregistrées quand la vidéo est affichée, et inversement."),
      el("div", { class: "ligne", style: "margin-bottom:16px" }, choix), reglagesVideo);
  }

  async function pageTextes(page) {
    const zones = await lireReglage("zones");
    // Le contenu d'origine sert de modèle quand rien n'a été modifié
    const origine = new DOMParser().parseFromString(await (await fetch("/index.html")).text(), "text/html");
    const defaut = (z) => {
      const n = origine.querySelector(z.cible);
      if (!n) return "";
      if (z.type === "image") return `/${n.getAttribute("src").replace(/^\//, "")}`;
      const c = n.cloneNode(true);
      c.querySelectorAll("br").forEach((b) => b.replaceWith("\u0001"));
      c.querySelectorAll("em").forEach((m) => m.replaceWith(`*${m.textContent}*`));
      return c.textContent.replace(/\s+/g, " ").replace(/ ?\u0001 ?/g, "\n").trim();
    };
    page.append(el("div", { class: "tete" }, el("h1", {}, "Textes et images")),
      el("p", { class: "aide", style: "margin-bottom:16px" }, "Dans un texte, entourez un mot d'étoiles pour le mettre en couleur : *blanc*."),
      await blocFond());
    for (const z of window.WE_ZONES) {
      const id = `z-${z.cle}`;
      const sauver = async (v) => {
        const actuel = await lireReglage("zones"); // relu pour ne rien écraser
        if (v) actuel[z.cle] = v; else delete actuel[z.cle];
        await ecrireReglage("zones", actuel);
        Object.assign(zones, { [z.cle]: v });
        avis("Enregistré. Le site est à jour.");
      };
      if (z.type === "image") {
        const img = el("img", { class: "apercu", src: zones[z.cle] || defaut(z), alt: "" });
        const f = el("input", { type: "file", id, accept: "image/jpeg,image/png,image/webp", onchange: agir(async () => {
          if (!f.files[0]) return;
          avis("Envoi de la photo…");
          const r = await envoyer(f.files[0], "site");
          await sauver(r.url);
          img.src = r.url;
          f.value = "";
        }) });
        page.append(el("div", { class: "bloc" }, el("label", { for: id }, z.nom), img, el("div", { class: "ligne" }, f,
          bouton("Remettre l'image d'origine", async () => { await sauver(null); img.src = defaut(z); }, "petit second"))));
      } else {
        const t = el("textarea", { id }, zones[z.cle] || defaut(z));
        page.append(el("div", { class: "bloc" }, el("label", { for: id }, z.nom), t, el("div", { class: "ligne", style: "margin-top:10px" },
          bouton("Enregistrer", () => sauver(t.value.trim()), "petit"),
          bouton("Remettre le texte d'origine", async () => { await sauver(null); t.value = defaut(z); }, "petit second"))));
      }
    }
  }

  async function pageInfos(page) {
    const e = await lireReglage("evenement");
    const defs = [["date", "Date", "date"], ["debut", "Heure de début", "time"], ["fin", "Heure de fin", "time"], ["lieu", "Lieu", "text"], ["email", "E-mail de contact", "email"],
      ["whatsapp", "Numéro WhatsApp, avec l'indicatif du pays", "tel"], ["facebook", "Lien Facebook", "url"], ["tiktok", "Lien TikTok", "url"],
      ["paiement_mtn", "Numéro de paiement MTN", "tel"], ["paiement_moov", "Numéro de paiement Moov (vide : le client envoie vers un autre numéro)", "tel"],
      ["paiement_celtiis", "Numéro de paiement Celtiis (vide : le client envoie vers un autre numéro)", "tel"], ["paiement_nom", "Nom affiché pour les paiements", "text"],
      ["paiement", "Consigne de paiement en plus (facultatif)", "text"]];
    const c = Object.fromEntries(defs.map(([k, , t]) => [k, el("input", { id: `i-${k}`, type: t, value: e[k] || "" })]));
    const envoi = el("button", { class: "bouton" }, "Enregistrer");
    page.append(el("div", { class: "tete" }, el("h1", {}, "Informations pratiques")),
      el("form", { class: "bloc", onsubmit: async (ev) => {
        ev.preventDefault();
        envoi.disabled = true;
        const v = Object.fromEntries(defs.map(([k]) => [k, c[k].value.trim()]));
        v.whatsapp = v.whatsapp.replace(/\D/g, "").replace(/^00/, "");
        try {
          if (v.whatsapp && !/^\d{10,15}$/.test(v.whatsapp)) throw new Error("Le numéro WhatsApp doit commencer par l'indicatif, par exemple 229.");
          await ecrireReglage("evenement", v);
          c.whatsapp.value = v.whatsapp;
          avis("Enregistré. Le site est à jour.");
        } catch (err) { avis(err.message); }
        envoi.disabled = false;
      } }, defs.map(([k, nom]) => el("div", { class: "champ" }, el("label", { for: `i-${k}` }, nom), c[k])), envoi),
      el("div", { class: "bloc" }, el("h2", {}, "Mon compte"), bouton("Changer mon mot de passe", changerMotDePasse, "second")));
  }

  // ── Équipe à l'entrée ───────────────────────────────────
  async function pageEntree(page) {
    const zone = el("div");
    const recharger = async () => {
      const l = await ok(sb.from("acces_scan").select("id,nom,actif,cree_le,dernier_usage").order("cree_le"));
      zone.replaceChildren(...l.map((a) => el("div", { class: `element sans ${a.actif ? "" : "masque"}` },
        el("div", {}, el("p", { class: "titre" }, a.nom), el("p", { class: "aide" }, a.actif ? (a.dernier_usage ? `Dernier scan : ${date(a.dernier_usage)}` : "Pas encore utilisé") : "Accès coupé")),
        el("div", { class: "actions" }, bouton(a.actif ? "Couper l'accès" : "Rétablir", async () => {
          await ok(sb.from("acces_scan").update({ actif: !a.actif }).eq("id", a.id));
          await recharger();
        }, "petit second"), bouton("Supprimer", async () => {
          if (!(await confirmer("Supprimer cet accès ?", `Le lien de ${a.nom} ne marchera plus.`, "Supprimer"))) return;
          await ok(sb.from("acces_scan").delete().eq("id", a.id));
          await recharger();
        }, "petit danger")))), l.length ? "" : el("p", { class: "aide" }, "Aucun accès créé."));
    };
    const nom = el("input", { id: "agent", maxlength: "80", placeholder: "Nom de la personne", required: true });
    page.append(el("div", { class: "tete" }, el("h1", {}, "Équipe"), el("a", { class: "bouton", href: "/we-admin/scan.html" }, "Scanner avec ce téléphone")),
      el("div", { class: "bloc" }, el("h2", {}, "Donner un accès au scan"),
        el("p", { class: "aide", style: "margin-bottom:12px" }, "La personne reçoit un lien qui permet seulement de vérifier les tickets. Elle ne voit ni les ventes ni le reste de l'administration."),
        el("form", { onsubmit: async (ev) => {
          ev.preventDefault();
          try {
            const jeton = await ok(sb.rpc("creer_acces_scan", { p_nom: nom.value }));
            const lien = `${location.origin}/we-admin/scan.html#${jeton}`;
            fenetre(`Lien de ${nom.value}`, el("p", {}, "Envoyez-le maintenant : il ne sera plus affiché ensuite."), el("p", { class: "lien-copie" }, lien),
              el("div", { class: "actions" }, bouton("Copier", () => copier(lien), "second"),
                el("a", { class: "bouton", target: "_blank", rel: "noopener", href: `https://wa.me/?text=${encodeURIComponent(`Lien pour scanner les tickets à l'entrée (à garder pour toi) : ${lien}`)}` }, "Envoyer sur WhatsApp")));
            nom.value = "";
            await recharger();
          } catch (e) { avis(e.message); }
        } }, el("label", { for: "agent" }, "Nom"), el("div", { class: "ligne", style: "flex-wrap:nowrap" }, nom, el("button", { class: "bouton" }, "Créer le lien")))),
      el("div", { class: "bloc" }, el("h2", {}, "Accès au scan"), zone));
    await recharger();
    await blocVendeurs(page);
  }

  // ── Vendeurs partenaires (espèces) ──────────────────────
  async function blocVendeurs(page) {
    const zone = el("div");
    const recharger = async () => {
      const [l, ventes, remises] = await Promise.all([
        ok(sb.from("vendeurs").select("id,nom,actif,cree_le,dernier_usage").order("cree_le")),
        tout("reservations", "id,vendeur_id,quantite,montant,statut", "cree_le"),
        tout("remises", "id,vendeur_id,montant", "cree_le"),
      ]);
      const somme = (t, c) => t.reduce((s, x) => s + x[c], 0);
      zone.replaceChildren(...l.map((v) => {
        const siennes = ventes.filter((r) => r.vendeur_id === v.id && r.statut === "confirmee");
        const remis = somme(remises.filter((x) => x.vendeur_id === v.id), "montant");
        const du = somme(siennes, "montant") - remis;
        return el("div", { class: `element sans ${v.actif ? "" : "masque"}` },
          el("div", {}, el("p", { class: "titre" }, v.nom),
            el("p", {}, `${somme(siennes, "quantite")} billet(s) vendu(s), ${montant(somme(siennes, "montant"))} encaissés, ${montant(remis)} remis`),
            el("p", {}, "À remettre : ", el("strong", {}, montant(du))),
            el("p", { class: "aide" }, v.actif ? (v.dernier_usage ? `Dernier passage : ${date(v.dernier_usage)}` : "Lien pas encore ouvert") : "Accès coupé")),
          el("div", { class: "actions serre" }, du > 0 && bouton("Argent reçu", () => argentRecu(v, du), "petit"),
            bouton(v.actif ? "Couper l'accès" : "Rétablir", async () => {
              await ok(sb.from("vendeurs").update({ actif: !v.actif }).eq("id", v.id));
              await recharger();
            }, "petit second"), bouton("Supprimer", async () => {
              if (!(await confirmer("Supprimer ce vendeur ?", `Le lien de ${v.nom} ne marchera plus. Ses ventes et leurs tickets restent valables, mais le compte de l'argent remis est effacé.${du > 0 ? ` Il reste ${montant(du)} à remettre.` : ""}`, "Supprimer"))) return;
              await ok(sb.from("vendeurs").delete().eq("id", v.id));
              await recharger();
            }, "petit danger")));
      }), l.length ? "" : el("p", { class: "aide" }, "Aucun vendeur pour le moment."));
    };
    function argentRecu(v, du) {
      const m = el("input", { id: "remise", type: "number", min: "1", max: String(du), value: String(du), required: true });
      const erreur = el("p", { class: "erreur", role: "alert" });
      const d = fenetre(`Argent reçu de ${v.nom}`, erreur, el("form", { onsubmit: async (ev) => {
        ev.preventDefault();
        try {
          await ok(sb.from("remises").insert({ vendeur_id: v.id, montant: Number(m.value) }));
          d.close();
          await recharger();
          avis("Somme enregistrée.");
        } catch (e) { erreur.textContent = e.message; }
      } }, el("div", { class: "champ" }, el("label", { for: "remise" }, "Montant reçu en XOF"), m),
        el("div", { class: "actions" }, el("button", { type: "button", class: "bouton second", onclick: () => d.close() }, "Retour"), el("button", { class: "bouton" }, "Enregistrer"))));
    }
    const nom = el("input", { id: "vendeur", maxlength: "80", placeholder: "Nom du vendeur", required: true });
    page.append(
      el("div", { class: "bloc" }, el("h2", {}, "Donner un accès à la vente en espèces"),
        el("p", { class: "aide", style: "margin-bottom:12px" }, "Le vendeur encaisse l'argent et crée un ticket valable aussitôt, sans votre validation. Donnez ce lien seulement à une personne de confiance."),
        el("form", { onsubmit: async (ev) => {
          ev.preventDefault();
          try {
            const jeton = await ok(sb.rpc("creer_vendeur", { p_nom: nom.value }));
            const lien = `${location.origin}/we-admin/vente.html#${jeton}`;
            fenetre(`Lien de vente de ${nom.value}`, el("p", {}, "Envoyez-le maintenant : il ne sera plus affiché ensuite."), el("p", { class: "lien-copie" }, lien),
              el("div", { class: "actions" }, bouton("Copier", () => copier(lien), "second"),
                el("a", { class: "bouton", target: "_blank", rel: "noopener", href: `https://wa.me/?text=${encodeURIComponent(`Votre lien personnel pour vendre les tickets du PicNic Tous en Blanc en espèces (ne le partagez pas) : ${lien}`)}` }, "Envoyer sur WhatsApp")));
            nom.value = "";
            await recharger();
          } catch (e) { avis(e.message); }
        } }, el("label", { for: "vendeur" }, "Nom"), el("div", { class: "ligne", style: "flex-wrap:nowrap" }, nom, el("button", { class: "bouton" }, "Créer le lien")))),
      el("div", { class: "bloc" }, el("h2", {}, "Vendeurs"), zone));
    await recharger();
  }

  // ── Navigation ──────────────────────────────────────────
  // Nom court et dessin : la barre d'icônes en bas de l'écran, sur téléphone
  const ICONES = {
    reservations: ["Résa", "M4 5h16v14H4zM8 9h8M8 13h8M8 17h4"],
    entree: ["Équipe", "M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 12h8"],
    galerie: ["Galerie", "M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15 9h.01"],
    partenaires: ["Parten.", "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M3 20c0-4 2.5-6 6-6s6 2 6 6M16 4.5a3.5 3.5 0 0 1 0 6M18 14.5c2 .8 3 2.7 3 5.5"],
    programme: ["Progr.", "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4"],
    tarifs: ["Billets", "M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4zM14 7v10"],
    faq: ["FAQ", "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7M12 16.5h.01"],
    textes: ["Textes", "M4 20h4L19 9l-4-4L4 16zM13 7l4 4"],
    infos: ["Infos", "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 11v5M12 8h.01"],
  };
  function icone(trace) {
    const ns = "http://www.w3.org/2000/svg";
    const s = document.createElementNS(ns, "svg"), p = document.createElementNS(ns, "path");
    s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("aria-hidden", "true");
    p.setAttribute("d", trace);
    s.append(p);
    return s;
  }
  const PAGES = {
    accueil: ["Tableau de bord", pageAccueil], reservations: ["Réservations", pageReservations], entree: ["Équipe : entrée et vente", pageEntree],
    galerie: ["Galerie", pageGalerie], partenaires: ["Partenaires", pageListe("partenaires")], programme: ["Programme", pageListe("programme")],
    tarifs: ["Billets et prix", pageListe("tarifs")], faq: ["Questions fréquentes", pageListe("faq")],
    textes: ["Textes et images", pageTextes], infos: ["Informations", pageInfos],
  };
  const aller = (cle) => { if (location.hash === `#${cle}`) afficherPage(); else location.hash = cle; };
  let zonePage, menu;
  async function afficherPage() {
    const cle = PAGES[location.hash.slice(1)] ? location.hash.slice(1) : "accueil";
    menu.querySelectorAll("[data-page]").forEach((b) => b.dataset.page === cle ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
    const page = el("div");
    zonePage.replaceChildren(el("p", { class: "aide" }, "Chargement…"));
    try { await PAGES[cle][1](page); } catch (e) { page.replaceChildren(el("p", { class: "erreur" }, e.message), bouton("Réessayer", afficherPage)); }
    if (menu.querySelector("[aria-current]")?.dataset.page === cle) zonePage.replaceChildren(page);
  }
  async function demarrer() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return pageConnexion();
    let moi;
    try { moi = await ok(sb.from("admins").select("user_id").eq("user_id", session.user.id).maybeSingle()); }
    catch (e) { return app.replaceChildren(el("div", { class: "centre" }, el("p", {}, e.message), bouton("Réessayer", demarrer))); }
    const sortir = async () => { await sb.auth.signOut({ scope: "local" }); pageConnexion(); };
    if (!moi) return app.replaceChildren(el("div", { class: "centre" }, el("p", {}, "Ce compte n'est pas administrateur."), bouton("Se déconnecter", sortir)));
    menu = el("nav", { class: "menu", "aria-label": "Administration" }, el("strong", {}, "Winner Event's"),
      el("button", { "data-page": "accueil", onclick: () => aller("accueil") }, PAGES.accueil[0]),
      el("div", { class: "sections" }, Object.entries(ICONES).map(([k, [court, trace]]) =>
        el("button", { "data-page": k, "aria-label": PAGES[k][0], onclick: () => aller(k) }, icone(trace),
          el("span", { class: "long" }, PAGES[k][0]), el("span", { class: "court" }, court)))), el("hr"),
      el("a", { href: "/", target: "_blank" }, "Voir le site"), el("button", { onclick: sortir }, "Se déconnecter"));
    zonePage = el("main", { class: "page" });
    app.replaceChildren(el("div", { class: "cadre-admin" }, menu, zonePage));
    await afficherPage();
  }
  addEventListener("hashchange", () => zonePage?.isConnected && afficherPage());
  sb.auth.onAuthStateChange((ev) => { if (ev === "PASSWORD_RECOVERY") setTimeout(changerMotDePasse, 500); });
  await demarrer();
})();
