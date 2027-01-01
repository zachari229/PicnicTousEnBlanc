// ─── Accès à la base depuis les pages publiques ───────────
const WE = (() => {
  const { url, cle } = window.WE_CONFIG || {};
  const pret = Boolean(url && cle);

  async function appel(chemin, options = {}) {
    let res;
    try {
      res = await fetch(`${url}/rest/v1/${chemin}`, {
        ...options,
        headers: { apikey: cle, "Content-Type": "application/json" },
      });
    } catch {
      throw new Error("Connexion impossible. Vérifiez votre réseau et réessayez.");
    }
    const corps = await res.json().catch(() => null);
    if (!res.ok) {
      // P0001 : message écrit pour les visiteurs dans schema.sql
      const lisible = corps && corps.code === "P0001";
      throw new Error(lisible ? corps.message : "Une erreur est survenue. Réessayez dans un instant.");
    }
    return corps;
  }

  // Création d'un élément ; le texte n'est jamais interprété comme du HTML
  function el(tag, attributs = {}, ...enfants) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attributs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (k === "class") e.className = v;
      else if (k === "value") e.value = v;
      else e.setAttribute(k, v === true ? "" : v);
    }
    e.append(...enfants.flat().filter((x) => x !== null && x !== undefined && x !== false));
    return e;
  }

  // *mot* devient coloré, un retour à la ligne est conservé
  window.WE_TEXTE = (cible, texte) => cible.replaceChildren(
    ...texte.split("\n").flatMap((ligne, i) => [
      ...(i ? [el("br")] : []),
      ...ligne.split(/(\*[^*]+\*)/).filter(Boolean).map((p) =>
        /^\*[^*]+\*$/.test(p) ? el("em", {}, p.slice(1, -1)) : p),
    ]),
  );

  return {
    pret,
    el,
    lire: (table) => appel(`${table}?select=*${table === "reglages" ? "" : "&visible=is.true&order=ordre,id"}`),
    rpc: (nom, args) => appel(`rpc/${nom}`, { method: "POST", body: JSON.stringify(args) }),
    montant: (n) => `${Number(n).toLocaleString("fr-FR")} XOF`,
    codeLisible: (c) => c.replace(/(.{4})(?=.)/g, "$1-"),
    // Lien privé vers la capture du paiement : l'empreinte du jeton n'ouvre pas le ticket
    async lienCapture(jeton, verifier) {
      try {
        const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(jeton.toLowerCase()));
        const lien = `${location.origin}/api/capture?c=${[...new Uint8Array(h)].map((o) => o.toString(16).padStart(2, "0")).join("")}`;
        return !verifier || (await fetch(lien, { method: "HEAD" })).ok ? lien : "";
      } catch { return ""; }
    },
    // Lien intégrable d'une vidéo YouTube, sinon null
    youtube(lien) {
      const m = /^https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/.exec(lien);
      return m ? m[1] : null;
    },
  };
})();
