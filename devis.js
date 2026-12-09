// Devis automatique — Riviera Électrique (aperçu).
// Les tarifs sont tous ici : un seul endroit à changer.
const TARIFS = {
  priseEnCharge: 5,
  parKm: 1.60,
  parMinute: 0.50,
  minimum: 12,
  majorationNuit: 0.20,      // 22 h – 6 h
  majorationDimanche: 0.20,  // dimanche et jours fériés, non cumulable avec la nuit
  kmMaxEnLigne: 150,         // au-delà : prix sur devis
  forfaitsAeroport: { nice: 30, cannes: 80, monaco: 90 },
};
const NUMERO_WHATSAPP = '33630508314';

const AEROPORT = { lat: 43.6625, lon: 7.2125, rayonKm: 2.5 };
const VILLES = {
  nice:   { nom: 'Nice',   lat: 43.7034, lon: 7.2663, rayonKm: 5 },
  cannes: { nom: 'Cannes', lat: 43.5528, lon: 7.0174, rayonKm: 4 },
  monaco: { nom: 'Monaco', lat: 43.7384, lon: 7.4246, rayonKm: 2 },
};

// Lieux proposés tout de suite, sans attendre la recherche.
const RACCOURCIS = [
  { titre: "Aéroport Nice Côte d'Azur — Terminal 1", sous: '06200 Nice', lat: 43.6648, lon: 7.2181, cles: 'aeroport aéroport nice cote azur terminal 1 t1 aeroport' },
  { titre: "Aéroport Nice Côte d'Azur — Terminal 2", sous: '06200 Nice', lat: 43.6589, lon: 7.2079, cles: 'aeroport aéroport nice cote azur terminal 2 t2' },
  { titre: 'Gare de Nice-Ville', sous: '06000 Nice', lat: 43.7046, lon: 7.2619, cles: 'gare nice ville sncf' },
  { titre: 'Gare de Cannes', sous: '06400 Cannes', lat: 43.5534, lon: 7.0193, cles: 'gare cannes sncf' },
  { titre: 'Gare de Monaco – Monte-Carlo', sous: '98000 Monaco', lat: 43.7389, lon: 7.4196, pays: 'MC', cles: 'gare monaco monte carlo' },
  { titre: "Gare d'Antibes", sous: '06600 Antibes', lat: 43.5859, lon: 7.1197, cles: 'gare antibes sncf' },
];

const $ = (s) => document.querySelector(s);
const euros = (n) => Math.round(n).toLocaleString('fr-FR') + ' €';
const sansAccents = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function distanceKm(a, b) {
  const R = 6371, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// ---------- Jours fériés (France) ----------
function paques(annee) {
  const a = annee % 19, b = Math.floor(annee / 100), c = annee % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mois = Math.floor((h + l - 7 * m + 114) / 31), jour = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(annee, mois - 1, jour);
}
function estFerie(date) {
  const y = date.getFullYear(), cle = (d) => `${d.getMonth() + 1}-${d.getDate()}`;
  const fixes = ['1-1', '5-1', '5-8', '7-14', '8-15', '11-1', '11-11', '12-25'];
  const p = paques(y), plus = (n) => new Date(y, p.getMonth(), p.getDate() + n);
  const mobiles = [plus(1), plus(39), plus(50)].map(cle); // lundi de Pâques, Ascension, lundi de Pentecôte
  return fixes.includes(cle(date)) || mobiles.includes(cle(date));
}

// ---------- Suggestions d'adresses ----------
const lieux = { depart: null, arrivee: null };

function libelle(p) {
  const rue = p.housenumber ? `${p.housenumber} ${p.street || ''}`.trim() : (p.street || '');
  const titre = p.name && p.name !== rue ? p.name : (rue || p.name || p.city || '');
  const lieu = [p.postcode, p.city || p.town || p.village].filter(Boolean).join(' ');
  const sous = [rue && rue !== titre ? rue : '', lieu, p.countrycode && p.countrycode !== 'FR' && p.country !== (p.city || '') ? p.country : ''].filter(Boolean).join(', ');
  return { titre, sous };
}

// Adresses françaises : Géoplateforme (rapide). Hôtels, lieux et Monaco : Photon (plus lent, arrive ensuite).
async function chercherAdresses(q, signal) {
  const url = 'https://data.geopf.fr/geocodage/search?' + new URLSearchParams({ q, index: 'address,poi', limit: '10', lat: '43.70', lon: '7.26' });
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error('recherche');
  const d = await r.json();
  const un = (v) => (Array.isArray(v) ? v[0] : v) || '';
  return d.features.map((f) => {
    const p = f.properties, ville = un(p.city);
    return { titre: un(p.name), sous: [p._type === 'poi' ? '' : un(p.postcode), ville].filter(Boolean).join(' '), lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], ville, pays: 'FR' };
  });
}

// Monaco n'est pas dans la base d'adresses française : rues, quartiers et lieux connus, en local.
const MC = {
  monteCarlo: [43.7396, 7.4270], condamine: [43.7345, 7.4205], rocher: [43.7311, 7.4199], fontvieille: [43.7285, 7.4160],
  larvotto: [43.7445, 7.4330], moneghetti: [43.7362, 7.4140], saintRoman: [43.7480, 7.4385], spelugues: [43.7405, 7.4290],
};
const MONACO = [
  ['Monte-Carlo', 'monteCarlo'], ['La Condamine', 'condamine'], ['Monaco-Ville (le Rocher)', 'rocher'], ['Fontvieille', 'fontvieille'],
  ['Larvotto', 'larvotto'], ['Moneghetti', 'moneghetti'], ['Saint-Roman', 'saintRoman'], ['La Rousse', 'saintRoman'],
  ['Casino de Monte-Carlo', 'monteCarlo'], ['Place du Casino', 'monteCarlo'], ['Hôtel de Paris', 'monteCarlo'], ['Hôtel Hermitage', 'monteCarlo'],
  ['Hôtel Métropole', 'monteCarlo'], ['Fairmont Monte-Carlo', 'spelugues'], ['Monte-Carlo Bay', 'saintRoman'], ['Le Méridien Beach Plaza', 'larvotto'],
  ['Grimaldi Forum', 'larvotto'], ['Port Hercule', 'condamine'], ['Palais princier', 'rocher'], ['Musée océanographique', 'rocher'],
  ['Stade Louis-II', 'fontvieille'], ['Héliport de Monaco', 'fontvieille'], ['Columbus Monaco', 'fontvieille'], ['Novotel Monte-Carlo', 'condamine'],
  ['Boulevard Princesse Charlotte', 'monteCarlo'], ['Avenue Princesse Grace', 'larvotto'], ['Boulevard des Moulins', 'spelugues'],
  ['Avenue de Monte-Carlo', 'monteCarlo'], ['Avenue des Spélugues', 'spelugues'], ['Boulevard Albert Ier', 'condamine'],
  ['Boulevard Rainier III', 'moneghetti'], ['Rue Grimaldi', 'condamine'], ['Rue Caroline', 'condamine'], ['Quai Antoine Ier', 'condamine'],
  ['Avenue de la Costa', 'monteCarlo'], ['Avenue Saint-Michel', 'monteCarlo'], ['Avenue de la Madone', 'monteCarlo'],
  ['Avenue de Grande-Bretagne', 'spelugues'], ['Boulevard Louis II', 'spelugues'], ['Boulevard du Larvotto', 'larvotto'],
  ["Boulevard d'Italie", 'saintRoman'], ['Avenue de Fontvieille', 'fontvieille'], ['Boulevard Charles III', 'fontvieille'],
  ['Avenue Hector Otto', 'moneghetti'], ['Avenue Prince Pierre', 'condamine'], ["Avenue d'Ostende", 'condamine'], ['Boulevard de Suisse', 'monteCarlo'],
  ['Place du Palais', 'rocher'], ['Rue du Gabian', 'fontvieille'], ['Avenue de la Porte Neuve', 'rocher'], ['Boulevard de Belgique', 'moneghetti'],
].map(([titre, q]) => ({ titre, sous: '98000 Monaco', lat: MC[q][0], lon: MC[q][1], ville: 'Monaco', pays: 'MC', cles: sansAccents(titre + ' monaco monte carlo 98000') }));

function chercherMonaco(q) {
  const num = (q.match(/^\s*(\d+[a-z]?)\b/i) || [])[1];
  const mots = sansAccents(q.replace(/^\s*\d+[a-z]?\b/i, '')).replace(/[',.-]/g, ' ').split(/\s+/).filter((m) => m.length > 1 && !['de', 'du', 'des', 'la', 'le', 'bd', 'av'].includes(m));
  if (!mots.length) return [];
  const res = MONACO.filter((l) => mots.every((m) => l.cles.includes(m))).slice(0, 4)
    .map((l) => (num && !/^(Monte|La |Monaco|Larvotto|Fontvieille|Moneghetti|Saint)/.test(l.titre) ? { ...l, titre: `${num} ${l.titre}` } : l));
  // Rien trouvé mais l'adresse est clairement à Monaco : on la prend telle quelle.
  if (!res.length && /monaco|monte.?carlo|98000/i.test(q)) {
    res.push({ titre: q.replace(/[,\s]*(98000|monaco|monte.?carlo)\s*$/i, '').trim() || 'Monaco', sous: '98000 Monaco', lat: MC.monteCarlo[0], lon: MC.monteCarlo[1], ville: 'Monaco', pays: 'MC' });
  }
  return res;
}

async function chercherLieux(q, signal) {
  const url = 'https://photon.komoot.io/api/?' + new URLSearchParams({ q, lang: 'fr', limit: '6', lat: '43.70', lon: '7.26', bbox: '4.5,42.8,8.0,44.6' });
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error('recherche');
  const d = await r.json();
  return d.features.map((f) => {
    const p = f.properties, l = libelle(p);
    return { ...l, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], ville: p.city || p.town || p.village || '', pays: p.countrycode || '' };
  });
}
function fusionner(listes) {
  const vus = new Set(), sortie = [];
  listes.flat().forEach((x) => {
    const k = sansAccents(x.titre + '|' + x.sous);
    // on écarte les homonymes loin de la Côte d'Azur (Marseille reste proposé)
    if (x.titre && !vus.has(k) && distanceKm(x, VILLES.nice) < 180) { vus.add(k); sortie.push(x); }
  });
  return sortie.slice(0, 7);
}

function brancher(nom) {
  const input = $('#' + nom), liste = $('#sugg-' + nom);
  let choix = [], actif = -1, minuteur, ctrl;

  const fermer = () => { liste.hidden = true; input.setAttribute('aria-expanded', 'false'); actif = -1; };
  const afficher = () => {
    liste.innerHTML = '';
    choix.forEach((c, i) => {
      const li = document.createElement('li');
      li.id = `${nom}-opt-${i}`; li.setAttribute('role', 'option');
      if (i === actif) li.setAttribute('aria-selected', 'true');
      li.innerHTML = '<b></b><span></span>';
      li.firstChild.textContent = c.titre; li.lastChild.textContent = c.sous;
      li.addEventListener('mousedown', (e) => { e.preventDefault(); prendre(i); });
      liste.appendChild(li);
    });
    liste.hidden = !choix.length; input.setAttribute('aria-expanded', String(!!choix.length));
    input.setAttribute('aria-activedescendant', actif >= 0 ? `${nom}-opt-${actif}` : '');
  };
  const prendre = (i) => {
    const c = choix[i]; if (!c) return;
    clearTimeout(minuteur); if (ctrl) ctrl.abort();
    lieux[nom] = c; input.value = c.sous ? `${c.titre}, ${c.sous}` : c.titre;
    fermer(); calculer();
  };

  input.addEventListener('input', () => {
    lieux[nom] = null; calculer();
    const q = input.value.trim(), qn = sansAccents(q);
    const rapides = q.length >= 2 ? RACCOURCIS.filter((r) => qn.split(/\s+/).every((m) => sansAccents(r.cles + ' ' + r.titre).includes(m))) : [];
    choix = rapides.slice(0, 3); actif = -1; afficher();
    clearTimeout(minuteur); if (ctrl) ctrl.abort();
    if (q.length < 3) return;
    minuteur = setTimeout(() => {
      ctrl = new AbortController();
      let adresses = [], autres = [];
      const monaco = chercherMonaco(q);
      const maj = () => { if (lieux[nom]) return; choix = fusionner([rapides.slice(0, 3), monaco, adresses, autres]); afficher(); };
      if (monaco.length) maj();
      chercherAdresses(q, ctrl.signal).then((r) => { adresses = r; maj(); }).catch(() => {});
      const ctrlLent = new AbortController(), arret = setTimeout(() => ctrlLent.abort(), 6000);
      ctrl.signal.addEventListener('abort', () => ctrlLent.abort());
      chercherLieux(q, ctrlLent.signal).then((r) => { autres = r; maj(); }).catch(() => {}).finally(() => clearTimeout(arret));
    }, 250);
  });
  input.addEventListener('keydown', (e) => {
    if (liste.hidden) return;
    if (e.key === 'ArrowDown') { actif = (actif + 1) % choix.length; afficher(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { actif = (actif - 1 + choix.length) % choix.length; afficher(); e.preventDefault(); }
    else if (e.key === 'Enter') { prendre(actif >= 0 ? actif : 0); e.preventDefault(); }
    else if (e.key === 'Escape') fermer();
  });
  input.addEventListener('blur', () => setTimeout(fermer, 120));
}

// ---------- Calcul du prix ----------
const prochesDe = (lieu, z) => distanceKm(lieu, z) <= z.rayonKm;
const estAeroport = (l) => prochesDe(l, AEROPORT);
function villeForfait(l) {
  if (l.pays === 'MC' || prochesDe(l, VILLES.monaco)) return 'monaco';
  if (l.ville === 'Cannes' || prochesDe(l, VILLES.cannes)) return 'cannes';
  if (l.ville === 'Nice' || prochesDe(l, VILLES.nice)) return 'nice';
  return null;
}

let dernierDevis = null, ctrlRoute, numeroCalcul = 0;

async function calculer() {
  const boite = $('#devis'), a = lieux.depart, b = lieux.arrivee;
  dernierDevis = null;
  if (!a || !b) { boite.innerHTML = '<p class="devis-vide">Indiquez le départ et l\'arrivée pour voir le prix.</p>'; return; }

  // Forfaits aéroport : prix fixe, sans majoration.
  const autre = estAeroport(a) && !estAeroport(b) ? b : (estAeroport(b) && !estAeroport(a) ? a : null);
  const zone = autre && villeForfait(autre);
  if (zone) {
    const prix = TARIFS.forfaitsAeroport[zone];
    dernierDevis = { prix, texte: `Forfait aéroport ↔ ${VILLES[zone].nom}` };
    boite.innerHTML = `<p class="devis-prix">${euros(prix)}</p><p class="devis-ligne">Forfait aéroport ↔ ${VILLES[zone].nom} · prix fixe, de jour comme de nuit</p>`;
    return;
  }

  const n = ++numeroCalcul;
  boite.innerHTML = '<p class="devis-vide">Calcul du trajet…</p>';
  if (ctrlRoute) ctrlRoute.abort();
  ctrlRoute = new AbortController();
  let route;
  try {
    const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${a.lon},${a.lat};${b.lon},${b.lat}?overview=false&steps=true`, { signal: ctrlRoute.signal });
    const d = await r.json();
    route = d.routes && d.routes[0];
    if (!route) throw new Error('itinéraire');
  } catch (e) {
    if (e.name === 'AbortError') return;
    boite.innerHTML = '<p class="devis-vide">Le calcul est indisponible pour le moment. Envoyez votre trajet sur WhatsApp ou appelez : réponse rapide.</p>';
    return;
  }
  if (n !== numeroCalcul) return;

  const km = route.distance / 1000, min = route.duration / 60;
  const kmTxt = km.toLocaleString('fr-FR', { maximumFractionDigits: 1 }), minTxt = Math.round(min);
  if (km > TARIFS.kmMaxEnLigne) {
    dernierDevis = { prix: null, texte: `Trajet de ${kmTxt} km, prix sur devis` };
    boite.innerHTML = `<p class="devis-prix devis-prix-petit">Prix sur devis</p><p class="devis-ligne">${kmTxt} km · plus de ${TARIFS.kmMaxEnLigne} km : envoyez votre trajet, je vous réponds avec un prix fixe.</p>`;
    return;
  }

  const base = TARIFS.priseEnCharge + km * TARIFS.parKm + min * TARIFS.parMinute;
  const date = $('#date').value, heure = $('#heure').value;
  let maj = 0, majTxt = '';
  if (heure) {
    const h = +heure.split(':')[0];
    if (h >= 22 || h < 6) { maj = TARIFS.majorationNuit; majTxt = `Majoration de nuit (22 h – 6 h) +${maj * 100} %`; }
  }
  if (!maj && date) {
    const j = new Date(date + 'T12:00');
    if (j.getDay() === 0 || estFerie(j)) { maj = TARIFS.majorationDimanche; majTxt = `Majoration dimanche / jour férié +${maj * 100} %`; }
  }
  const prix = Math.max(TARIFS.minimum, base * (1 + maj));
  const autoroute = route.legs.some((l) => l.steps.some((s) => /^A\s?\d/.test(s.ref || '')));

  dernierDevis = { prix, texte: `${kmTxt} km · ${minTxt} min`, peages: autoroute };
  boite.innerHTML = `
    <p class="devis-prix">${euros(prix)}</p>
    <p class="devis-ligne">${kmTxt} km · environ ${minTxt} min de trajet</p>
    <p class="devis-detail">Prise en charge ${euros(TARIFS.priseEnCharge)} + ${kmTxt} km × ${TARIFS.parKm.toLocaleString('fr-FR', { minimumFractionDigits: 2 })} € + ${minTxt} min × ${TARIFS.parMinute.toLocaleString('fr-FR', { minimumFractionDigits: 2 })} €</p>
    ${majTxt ? `<p class="devis-detail">${majTxt}</p>` : ''}
    ${prix === TARIFS.minimum ? `<p class="devis-detail">Prix minimum d'une course : ${euros(TARIFS.minimum)}</p>` : ''}
    ${autoroute ? '<p class="devis-detail devis-peage">Péages éventuels en plus (trajet par autoroute)</p>' : ''}
    <p class="devis-note">Prix indicatif, confirmé par le chauffeur à la réservation.</p>`;
}

// ---------- Mise en route ----------
brancher('depart');
brancher('arrivee');
(() => {
  const d = new Date(Date.now() + 60 * 60 * 1000), z = (n) => String(n).padStart(2, '0');
  $('#date').value = `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
  $('#date').min = new Date().toISOString().slice(0, 10);
  $('#heure').value = `${z(d.getHours())}:00`;
})();
['#date', '#heure'].forEach((s) => $(s).addEventListener('change', calculer));

// Aperçu : la demande n'est pas envoyée. Sur le vrai site, WhatsApp s'ouvre avec ce message.
$('#formulaire').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target, note = $('#note');
  if (!lieux.depart || !lieux.arrivee) { note.hidden = false; note.textContent = 'Choisissez le départ et l\'arrivée dans la liste des suggestions.'; return; }
  const jour = new Date(f.date.value + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const prix = dernierDevis && dernierDevis.prix ? `${euros(dernierDevis.prix)}${dernierDevis.peages ? ' + péages' : ''}` : 'sur devis';
  const message = `Bonjour, je souhaite réserver un trajet :\n• Départ : ${f.depart.value}\n• Arrivée : ${f.arrivee.value}\n• Le ${jour} à ${f.heure.value.replace(':', ' h ')}\n• ${f.passagers.value} passager(s), ${f.valises.value} valise(s)\n• Prix affiché : ${prix}\n• Mon numéro : ${f.tel.value}`;
  note.hidden = false;
  note.innerHTML = '<b>Aperçu :</b> sur le vrai site, ce bouton ouvre WhatsApp avec ce message prêt à envoyer :<pre></pre>';
  note.querySelector('pre').textContent = message;
  void `https://wa.me/${NUMERO_WHATSAPP}?text=${encodeURIComponent(message)}`;
});
