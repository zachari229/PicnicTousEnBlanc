// ─── Image du ticket : page du client, administration et vendeurs ───
window.WE_TICKET = (() => {
  const { el } = WE;

  // Sans ces polices chargées, le navigateur dessinerait le ticket avec une autre
  const polices = () => Promise.all(['800 48px "Bricolage Grotesque"', '600 28px "Outfit"', '400 24px "Outfit"']
    .map((p) => document.fonts?.load(p))).catch(() => {});

  function dessiner(r, t, e = {}) {
    const jour = e.date ? new Date(`${e.date}T12:00:00Z`).toLocaleDateString("fr-FR",
      { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" }) : "";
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
    return c;
  }

  // Aperçu et boutons d'envoi. Les photos sont prêtes avant le clic : le partage du téléphone l'exige.
  function envoi({ jeton, prenom, telephone, texte, texteLien }) {
    const alerte = el("p", { class: "erreur", role: "alert" });
    const zone = el("div", { class: "envoi" }, el("p", { class: "aide" }, "Préparation de la photo du ticket…"));
    const lienSeul = (nom, classe = "") => telephone && el("a", { class: `bouton ${classe}`, target: "_blank", rel: "noopener",
      href: `https://wa.me/${telephone}?text=${encodeURIComponent(texteLien)}` }, nom);

    async function preparer() {
      const [r, reglages] = await Promise.all([WE.rpc("mon_ticket", { p_jeton: jeton }), WE.lire("reglages"), polices()]);
      const e = reglages.find((l) => l.cle === "evenement")?.valeur || {};
      const tickets = (r?.tickets || []).filter((t) => t.statut !== "annule");
      if (!tickets.length) throw new Error("Aucun ticket valable pour cette réservation.");
      const fichiers = await Promise.all(tickets.map(async (t) => {
        const b = await new Promise((fin) => dessiner(r, t, e).toBlob(fin, "image/png"));
        return new File([b], `ticket-${r.reference}-${t.numero}.png`, { type: "image/png" });
      }));
      const adresses = fichiers.map((f) => URL.createObjectURL(f));
      const pluriel = fichiers.length > 1;
      const apercu = el("div", { class: "envoi-photos" }, adresses.slice(0, 3).map((src, i) => el("img", { src, alt: `Ticket ${i + 1} sur ${fichiers.length}` })));

      if (!navigator.canShare?.({ files: [fichiers[0]], text: texte })) {
        zone.replaceChildren(...[apercu,
          el("p", { class: "aide" }, `Cet appareil ne peut pas joindre ${pluriel ? "les photos" : "la photo"} au message. Enregistrez-${pluriel ? "les" : "la"}, puis ajoutez-${pluriel ? "les" : "la"} dans la conversation WhatsApp.`),
          ...fichiers.map((f, i) => el("a", { class: "bouton", href: adresses[i], download: f.name }, pluriel ? `Enregistrer la photo ${i + 1}` : "Enregistrer la photo")),
          lienSeul("Écrire sur WhatsApp, avec le lien", "second")].filter(Boolean));
        return;
      }
      // Le téléphone accepte 10 photos au plus par envoi
      const lots = [];
      for (let i = 0; i < fichiers.length; i += 10) lots.push([i, fichiers.slice(i, i + 10)]);
      const boutons = lots.map(([i, lot]) => el("button", { type: "button", class: "bouton", onclick: async () => {
        alerte.textContent = "";
        navigator.clipboard?.writeText(texte).catch(() => {});
        try { await navigator.share({ files: lot, text: texte }); }
        catch (err) { if (err.name !== "AbortError") alerte.textContent = "L'envoi de la photo n'a pas marché. Réessayez ou envoyez le lien seul."; }
      } }, lots.length > 1 ? (lot.length > 1 ? `Envoyer les photos ${i + 1} à ${i + lot.length}` : `Envoyer la photo ${i + 1}`) : `Envoyer ${pluriel ? "les photos" : "la photo"} et le lien`));
      zone.replaceChildren(...[apercu, alerte, ...boutons,
        el("p", { class: "aide" }, `Touchez WhatsApp, puis la conversation de ${prenom}${telephone ? ` (+${telephone})` : ""}. Si le texte n'apparaît pas sous la photo, collez-le : il est déjà copié.`),
        lienSeul("Envoyer seulement le lien", "second")].filter(Boolean));
    }
    const lancer = () => preparer().catch((err) => {
      alerte.textContent = err.message;
      zone.replaceChildren(...[alerte, el("button", { type: "button", class: "bouton", onclick: () => { alerte.textContent = ""; lancer(); } }, "Réessayer"),
        lienSeul("Envoyer seulement le lien", "second")].filter(Boolean));
    });
    lancer();
    return zone;
  }

  return { polices, dessiner, envoi };
})();
