// Appelé chaque jour par Vercel (voir « crons » dans vercel.json).
// Quelques vraies lectures empêchent Supabase de mettre la base gratuite en veille.
const URL_BASE = "https://cqgyefxceqffxpllqbwz.supabase.co";
const CLE = "sb_publishable_8oVPn5qwTKQHpSRyjx51Cg_jLfFtZeV"; // clé publique, la même que dans js/config.js

module.exports = async (req, res) => {
  const etats = [];
  for (const table of ["reglages", "tarifs", "partenaires", "programme", "faq", "galerie"]) {
    try {
      const r = await fetch(`${URL_BASE}/rest/v1/${table}?select=*&limit=1`, { headers: { apikey: CLE } });
      etats.push(r.status);
    } catch {
      etats.push(0);
    }
  }
  const ok = etats.every((e) => e === 200);
  res.setHeader("Cache-Control", "no-store");
  // Un échec apparaît en rouge dans les journaux de Vercel
  res.status(ok ? 200 : 502).json({ base: ok ? "active" : "injoignable", etats });
};
