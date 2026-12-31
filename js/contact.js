// ─── Formulaire de contact ────────────────────────────────
function setSubj(btn) {
  document
    .querySelectorAll(".subj-btn")
    .forEach((b) => b.classList.toggle("active", b === btn));
}

function sendForm() {
  const val = (id) => document.getElementById(id).value.trim();
  const erreur = document.getElementById("formErreur");

  if (!val("nom") || !val("message")) {
    erreur.textContent = "Merci d'indiquer au moins votre nom et votre message.";
    return;
  }
  erreur.textContent = "";

  const texte = [
    `Sujet : ${document.querySelector(".subj-btn.active").textContent.trim()}`,
    `Nom : ${`${val("prenom")} ${val("nom")}`.trim()}`,
    val("tel") ? `Téléphone : ${val("tel")}` : null,
    "",
    val("message"),
  ]
    .filter((ligne) => ligne !== null)
    .join("\n");

  const lien = lienMessage(texte);
  if (lien.startsWith("mailto:")) window.location.href = lien;
  else window.open(lien, "_blank", "noopener");

  document.getElementById("contactForm").style.display = "none";
  document.getElementById("contactSuccess").style.display = "block";
}
