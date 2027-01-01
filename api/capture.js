// Capture du paiement ouverte depuis le message WhatsApp du client.
// /api/capture?c=CLE : page avec aperçu (WhatsApp y lit l'image) ; &image=1 : l'image seule.
const URL_BASE = "https://cqgyefxceqffxpllqbwz.supabase.co";
const CLE = "sb_publishable_8oVPn5qwTKQHpSRyjx51Cg_jLfFtZeV"; // clé publique, la même que dans js/config.js

const page = (tete, corps) => `<!doctype html>
<html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">${tete}
<style>body{margin:0;padding:20px;font:17px/1.5 system-ui,sans-serif;text-align:center;color:#0c2318;background:#f4f8f5}h1{font-size:22px;margin:0 0 4px;color:#145a34}p{margin:0 0 16px}img{max-width:min(100%,640px);border-radius:12px;border:1px solid #cfe0d6}</style>
</head><body>${corps}</body></html>`;

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  res.setHeader("Referrer-Policy", "no-referrer");
  const html = (etat, texte) => {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.status(etat).send(texte);
  };
  const cle = String(req.query.c || "");
  let p = null;
  if (/^[0-9a-f]{64}$/.test(cle)) {
    try {
      const r = await fetch(`${URL_BASE}/rest/v1/rpc/capture_paiement`, {
        method: "POST",
        headers: { apikey: CLE, "Content-Type": "application/json" },
        body: JSON.stringify({ p_cle: cle }),
      });
      if (!r.ok) throw new Error(`base : ${r.status}`);
      p = await r.json();
    } catch (e) {
      console.error(e);
      return html(502, page("<title>Capture indisponible</title>", "<h1>Capture indisponible</h1><p>Réessayez dans un instant.</p>"));
    }
  }
  if (!p) return html(404, page("<title>Capture introuvable</title>", "<h1>Capture introuvable</h1><p>Le lien est incomplet ou la capture a été effacée.</p>"));

  if (req.query.image) {
    res.setHeader("Content-Type", "image/jpeg");
    return res.status(200).send(Buffer.from(p.image, "base64"));
  }
  const hote = /^[\w.:-]+$/.test(req.headers.host || "") ? req.headers.host : "picnic-tous-en-blanc.vercel.app";
  const image = `https://${hote}/api/capture?c=${cle}&amp;image=1`;
  const reference = String(p.reference).replace(/[^\w-]/g, "");
  const montant = `${Number(p.montant).toLocaleString("fr-FR")} XOF`;
  html(200, page(`<title>Paiement ${reference}</title>
<meta property="og:type" content="website">
<meta property="og:title" content="Capture du paiement ${reference}">
<meta property="og:description" content="Montant attendu : ${montant}">
<meta property="og:image" content="${image}">
<meta property="og:image:type" content="image/jpeg">`,
  `<h1>Réservation ${reference}</h1><p>Montant attendu : ${montant}</p><img src="/api/capture?c=${cle}&amp;image=1" alt="Capture d'écran du paiement">`));
};
