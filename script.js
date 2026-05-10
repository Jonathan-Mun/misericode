// =========== CONFIGURATION API ===========
const API_URL = 'api.php'; // Chemin vers votre fichier api.php

async function api(action, method = 'GET', body = null, extraParams = '') {
    try {
        const options = {
            method,
            headers: { 'Content-Type': 'application/json' }
        };
        if (body) options.body = JSON.stringify(body);
        const url = `${API_URL}?action=${action}${extraParams}`;
        const res = await fetch(url, options);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return await res.json();
    } catch (e) {
        console.error(`Erreur API [${action}]:`, e);
        return null;
    }
}

// =========== VARIABLES GLOBALES ===========
let etudiants            = [];
let sessions             = [];
let historique           = {};
let sessionsCotes        = [];
let cotesData            = {};
let promosAffermissement = [];
let accuseTPData         = {};
let encadrantsInscrits   = [];
let motDePasse           = '1234';
let codeAccesBapteme     = 'bap123';
let codeAccesAff         = 'aff123';
let promoActive          = '';

let currentMode          = '';
let html5QrCode          = null;
let photoBase64          = '';
let encadrantActuel      = '';
let encadrantAuthentifie = false;
let filtreAdminPromo     = 'ALL';

const dateDuJour = new Date().toLocaleDateString('fr-FR');
const joursNoms  = ['Dimanche','Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi'];

// =========== INIT & NAVIGATION ===========
function initAccueil() {
    const h = new Date().getHours();
    document.getElementById('salutation').innerText = h < 12 ? ' Bonjour !' : (h < 18 ? ' Bonne après-midi !' : ' Bonsoir !');
}
initAccueil();

function fermerModal(id) { document.getElementById(id).style.display = 'none'; }

function changerVue(vue, push = true) {
    if (html5QrCode) {
        try { html5QrCode.stop(); document.getElementById('btn-start').style.display='block'; document.getElementById('btn-stop').style.display='none'; } catch(e){}
    }
    document.getElementById('page-accueil').style.display = 'none';
    document.getElementById('section-inscription').classList.add('hidden');
    document.getElementById('section-admin').classList.add('hidden');
    document.getElementById('section-resultat').classList.add('hidden');
    document.getElementById('cote-rapport').style.display = 'none';
    document.querySelectorAll('.accueil-btns-container').forEach(el => el.classList.add('hidden'));

    fermerModal('modal-encadrant'); fermerModal('modal-mdp-bapteme'); fermerModal('modal-code-aff');
    fermerSuiviTravail(); fermerVueGlobale();

    if (vue === 'accueil-main') {
        document.getElementById('page-accueil').style.display = 'flex';
        document.getElementById('accueil-main-btns').classList.remove('hidden');
        encadrantAuthentifie = false; encadrantActuel = '';
    } else if (vue === 'accueil-participant') {
        document.getElementById('page-accueil').style.display = 'flex';
        document.getElementById('accueil-participant-btns').classList.remove('hidden');
    } else if (vue === 'accueil-affermissement') {
        document.getElementById('page-accueil').style.display = 'flex';
        document.getElementById('accueil-affermissement-btns').classList.remove('hidden');
    } else if (vue === 'accueil-encadrant-menu') {
        if (!encadrantAuthentifie) { changerVue('accueil-main', false); verifierEncadrant(); return; }
        document.getElementById('page-accueil').style.display = 'flex';
        document.getElementById('accueil-encadrant-btns').classList.remove('hidden');
    } else if (vue === 'inscription') {
        document.getElementById('section-inscription').classList.remove('hidden');
        document.querySelectorAll('.affermissement-only').forEach(el => el.style.display = (currentMode === 'bapteme') ? 'none' : 'block');
        document.querySelectorAll('.bapteme-only').forEach(el => el.style.display = (currentMode === 'bapteme') ? 'block' : 'none');
        document.getElementById('titre-inscription').innerText = currentMode === 'bapteme' ? ' Inscription Baptême' : ' Inscription Affermissement';
        viderFormulaire();
        if (currentMode === 'affermissement') {
            document.getElementById('check-ancien').checked = false;
            remplirSessionsInscription();
        }
    } else if (vue === 'admin') {
        if (!encadrantAuthentifie) { changerVue('accueil-main', false); return; }
        document.getElementById('section-admin').classList.remove('hidden');
    } else if (vue === 'resultat') {
        document.getElementById('section-resultat').classList.remove('hidden');
    }

    if (push) history.pushState({ vue, mode: currentMode, encadrant: encadrantActuel, auth: encadrantAuthentifie }, '', '');
}

window.addEventListener('popstate', (e) => {
    if (e.state && e.state.vue) {
        currentMode = e.state.mode; encadrantActuel = e.state.encadrant; encadrantAuthentifie = e.state.auth;
        changerVue(e.state.vue, false);
        if (e.state.vue === 'admin') lancerSessionAdmin(encadrantActuel, false);
    } else { changerVue('accueil-main', false); }
});
window.onload = () => { history.replaceState({ vue: 'accueil-main', mode: '', encadrant: '', auth: false }, '', ''); };

// =========== PARTICIPANT - ACCÈS ===========
function participantBapteme() {
    currentMode = 'bapteme';
    document.getElementById('code-acces-bapteme').value = '';
    document.getElementById('modal-mdp-bapteme').style.display = 'flex';
}
async function validerAccesBapteme() {
    const data = await api('getConfig', 'GET', null, '&key=code_acces_bapteme');
    const code = (data && data.valeur) ? data.valeur : 'bap123';
    if (document.getElementById('code-acces-bapteme').value.trim() !== code) return alert('Code incorrect !');
    fermerModal('modal-mdp-bapteme'); changerVue('inscription');
}
function participantAffermissement() { currentMode = 'affermissement'; changerVue('accueil-affermissement'); }
function demanderCodeInscriptionAff() { document.getElementById('code-acces-aff').value = ''; document.getElementById('modal-code-aff').style.display = 'flex'; }
async function validerAccesAff() {
    const data = await api('getConfig', 'GET', null, '&key=code_acces_aff_inscription');
    const code = (data && data.valeur) ? data.valeur : 'aff123';
    if (document.getElementById('code-acces-aff').value.trim() !== code) return alert('Code incorrect !');
    fermerModal('modal-code-aff'); currentMode = 'affermissement'; changerVue('inscription');
}

// =========== SUIVI TRAVAUX (PARTICIPANT) ===========
function ouvrirModalSuiviTravail() {
    document.getElementById('code-suivi-input').value = '';
    document.getElementById('resultat-suivi-participant').innerHTML = '';
    document.getElementById('modal-suivi-travail').style.display = 'flex';
}
function fermerSuiviTravail() { fermerModal('modal-suivi-travail'); }

async function afficherSuiviParticipant() {
    const code = document.getElementById('code-suivi-input').value.trim();
    if (!code || code.length < 4) return alert('Entrez votre code !');

    const data = await api('loadAll', 'GET', null, '&mode=affermissement');
    if (!data) return alert('Erreur de connexion.');

    const etu = data.etudiants.find(e => e.code === code);
    if (!etu) return alert('Code introuvable.');

    const activeSession = data.promoActive || '';
    let html = `<div style="background:#e8f4f8;padding:10px;border-radius:6px;margin-bottom:10px;">
        <b>${etu.nom.toUpperCase()} ${etu.prenom}</b><br>
        <span style="font-size:12px;color:#555;">Session Active : <b style="color:#006070;">${activeSession || 'N/A'}</b></span>
    </div>`;

    if (data.sessionsCotes.length === 0) html += `<p style="font-size:12px;">Aucun TP enregistré.</p>`;

    const estDansSessionActive = etu.session_inscription === activeSession || (etu.promos && etu.promos.includes(activeSession));
    if (!estDansSessionActive && activeSession) {
        html += `<p style="font-size:12px;color:#dc3545;">Vous n'êtes pas encore inscrit dans la session active (${activeSession}).</p>`;
    } else {
        data.sessionsCotes.forEach(st => {
            html += `<div style="margin-top:10px;color:#006070;"><b>${st.nom}</b></div>`;
            if (st.sous && st.sous.length > 0) {
                st.sous.forEach(sd => {
                    let cObj = (data.cotesData[st.nom] && data.cotesData[st.nom][sd]) ? data.cotesData[st.nom][sd].find(c => c.code === code) : null;
                    let isAccuse = (data.accuseTPData[st.nom] && data.accuseTPData[st.nom][sd] && data.accuseTPData[st.nom][sd].includes(code));
                    let status = `<span style="color:#dc3545;font-weight:bold;">NON FAIT</span>`;
                    if (cObj && cObj.cote) status = `<span style="color:#28a745;font-weight:bold;">FAIT (${cObj.cote})</span>`;
                    else if (isAccuse) status = `<span style="color:#fd7e14;font-weight:bold;">ACCUSÉ (En attente de cote)</span>`;
                    html += `<div class="suivi-travail-item"><span>${sd}</span> ${status}</div>`;
                });
            }
        });
    }
    document.getElementById('resultat-suivi-participant').innerHTML = html;
}

// =========== ENCADRANT LOGIN ===========
function verifierEncadrant() {
    if (encadrantAuthentifie) changerVue('accueil-encadrant-menu');
    else { document.getElementById('encad-prenom').value = ''; document.getElementById('encad-mdp').value = ''; document.getElementById('modal-encadrant').style.display = 'flex'; }
}
async function inscrireEncadrantGlobal() {
    const p = document.getElementById('encad-prenom').value.trim();
    const m = document.getElementById('encad-mdp').value.trim();
    if (!p || !m) return alert('Remplissez tout !');

    const cfgData = await api('getConfig', 'GET', null, '&key=mdp_admin');
    const mdp = (cfgData && cfgData.valeur) ? cfgData.valeur : '1234';
    if (m !== mdp) return alert(' MDP Admin incorrect !');

    await api('addEncadrant', 'POST', { prenom: p });
    encadrantsInscrits = [p.toLowerCase()];
    alert(' Vous etes inscrit !');
    encadrantAuthentifie = true; encadrantActuel = p;
    fermerModal('modal-encadrant'); changerVue('accueil-encadrant-menu');
}
async function connecterEncadrantGlobal() {
    const p = document.getElementById('encad-prenom').value.trim();
    const m = document.getElementById('encad-mdp').value.trim();
    if (!p || !m) return alert('Remplissez tout !');

    const cfgData = await api('getConfig', 'GET', null, '&key=mdp_admin');
    const mdp = (cfgData && cfgData.valeur) ? cfgData.valeur : '1234';
    if (m !== mdp) return alert('MDP incorrect !');

    const encadrants = await api('getEncadrants');
    if (!encadrants || !encadrants.includes(p.toLowerCase())) return alert(' Non inscrit !');

    encadrantAuthentifie = true; encadrantActuel = p;
    fermerModal('modal-encadrant'); changerVue('accueil-encadrant-menu');
}
function choisirAdmin(mode) {
    currentMode = mode;
    if (mode === 'bapteme') filtreAdminPromo = 'ALL';
    lancerSessionAdmin(encadrantActuel);
    changerVue('admin');
}

// =========== CHARGEMENT DES DONNÉES ===========
async function chargerDonnees() {
    const modeAPI = currentMode === 'cote' ? 'cote' : currentMode;
    const data = await api('loadAll', 'GET', null, `&mode=${modeAPI}`);
    if (!data) { console.error('Impossible de charger les données'); return; }

    // Remplir les variables globales
    etudiants            = data.etudiants || [];
    sessions             = data.sessions || [];
    historique           = data.historique || {};
    sessionsCotes        = data.sessionsCotes || [];
    cotesData            = data.cotesData || {};
    promosAffermissement = data.promos || [];
    accuseTPData         = data.accuseTPData || {};
    encadrantsInscrits   = data.encadrants || [];
    promoActive          = data.promoActive || '';

    if (data.config) {
        motDePasse     = data.config['mdp_admin'] || '1234';
        codeAccesBapteme = data.config['code_acces_bapteme'] || 'bap123';
        codeAccesAff   = data.config['code_acces_aff_inscription'] || 'aff123';
    }
}

// =========== ADMIN SETUP ===========
async function lancerSessionAdmin(prenom, pushState = true) {
    encadrantActuel = prenom;
    document.getElementById('nom-encadrant-affiche').innerText = 'Connecté : ' + encadrantActuel;

    await chargerDonnees();

    const estBapteme = (currentMode === 'bapteme');
    const estCote    = (currentMode === 'cote');
    const estAff     = (currentMode === 'affermissement');

    document.getElementById('admin-title').innerText = ' Admin - ' + currentMode.toUpperCase();

    document.querySelectorAll('.affermissement-only').forEach(el =>
        el.style.display = estAff ? 'block' : 'none'
    );

    document.getElementById('btn-delete-all-bap').style.display   = estBapteme ? 'inline-block' : 'none';
    document.getElementById('btn-changer-mdp-inscr').style.display = estCote   ? 'none'         : 'inline-block';
    document.getElementById('btn-changer-mdp-admin').style.display = estAff    ? 'inline-block' : 'none';

    const codeInscr = estBapteme ? codeAccesBapteme : codeAccesAff;
    document.getElementById('display-mdp-inscr').innerText = !estCote ? 'MDP actuel Formulaire : ' + codeInscr : '';

    if (estAff || estCote) rafraichirListePromosAdmin();

    if (estCote) {
        document.getElementById('section-presence').style.display = 'none';
        document.getElementById('section-cote').style.display     = 'block';
        document.getElementById('section-participants-admin').style.display = 'none';
        document.getElementById('gestion-promos').classList.add('hidden');
        document.getElementById('boite-session-active').style.display = 'none';
        let btnNew = document.querySelector('[onclick="togglePromos()"]');
        if (btnNew) btnNew.style.display = 'none';
        updateSelectCotes();
        let selCoteFiltre = document.getElementById('cote-promo-filter');
        selCoteFiltre.innerHTML = `<option value="ALL">Toutes les sessions</option>` + promosAffermissement.map(p => `<option value="${p}">${p}</option>`).join('');
        selCoteFiltre.value = filtreAdminPromo;
        document.getElementById('admin-title').innerText = '⚙️ Admin - TRAVAUX | Session: ' + (promoActive || '(aucune)');
    } else if (estBapteme) {
        document.getElementById('section-presence').style.display = 'block';
        document.getElementById('section-cote').style.display     = 'none';
        document.getElementById('section-participants-admin').style.display = 'block';
        document.getElementById('boite-session-active').style.display = 'none';
        let btnNew = document.querySelector('[onclick="togglePromos()"]');
        if (btnNew) btnNew.style.display = 'none';
        document.getElementById('btn-releve-final').style.display = 'none';
        updateSessionSelect();
    } else {
        document.getElementById('section-presence').style.display = 'block';
        document.getElementById('section-cote').style.display     = 'none';
        document.getElementById('section-participants-admin').style.display = 'block';
        document.getElementById('boite-session-active').style.display = 'block';
        document.getElementById('btn-releve-final').style.display = 'block';
        let btnNew = document.querySelector('[onclick="togglePromos()"]');
        if (btnNew) btnNew.style.display = '';
        updateSessionSelect();
    }
}

function rafraichirFiltresAdmin() {
    filtreAdminPromo = document.getElementById('admin-promo-filter').value;
    afficherListeEtudiants();
}
function rafraichirFiltresCote() {
    filtreAdminPromo = document.getElementById('cote-promo-filter').value;
    let selAdmin = document.getElementById('admin-promo-filter');
    if (selAdmin) selAdmin.value = filtreAdminPromo;
}
function syncFiltreDropdown() {
    let selFiltre = document.getElementById('admin-promo-filter');
    if (!selFiltre) return;
    let prev = selFiltre.value;
    selFiltre.innerHTML = `<option value="ALL">Toutes les sessions (Global)</option>` + promosAffermissement.map(p => `<option value="${p}">${p}</option>`).join('');
    if (promosAffermissement.includes(prev)) selFiltre.value = prev;
    else { selFiltre.value = 'ALL'; filtreAdminPromo = 'ALL'; }
}
function getEtudiantsFiltres() {
    if (currentMode === 'bapteme') return etudiants;
    if (filtreAdminPromo === 'ALL') return etudiants;
    return etudiants.filter(e => e.session_inscription === filtreAdminPromo || (e.promos && e.promos.includes(filtreAdminPromo)));
}

// =========== GESTION SESSIONS (ANNÉES/PROMOS) ===========
async function togglePromos() { document.getElementById('gestion-promos').classList.toggle('hidden'); await rafraichirListePromosAdmin(); }

async function rafraichirListePromosAdmin() {
    document.getElementById('liste-promos-admin').innerHTML = promosAffermissement.map((p, i) =>
        `<span style="background:#eee;padding:3px 8px;border-radius:12px;margin:2px;display:inline-block;">${p} <button type="button" style="background:none;color:red;border:none;cursor:pointer;font-weight:bold;" onclick="supprimerPromo(${i})">✕</button></span>`
    ).join('');

    syncFiltreDropdown();

    let selActive = document.getElementById('admin-session-active');
    if (promosAffermissement.length > 0) {
        if (!promoActive || !promosAffermissement.includes(promoActive)) {
            promoActive = promosAffermissement[promosAffermissement.length - 1];
            // Persister en base si on auto-sélectionne
            await api('setActivePromo', 'POST', { nom: promoActive });
        }
        selActive.innerHTML = promosAffermissement.map(p => `<option value="${p}">${p}</option>`).join('');
        selActive.value = promoActive;
    } else {
        selActive.innerHTML = `<option value="">(Aucune session)</option>`;
    }
}

async function ajouterPromo() {
    let val = document.getElementById('nouvelle-promo').value.trim();
    if (val && !promosAffermissement.includes(val)) {
        await api('addPromo', 'POST', { nom: val });
        promosAffermissement.push(val);
        // Si c'est la première promo ou qu'il n'y a pas de session active, on l'active automatiquement
        if (!promoActive || !promosAffermissement.includes(promoActive)) {
            await api('setActivePromo', 'POST', { nom: val });
            promoActive = val;
        }
        rafraichirListePromosAdmin();
        document.getElementById('nouvelle-promo').value = '';
    }
}
async function supprimerPromo(idx) {
    if (confirm("Supprimer cette Session d'année ?")) {
        let sessionSupprimee = promosAffermissement[idx];
        await api('deletePromo', 'POST', { nom: sessionSupprimee });
        promosAffermissement.splice(idx, 1);

        let selFiltre = document.getElementById('admin-promo-filter');
        if (selFiltre) {
            selFiltre.innerHTML = `<option value="ALL">Toutes les sessions (Global)</option>` + promosAffermissement.map(p => `<option value="${p}">${p}</option>`).join('');
            if (filtreAdminPromo === sessionSupprimee) { filtreAdminPromo = 'ALL'; selFiltre.value = 'ALL'; }
        }
        if (promoActive === sessionSupprimee) {
            promoActive = promosAffermissement.length > 0 ? promosAffermissement[promosAffermissement.length - 1] : '';
            if (promoActive) await api('setActivePromo', 'POST', { nom: promoActive });
        }
        rafraichirListePromosAdmin();
    }
}
async function changerSessionActive() {
    const nom = document.getElementById('admin-session-active').value;
    await api('setActivePromo', 'POST', { nom });
    promoActive = nom;
    alert('Session active mise à jour ! Toutes les inscriptions iront désormais dans cette session.');
}

// =========== MOTS DE PASSE & CONFIG ===========
async function modifierCodeInscription() {
    const nv = prompt("Nouveau code d'accès inscription (à donner aux participants) :");
    if (nv && nv.trim()) {
        const key = currentMode === 'bapteme' ? 'code_acces_bapteme' : 'code_acces_aff_inscription';
        await api('setConfig', 'POST', { key, value: nv.trim() });
        if (currentMode === 'bapteme') codeAccesBapteme = nv.trim(); else codeAccesAff = nv.trim();
        document.getElementById('display-mdp-inscr').innerText = 'MDP actuel Formulaire : ' + nv.trim();
        alert('Code mis à jour !');
    }
}
async function modifierMotDePasse() {
    const ancien = prompt(' Mot de passe Admin actuel :');
    if (ancien !== motDePasse) return alert('Incorrect !');
    const nouveau = prompt(' Nouveau mot de passe Admin :');
    if (!nouveau) return;
    const conf = prompt(' Confirmez :');
    if (nouveau !== conf) return alert('Ne correspondent pas !');
    await api('setConfig', 'POST', { key: 'mdp_admin', value: nouveau.trim() });
    motDePasse = nouveau.trim();
    alert(' Modifié !');
}
async function deleteAllBaptemes() {
    if (prompt("ATTENTION ! Tapez 'RESET' pour supprimer TOUS les baptisés.") === 'RESET') {
        await api('deleteAllEtudiants', 'POST', { mode: 'bapteme' });
        etudiants = []; sessions = ['BAPTEME 1']; historique = {};
        // Recréer la session par défaut
        await api('addSession', 'POST', { mode: 'bapteme', nom: 'BAPTEME 1' });
        alert('Tout a été effacé.');
        lancerSessionAdmin(encadrantActuel);
    }
}

// =========== FORMULAIRE INSCRIPTION (PARTICIPANT) ===========
function previewPhotoFile(input) {
    if (input.files && input.files[0]) {
        const reader = new FileReader();
        reader.onload = function(e) {
            const img = new Image();
            img.onload = function() {
                const canvas = document.createElement('canvas'); const MAX = 250;
                let w = img.width, h = img.height;
                if (w > h) { h = h*MAX/w; w = MAX; } else { w = w*MAX/h; h = MAX; }
                canvas.width = w; canvas.height = h;
                canvas.getContext('2d').drawImage(img, 0, 0, w, h);
                photoBase64 = canvas.toDataURL('image/jpeg', 0.7);
                document.getElementById('photo-preview').innerHTML = `<img src="${photoBase64}">`;
            };
            img.src = e.target.result;
        };
        reader.readAsDataURL(input.files[0]);
    }
}

function fermerFormulaireInscription() { changerVue(currentMode === 'bapteme' ? 'accueil-participant' : 'accueil-affermissement'); }

async function remplirSessionsInscription() {
    // Charger promoActive depuis l'API
    const data = await api('getActivePromo');
    promoActive = (data && data.nom) ? data.nom : '';
    const promosData = await api('getPromos');
    promosAffermissement = promosData ? promosData.map(p => p.nom) : [];

    let activeSession = promoActive || (promosAffermissement.length > 0 ? promosAffermissement[promosAffermissement.length - 1] : 'Aucune');
    let isAncien = document.getElementById('check-ancien').checked;

    document.getElementById('form-nouveau').classList.toggle('hidden', isAncien);
    document.getElementById('form-ancien').classList.toggle('hidden', !isAncien);
    document.getElementById('info-nouveau-session').classList.toggle('hidden', isAncien);
    document.getElementById('info-ancien-session').classList.toggle('hidden', !isAncien);
    document.getElementById('display-active-session').innerText = activeSession;
    document.getElementById('display-active-session-ancien').innerText = activeSession;

    if (isAncien) {
        let oldSel = document.getElementById('ancienne-session-select');
        oldSel.innerHTML = '<option value="">-- Sélectionnez --</option>' + promosAffermissement.map(p => `<option value="${p}">${p}</option>`).join('');
    }
}

async function sInscrire() {
    try {
        await chargerDonnees();
        let isAncien = (currentMode === 'affermissement' && document.getElementById('check-ancien').checked);
        let errDiv = document.getElementById('erreur-inscription');
        errDiv.style.display = 'none';

        if (isAncien) {
            let codeAncien = document.getElementById('code-ancien').value.trim();
            let oldSess = document.getElementById('ancienne-session-select').value;
            if (!codeAncien) { errDiv.innerText = 'Veuillez entrer votre code !'; errDiv.style.display = 'block'; return; }
            if (!oldSess) { errDiv.innerText = 'Veuillez choisir votre ancienne session !'; errDiv.style.display = 'block'; return; }
            if (!promoActive) { errDiv.innerText = "Aucune session active configurée par l'encadrant."; errDiv.style.display = 'block'; return; }

            let etu = etudiants.find(e => e.code === codeAncien);
            if (!etu) { errDiv.innerText = ' Code introuvable. Si vous êtes nouveau, décochez la case.'; errDiv.style.display = 'block'; return; }

            let promos = etu.promos || [etu.session_inscription || ''];
            if (!promos.includes(promoActive)) promos.push(promoActive);

            await api('updateEtudiant', 'POST', {
                code: etu.code,
                nom: etu.nom, prenom: etu.prenom,
                telephone: etu.telephone, etat_civil: etu.etat_civil,
                profession: etu.profession, session_inscription: promoActive,
                promos
            });
            afficherResultatInscription(etu.nom, etu.prenom, etu.code);

        } else {
            const n   = document.getElementById('nom').value.trim();
            const pr  = document.getElementById('prenom').value.trim();
            const ec  = document.getElementById('etat-civil').value;
            const prof= document.getElementById('profession').value;
            const tel = document.getElementById('telephone').value.trim();

            if (!n)    { errDiv.innerText = 'Le nom est obligatoire !'; errDiv.style.display = 'block'; return; }
            if (!pr)   { errDiv.innerText = 'Le prénom est obligatoire !'; errDiv.style.display = 'block'; return; }
            if (!tel)  { errDiv.innerText = 'Le téléphone est obligatoire !'; errDiv.style.display = 'block'; return; }
            if (!ec)   { errDiv.innerText = "L'état civil est obligatoire !"; errDiv.style.display = 'block'; return; }
            if (!prof) { errDiv.innerText = 'La profession est obligatoire !'; errDiv.style.display = 'block'; return; }

            if (currentMode === 'affermissement') {
                const adresse = document.getElementById('adresse').value.trim();
                const telUrg  = document.getElementById('tel-urgence').value.trim();
                if (!adresse) { errDiv.innerText = "L'adresse est obligatoire !"; errDiv.style.display = 'block'; return; }
                if (!telUrg)  { errDiv.innerText = "Le téléphone d'urgence est obligatoire !"; errDiv.style.display = 'block'; return; }
            }
            if (currentMode === 'bapteme') {
                const adresseBap = document.getElementById('adresse-bap').value.trim();
                if (!adresseBap) { errDiv.innerText = "L'adresse est obligatoire !"; errDiv.style.display = 'block'; return; }
            }
            if (currentMode === 'affermissement' && !promoActive) {
                errDiv.innerText = "Aucune session active ! L'encadrant doit en configurer une.";
                errDiv.style.display = 'block'; return;
            }

            // Vérification doublon
            const nomComplet = n.toLowerCase() + pr.toLowerCase();
            const doublonNom = etudiants.find(e => (e.nom.toLowerCase() + e.prenom.toLowerCase()) === nomComplet);
            const doublonTel = tel ? etudiants.find(e => e.telephone && e.telephone === tel) : null;
            if (doublonNom) { errDiv.innerText = '⚠️ ' + n.toUpperCase() + ' ' + pr + ' est déjà inscrit(e) !'; errDiv.style.display = 'block'; return; }
            if (doublonTel) { errDiv.innerText = '⚠️ Ce numéro est déjà utilisé par ' + doublonTel.nom.toUpperCase() + ' ' + doublonTel.prenom + ' !'; errDiv.style.display = 'block'; return; }

            const code = Math.floor(1000 + Math.random() * 9000).toString();
            let etuObj = {
                mode: currentMode,
                code, nom: n, prenom: pr,
                postnom: document.getElementById('postnom').value.trim(),
                telephone: tel, etat_civil: ec, profession: prof
            };
            if (currentMode === 'affermissement') {
                etuObj.adresse          = document.getElementById('adresse').value.trim();
                etuObj.tel_urgence      = document.getElementById('tel-urgence').value.trim();
                etuObj.salle            = document.getElementById('salle').value;
                etuObj.photo            = photoBase64;
                etuObj.session_inscription = promoActive;
                etuObj.promos           = [promoActive];
            }
            if (currentMode === 'bapteme') {
                etuObj.adresse = document.getElementById('adresse-bap').value.trim();
            }

            const res = await api('addEtudiant', 'POST', etuObj);
            if (!res || res.error) { errDiv.innerText = 'Erreur lors de l\'inscription : ' + (res && res.error ? res.error : ''); errDiv.style.display = 'block'; return; }

            afficherResultatInscription(n, pr, code);
        }
    } catch (err) {
        alert("Erreur lors de l'inscription: " + err.message);
    }
}

function viderFormulaire() {
    ['nom','postnom','prenom','telephone','adresse','tel-urgence','code-ancien','adresse-bap'].forEach(id => {
        let el = document.getElementById(id); if (el) el.value = '';
    });
    let ecEl = document.getElementById('etat-civil'); if (ecEl) ecEl.selectedIndex = 0;
    let profEl = document.getElementById('profession'); if (profEl) profEl.selectedIndex = 0;
    let salleEl = document.getElementById('salle'); if (salleEl) salleEl.selectedIndex = 0;
    photoBase64 = '';
    let prev = document.getElementById('photo-preview'); if (prev) prev.innerHTML = ' Ajouter une photo';
    let errDiv = document.getElementById('erreur-inscription'); if (errDiv) { errDiv.innerText = ''; errDiv.style.display = 'none'; }
}

function afficherResultatInscription(nom, prenom, code) {
    document.getElementById('affiche-nom').innerText = nom.toUpperCase() + ' ' + prenom;
    document.getElementById('affiche-code').innerText = code;
    document.getElementById('qrcode').innerHTML = '';
    new QRCode(document.getElementById('qrcode'), code);
    viderFormulaire();
    changerVue('resultat');
}

// =========== GESTION DOSSIERS / TP ===========
function toggleDossiers() { document.getElementById('gestion-dossiers').classList.toggle('hidden'); refreshDossiersList(); }

async function creerDossier() {
    const n = document.getElementById('nom-dossier').value.trim();
    if (!n) return;
    const mode = currentMode === 'cote' ? 'cote' : currentMode;
    await api('addSession', 'POST', { mode, nom: n });
    if (currentMode === 'cote') sessionsCotes.push({ nom: n, sous: [] });
    else sessions.push(n);
    document.getElementById('nom-dossier').value = '';
    if (currentMode === 'cote') updateSelectCotes(); else updateSessionSelect();
    refreshDossiersList();
}

function refreshDossiersList() {
    if (currentMode === 'cote') {
        document.getElementById('liste-dossiers-admin').innerHTML = sessionsCotes.map((s, idx) => {
            let sousHtml = (s.sous||[]).map((sd, sdi) =>
                `<div style="margin-left:20px;font-size:12px;color:#555;display:flex;justify-content:space-between;border-bottom:1px dashed #eee;padding:2px 0;">
                    <span>- ${sd}</span>
                    <button type="button" style="background:none;color:red;border:none;cursor:pointer;" onclick="supprimerSousDossier(${idx}, ${sdi})">✕</button>
                </div>`
            ).join('');
            return `<div style="border:1px solid #ddd;padding:5px;margin-bottom:5px;border-radius:5px;">
                <div style="display:flex;justify-content:space-between;"><b>${s.nom}</b>
                    <button type="button" style="background:#dc3545;color:white;border:none;border-radius:3px;padding:2px 5px;" onclick="supprimerDossierCote(${idx})">✕</button>
                </div>${sousHtml}
                <div style="display:flex;gap:5px;margin-top:5px;">
                    <input type="text" id="sous-nom-${idx}" placeholder="Nouv. sous-dossier" style="padding:4px;font-size:11px;">
                    <button type="button" onclick="ajouterSousDossier(${idx})" style="padding:4px;font-size:11px;background:#17a2b8;color:white;border:none;border-radius:3px;">+ Ajouter</button>
                </div></div>`;
        }).join('');
    } else {
        document.getElementById('liste-dossiers-admin').innerHTML = sessions.map(s =>
            `<div style="display:flex;justify-content:space-between;padding:5px;border-bottom:1px solid #eee;">
                <span><b>${s}</b></span>
                <button type="button" style="background:#dc3545;color:white;border:none;border-radius:3px;padding:2px 5px;" onclick="supprimerDossier('${s.replace(/'/g, "\\'")}')">✕</button>
            </div>`
        ).join('');
    }
}

async function supprimerDossier(nom) {
    if (confirm('Supprimer « ' + nom + ' » ?')) {
        await api('deleteSession', 'POST', { mode: currentMode, nom });
        sessions = sessions.filter(s => s !== nom);
        delete historique[nom];
        updateSessionSelect(); refreshDossiersList();
    }
}
async function supprimerDossierCote(idx) {
    if (confirm('Supprimer cette leçon et ses cotes ?')) {
        let sNom = sessionsCotes[idx].nom;
        await api('deleteDossierCote', 'POST', { session_nom: sNom });
        sessionsCotes.splice(idx, 1);
        delete cotesData[sNom]; delete accuseTPData[sNom];
        updateSelectCotes(); refreshDossiersList();
    }
}
async function ajouterSousDossier(idx) {
    const sn = document.getElementById(`sous-nom-${idx}`).value.trim();
    if (sn) {
        await api('addSousDossier', 'POST', { session_nom: sessionsCotes[idx].nom, sous_nom: sn });
        if (!sessionsCotes[idx].sous) sessionsCotes[idx].sous = [];
        sessionsCotes[idx].sous.push(sn);
        updateSelectCotes(); refreshDossiersList();
    }
}
async function supprimerSousDossier(sIdx, sdIdx) {
    let sNom  = sessionsCotes[sIdx].nom;
    let sdNom = sessionsCotes[sIdx].sous[sdIdx];
    if (confirm('Supprimer « ' + sdNom + ' » ?')) {
        await api('deleteSousDossier', 'POST', { session_nom: sNom, sous_nom: sdNom });
        sessionsCotes[sIdx].sous.splice(sdIdx, 1);
        if (cotesData[sNom] && cotesData[sNom][sdNom]) delete cotesData[sNom][sdNom];
        if (accuseTPData[sNom] && accuseTPData[sNom][sdNom]) delete accuseTPData[sNom][sdNom];
        updateSelectCotes(); refreshDossiersList();
    }
}

function updateSessionSelect() { document.getElementById('select-session').innerHTML = sessions.map(s => `<option value="${s}">${s}</option>`).join(''); }
function updateSelectCotes() { document.getElementById('select-session-cote').innerHTML = sessionsCotes.map(s => `<option value="${s.nom}">${s.nom}</option>`).join(''); updateSousDossierSelect(); }
function updateSousDossierSelect() {
    let s = document.getElementById('select-session-cote').value;
    let sess = sessionsCotes.find(x => x.nom === s);
    document.getElementById('select-sous-dossier-cote').innerHTML = (sess && sess.sous) ? sess.sous.map(sd => `<option value="${sd}">${sd}</option>`).join('') : '';
}

// =========== COTES & ACCUSÉ TP ===========
let participantCodeCote = '';

function afficherSuggestionsCote() {
    const val = document.getElementById('recherche-cote-nom').value.trim().toLowerCase();
    const box = document.getElementById('suggestions-cote');
    if (val.length < 1) return box.classList.add('hidden');
    const res = getEtudiantsFiltres().filter(e => (e.nom + ' ' + e.prenom).toLowerCase().includes(val));
    box.innerHTML = res.map(e => `<div class="suggestion-item" onclick="selectionnerCote('${e.code}', '${e.nom.replace(/'/g,"\\'")} ${e.prenom.replace(/'/g,"\\'")}')"><span>${e.nom.toUpperCase()} ${e.prenom}</span></div>`).join('');
    box.classList.remove('hidden');
}
function selectionnerCote(code, nomAffichage) {
    participantCodeCote = code;
    document.getElementById('recherche-cote-nom').value = nomAffichage;
    document.getElementById('suggestions-cote').classList.add('hidden');
    let s = document.getElementById('select-session-cote').value;
    let sd = document.getElementById('select-sous-dossier-cote').value;
    document.getElementById('valeur-cote').value = '';
    if (cotesData[s] && cotesData[s][sd]) {
        let existing = cotesData[s][sd].find(c => c.code === code);
        if (existing && existing.cote) document.getElementById('valeur-cote').value = existing.cote;
    }
}

async function accuserReceptionTP() {
    if (!participantCodeCote) return alert('Veuillez rechercher et sélectionner un participant d\'abord !');
    let s  = document.getElementById('select-session-cote').value;
    let sd = document.getElementById('select-sous-dossier-cote').value;
    if (!s || !sd) return alert('Sélectionnez une leçon et un sous-dossier de TP !');

    // Vérifier doublon local
    if (accuseTPData[s] && accuseTPData[s][sd] && accuseTPData[s][sd].includes(participantCodeCote)) {
        return alert('Accusé déjà enregistré pour ce participant sur ce TP.');
    }

    await api('addAccuse', 'POST', { session_nom: s, sous_dossier_nom: sd, code: participantCodeCote });
    if (!accuseTPData[s]) accuseTPData[s] = {};
    if (!accuseTPData[s][sd]) accuseTPData[s][sd] = [];
    accuseTPData[s][sd].push(participantCodeCote);
    alert(' Accusé de réception enregistré pour ce TP !');
}

async function validerCote() {
    if (!participantCodeCote) return alert('Veuillez sélectionner un participant !');
    let s    = document.getElementById('select-session-cote').value;
    let sd   = document.getElementById('select-sous-dossier-cote').value;
    if (!s || !sd) return alert('Sélectionnez une leçon et un sous-dossier !');
    let cote = document.getElementById('valeur-cote').value;

    await api('saveCote', 'POST', { session_nom: s, sous_dossier_nom: sd, code: participantCodeCote, cote, session_active: promoActive });

    // Mise à jour locale
    if (!cotesData[s]) cotesData[s] = {};
    if (!cotesData[s][sd]) cotesData[s][sd] = [];
    let list = cotesData[s][sd];
    let idx  = list.findIndex(c => c.code === participantCodeCote);
    let entry = { code: participantCodeCote, cote, session: promoActive };
    if (idx >= 0) list[idx] = entry; else list.push(entry);

    alert('Cote enregistrée !');
    document.getElementById('recherche-cote-nom').value = '';
    document.getElementById('valeur-cote').value = '';
    participantCodeCote = '';
}

// =========== PRÉSENCES ===========
function ouvrirLightbox(src, nom) {
    document.getElementById('lightbox-img').src = src;
    document.getElementById('lightbox-name').innerText = nom;
    document.getElementById('photo-lightbox').classList.add('active');
}
function fermerLightbox(e) {
    if (e.target === document.getElementById('photo-lightbox') || e.target.classList.contains('close-lightbox') || e.target.closest('.close-lightbox')) {
        document.getElementById('photo-lightbox').classList.remove('active');
    }
}
function demarrerScanner() {
    if (!html5QrCode) html5QrCode = new Html5Qrcode('reader');
    html5QrCode.start({ facingMode: 'environment' }, { fps: 10 }, text => validerPresence(text));
    document.getElementById('btn-start').style.display = 'none';
    document.getElementById('btn-stop').style.display = 'block';
}
function arreterScanner() {
    if (html5QrCode) html5QrCode.stop();
    document.getElementById('btn-start').style.display = 'block';
    document.getElementById('btn-stop').style.display = 'none';
}

async function validerPresence(code) {
    code = code ? code.trim() : '';
    if (!code) return alert('Entrez un code !');
    const etu = etudiants.find(e => e.code === code);
    if (!etu) return alert(' Code Inconnu !');

    if (currentMode === 'affermissement' && filtreAdminPromo !== 'ALL') {
        if (etu.session_inscription !== filtreAdminPromo && !(etu.promos && etu.promos.includes(filtreAdminPromo))) {
            return alert('Ce participant n\'appartient pas à la session filtrée (' + filtreAdminPromo + ').');
        }
    }

    let curSess = document.getElementById('select-session').value;
    if (!curSess) return alert('Aucune session sélectionnée');

    if (!historique[curSess]) historique[curSess] = [];
    if (historique[curSess].find(p => p.code === code && p.date === dateDuJour)) return alert("Déjà enregistré aujourd'hui !");

    const promo = (currentMode === 'affermissement') ? promoActive : '';
    await api('addPresence', 'POST', {
        mode: currentMode,
        session_nom: curSess,
        code,
        date: dateDuJour,
        encadrant: encadrantActuel,
        promo
    });
    historique[curSess].push({ code, date: dateDuJour, encadrant: encadrantActuel, promo });
    alert('✔ Présence validée : ' + etu.nom.toUpperCase() + ' ' + etu.prenom);
    document.getElementById('code-manuel').value = '';
}

// =========== RELEVÉS & GESTION PARTICIPANT ===========
function genererInfoEditable(etu) {
    return `<div class="releve-contact" style="text-align:left;">
        <div><span class="label">Nom :</span> <input class="edit-field" id="edit-nom-${etu.code}" value="${etu.nom}" style="width:110px;"> <input class="edit-field" id="edit-prenom-${etu.code}" value="${etu.prenom}" style="width:110px;"></div>
        <div><span class="label"> Tél :</span> <input class="edit-field" id="edit-tel-${etu.code}" value="${etu.telephone||''}" style="width:120px;"></div>
        <div><span class="label"> État civil :</span>
            <select class="edit-field" id="edit-etat-${etu.code}" style="width:120px;">
                <option value="Célibataire" ${etu.etat_civil==='Célibataire'?'selected':''}>Célibataire</option>
                <option value="Marié(e)" ${etu.etat_civil==='Marié(e)'?'selected':''}>Marié(e)</option>
                <option value="Veuve" ${etu.etat_civil==='Veuve'?'selected':''}>Veuve</option>
                <option value="Veuf" ${etu.etat_civil==='Veuf'?'selected':''}>Veuf</option>
            </select>
        </div>
        <div><span class="label"> Profession :</span>
            <select class="edit-field" id="edit-prof-${etu.code}" style="width:150px;">
                <option value="Étudiant(e)" ${etu.profession==='Étudiant(e)'?'selected':''}>Étudiant(e)</option>
                <option value="Travailleur(se)" ${etu.profession==='Travailleur(se)'?'selected':''}>Travailleur(se)</option>
                <option value="Chercheur(se) d'emploi" ${etu.profession==="Chercheur(se) d'emploi"?'selected':''}>Chercheur(se) d'emploi</option>
            </select>
        </div>
        ${etu.session_inscription ? `<div><span class="label"> Session Active :</span> <span style="font-size:12px;color:#555;font-weight:bold;">${etu.session_inscription}</span></div>` : ''}
        ${etu.adresse ? `<div><span class="label"> Adresse :</span> <span style="font-size:12px;color:#333;">${etu.adresse}</span></div>` : ''}
        ${etu.tel_urgence ? `<div><span class="label"> Tél urgence :</span> <span style="font-size:12px;color:#333;">${etu.tel_urgence}</span></div>` : ''}
        <div style="margin-top:6px;"><button type="button" class="btn-save-edit" onclick="sauvegarderModifParticipant('${etu.code}')"> Sauvegarder modifications</button></div>
    </div>`;
}

async function sauvegarderModifParticipant(code) {
    const idx = etudiants.findIndex(e => e.code === code);
    if (idx < 0) return;
    const nom      = document.getElementById(`edit-nom-${code}`).value.trim();
    const prenom   = document.getElementById(`edit-prenom-${code}`).value.trim();
    const telephone= document.getElementById(`edit-tel-${code}`).value.trim();
    const etat_civil = document.getElementById(`edit-etat-${code}`).value;
    const profession = document.getElementById(`edit-prof-${code}`).value;

    await api('updateEtudiant', 'POST', {
        code,
        nom, prenom, telephone, etat_civil, profession,
        session_inscription: etudiants[idx].session_inscription,
        promos: etudiants[idx].promos
    });

    etudiants[idx].nom = nom; etudiants[idx].prenom = prenom;
    etudiants[idx].telephone = telephone; etudiants[idx].etat_civil = etat_civil;
    etudiants[idx].profession = profession;

    alert('Informations mises à jour !');
    if (currentMode === 'cote') genererReleveCote(code); else genererReleve(code);
}

function getJourNom(dateStr) { try { let p = dateStr.split('/'); return joursNoms[new Date(p[2], p[1]-1, p[0]).getDay()]; } catch(e) { return ''; } }

function genererReleve(code) {
    const etu = etudiants.find(e => e.code === code); if (!etu) return;
    let ph = etu.photo ? `<img src="${etu.photo}" class="releve-photo" onclick="ouvrirLightbox('${etu.photo}', '${etu.nom.toUpperCase()} ${etu.prenom}')">` : '';
    let html = `<div class="releve-card"><div class="releve-header"><h3> RELEVÉ INDIVIDUEL - PRÉSENCES</h3>${ph}${genererInfoEditable(etu)}<p class="nom-eleve">${etu.nom.toUpperCase()} ${etu.prenom}</p></div>`;

    const activePromo = (currentMode === 'affermissement') ? promoActive : '';
    sessions.forEach(s => {
        let lpAll = historique[s] || [];
        let lp    = (currentMode === 'affermissement' && activePromo)
            ? lpAll.filter(p => !p.promo || p.promo === activePromo)
            : lpAll;
        const du = [...new Set(lp.map(p => p.date))].sort((a,b) => { let [ja,ma,aa]=a.split('/'); let [jb,mb,ab]=b.split('/'); return new Date(aa,ma-1,ja) - new Date(ab,mb-1,jb); });
        const dp = lp.filter(p => p.code === code);
        const pc = du.length > 0 ? Math.round((dp.length/du.length)*100) : 0;
        if (du.length > 0) {
            html += `<div style="background:#fff;border:1px solid #ddd;padding:8px;border-radius:5px;margin:5px 0;"><b style="color:#006070;"> ${s}</b> - ${pc}% de présence`;
            du.forEach((date, idx2) => {
                const prs = dp.find(p => p.date === date);
                let txt = prs && prs.encadrant ? ` ${prs.encadrant} — ${getJourNom(date)} ${date}` : ` J${idx2+1} — ${getJourNom(date)} ${date}`;
                html += `<div class="detail-date ${prs?'date-present':'date-absent'}"><span>${txt}</span><span>${prs?'✔ Présent':'✘ Absent'}</span></div>`;
            });
            html += `</div>`;
        }
    });
    document.getElementById('contenu-releve').innerHTML = html + '</div>';
}

function genererReleveCote(code) {
    const etu = etudiants.find(e => e.code === code); if (!etu) return;
    let ph = etu.photo ? `<img src="${etu.photo}" class="releve-photo" onclick="ouvrirLightbox('${etu.photo}', '${etu.nom.toUpperCase()} ${etu.prenom}')">` : '';
    let html = `<div class="releve-card"><div class="releve-header"><h3> RELEVÉ INDIVIDUEL - COTES & TP</h3>${ph}${genererInfoEditable(etu)}<p class="nom-eleve">${etu.nom.toUpperCase()} ${etu.prenom}</p></div><h4 style="color:#006070;">📝 Détail par TP :</h4>`;
    sessionsCotes.forEach(st => {
        html += `<div style="background:#fff;border:1px solid #ddd;padding:8px;border-radius:5px;margin:5px 0;"><b style="color:#006070;">${st.nom}</b>`;
        if (st.sous && st.sous.length > 0) {
            st.sous.forEach(sd => {
                let coteVal = '-';
                let isAccuse = (accuseTPData[st.nom] && accuseTPData[st.nom][sd] && accuseTPData[st.nom][sd].includes(code));
                if (cotesData[st.nom] && cotesData[st.nom][sd]) { let cObj = cotesData[st.nom][sd].find(c => c.code === code); if (cObj) coteVal = cObj.cote; }
                let statutTxt = coteVal !== '-' ? `<strong style="color:${coteVal==='TB'||coteVal==='E'?'green':'#333'}">${coteVal}</strong>` : (isAccuse ? `<span style="color:#fd7e14;font-size:11px;">Accusé (attente)</span>` : `-`);
                html += `<div style="display:flex;justify-content:space-between;border-top:1px dashed #eee;margin-top:4px;padding-top:4px;"><span style="font-size:12px;">${sd}</span>${statutTxt}</div>`;
            });
        } else { html += `<div style="font-size:11px;color:#999;">Aucun sous-dossier</div>`; }
        html += `</div>`;
    });
    document.getElementById('contenu-releve').innerHTML = html + '</div>';
}

function genererReleveFinal(code) {
    const etu = etudiants.find(e => e.code === code);
    let tJ=0, tP=0, details=[];
    const activePromo = (currentMode === 'affermissement') ? promoActive : '';
    sessions.forEach(s => {
        let lpAll = historique[s] || [];
        let lp    = (currentMode === 'affermissement' && activePromo)
            ? lpAll.filter(p => !p.promo || p.promo === activePromo)
            : lpAll;
        const du = [...new Set(lp.map(p => p.date))];
        const np = lp.filter(p => p.code === code).length;
        tJ += du.length; tP += np;
        if (du.length > 0) details.push({ nom: s, j: du.length, p: np, pc: Math.round((np/du.length)*100) });
    });
    const pG = tJ > 0 ? Math.round((tP/tJ)*100) : 0;
    let html = `<div class="releve-card"><div class="releve-header"><h3> RELEVÉ FINAL GÉNÉRAL</h3><p class="nom-eleve">${etu.nom.toUpperCase()} ${etu.prenom}</p></div>
        <div class="pourcentage-box ${pG>=80?'pourcent-excellent':(pG>=75?'pourcent-bon':'pourcent-faible')}">${pG}%</div><h4 style="color:#006070;">Par dossier :</h4>`;
    details.forEach(d => { html += `<div style="background:#fff;border:1px solid #ddd;padding:8px;border-radius:5px;margin:5px 0;display:flex;justify-content:space-between;"><div><b>${d.nom}</b><br>${d.p}P sur ${d.j} séance(s)</div><b style="color:${d.pc>=80?'green':(d.pc>=75?'#856404':'red')}">${d.pc}%</b></div>`; });
    document.getElementById('contenu-releve-final').innerHTML = html + '</div>';
}

function getCodeFromSearch() {
    const input = document.getElementById('recherche-nom');
    let code = input.dataset.code;
    if (!code) {
        const val = input.value.trim().toLowerCase();
        const etu = getEtudiantsFiltres().find(e => (e.nom + ' ' + e.prenom).toLowerCase().includes(val));
        if (etu) code = etu.code;
    }
    input.value = ''; input.dataset.code = '';
    return code;
}

function rechercherParticipant() {
    const c = getCodeFromSearch(); if (!c) return alert('Introuvable');
    if (currentMode === 'cote') genererReleveCote(c); else genererReleve(c);
    document.getElementById('releve-final').classList.add('hidden');
    document.getElementById('releve-individuel').classList.remove('hidden');
    document.getElementById('cote-rapport').style.display = 'flex';
}
function rechercherReleveFinal() {
    const c = getCodeFromSearch(); if (!c) return alert('Introuvable');
    genererReleveFinal(c);
    document.getElementById('releve-individuel').classList.add('hidden');
    document.getElementById('releve-final').classList.remove('hidden');
    document.getElementById('cote-rapport').style.display = 'flex';
}

function afficherSuggestions() {
    const val = document.getElementById('recherche-nom').value.trim().toLowerCase();
    const box = document.getElementById('suggestions');
    if (val.length < 1) return box.classList.add('hidden');
    const res = getEtudiantsFiltres().filter(e => (e.nom + ' ' + e.prenom).toLowerCase().includes(val));
    box.innerHTML = res.map(e => `<div class="suggestion-item" onclick="selectionnerSuggestion('${e.code}')"><span>${e.nom.toUpperCase()} ${e.prenom}</span></div>`).join('');
    box.classList.remove('hidden');
}
function selectionnerSuggestion(code) {
    const etu = etudiants.find(e => e.code === code);
    document.getElementById('recherche-nom').value = etu.nom + ' ' + etu.prenom;
    document.getElementById('recherche-nom').dataset.code = code;
    document.getElementById('suggestions').classList.add('hidden');
}
document.addEventListener('click', e => {
    if (!e.target.closest('.search-container')) {
        document.getElementById('suggestions').classList.add('hidden');
        document.getElementById('suggestions-cote').classList.add('hidden');
    }
});
function fermerReleve() { document.getElementById('releve-individuel').classList.add('hidden'); if (document.getElementById('releve-final').classList.contains('hidden')) document.getElementById('cote-rapport').style.display = 'none'; }
function fermerReleveFinal() { document.getElementById('releve-final').classList.add('hidden'); if (document.getElementById('releve-individuel').classList.contains('hidden')) document.getElementById('cote-rapport').style.display = 'none'; }

async function toggleListeEtudiants() {
    document.getElementById('liste-etudiants-suppr').classList.toggle('hidden');
    afficherListeEtudiants();
}
function afficherListeEtudiants() {
    const filtre = document.getElementById('filtre-suppr').value.trim().toLowerCase();
    let etudiantsFiltres = getEtudiantsFiltres();
    if (filtre) etudiantsFiltres = etudiantsFiltres.filter(e => (e.nom + ' ' + e.prenom).toLowerCase().includes(filtre));
    document.getElementById('contenu-liste-etudiants').innerHTML = etudiantsFiltres.map(e =>
        `<div style="display:flex;justify-content:space-between;border-bottom:1px solid #eee;padding:5px;align-items:center;">
            <div><b>${e.nom.toUpperCase()} ${e.prenom}</b><br><span style="font-size:11px;color:#888;">${e.session_inscription||''}</span></div>
            <button type="button" style="background:none;border:none;color:red;cursor:pointer;width:auto;" onclick="supprimerEtudiant('${e.code}')">🗑</button>
        </div>`
    ).join('');
}
async function supprimerEtudiant(code) {
    if (!confirm('Supprimer ce participant ?')) return;
    await api('deleteEtudiant', 'POST', { code });
    etudiants = etudiants.filter(e => e.code !== code);
    for (let s in historique) historique[s] = historique[s].filter(p => p.code !== code);
    afficherListeEtudiants();
}

// =========== VUE GLOBALE EXCEL ===========
function getCouleurPourcentage(pct) {
    if (pct >= 80) return 'background-color: #d4edda; color: #155724;';
    if (pct >= 75) return 'background-color: #fff3cd; color: #856404;';
    return 'background-color: #f8d7da; color: #721c24;';
}
function ouvrirVueGlobale() { if (currentMode === 'cote') ouvrirVueGlobaleCote(); else ouvrirVueGlobalePresence(); }

function ouvrirVueGlobalePresence() {
    const container = document.getElementById('table-excel-container');
    let html = `<table class="excel-table">`;
    let structure = [];
    const couleurGrille = '#b4c6e7';
    let totalDatesGlobalCount = 0;
    const activePromo = (currentMode === 'affermissement') ? promoActive : '';

    sessions.forEach(s => {
        let lpAll = historique[s] || [];
        let lp    = (currentMode === 'affermissement' && activePromo)
            ? lpAll.filter(p => !p.promo || p.promo === activePromo)
            : lpAll;
        let dates = [...new Set(lp.map(x => x.date))].sort((a,b) => { let [ja,ma,aa]=a.split('/'); let [jb,mb,ab]=b.split('/'); return new Date(aa,ma-1,ja) - new Date(ab,mb-1,jb); });
        structure.push({ session: s, dates, lp, color: couleurGrille });
        totalDatesGlobalCount += dates.length;
    });

    html += `<tr class="excel-header-row1"><th rowspan="2" class="col-prenom">PRENOMS</th><th rowspan="2" class="col-nom">NOMS</th>`;
    structure.forEach(st => { html += `<th colspan="${st.dates.length+2}" style="background:${st.color}; font-size:13px; color:#000;">${st.session.toUpperCase()}</th>`; });
    html += `<th rowspan="2" style="background:#ffc107; font-size:13px; color:#000;">% GLOBAL</th></tr><tr>`;
    structure.forEach(st => {
        st.dates.forEach(d => {
            let parts = d.split('/');
            let mois = ['janv','févr','mars','avr','mai','juin','juil','août','sept','oct','nov','déc'];
            html += `<th style="background:${st.color}; font-size:10px; color:#000;">${parts[0]}-${mois[parseInt(parts[1])-1]}</th>`;
        });
        html += `<th style="background:${st.color}; font-size:10px; color:#000;">TOT</th><th style="background:${st.color}; font-size:10px; color:#000;">%</th>`;
    });
    html += `</tr>`;

    let tousEtudiants = [...getEtudiantsFiltres()].sort((a,b) => a.prenom.localeCompare(b.prenom));
    tousEtudiants.forEach(etu => {
        html += `<tr><td class="col-prenom" style="background:#fff;">${etu.prenom.toUpperCase()}</td><td class="col-nom" style="background:#fff;">${etu.nom.toUpperCase()} ${etu.postnom||''}</td>`;
        let totalPresencesGlobal = 0;
        structure.forEach(st => {
            let totalP = 0;
            st.dates.forEach(d => {
                if (st.lp.find(p => p.code === etu.code && p.date === d)) { html += `<td style="background:${st.color};">1</td>`; totalP++; totalPresencesGlobal++; }
                else { html += `<td></td>`; }
            });
            let pct = st.dates.length > 0 ? Math.round((totalP / st.dates.length) * 100) : 0;
            html += `<td class="excel-total">${totalP>0?totalP:''}</td><td class="excel-total" style="${getCouleurPourcentage(pct)}">${pct}%</td>`;
        });
        let pctGlobal = totalDatesGlobalCount > 0 ? Math.round((totalPresencesGlobal / totalDatesGlobalCount) * 100) : 0;
        html += `<td class="excel-total" style="${getCouleurPourcentage(pctGlobal)}; font-size:14px;"><b>${pctGlobal}%</b></td></tr>`;
    });
    container.innerHTML = html + `</table>`;
    document.getElementById('modal-vue-globale').style.display = 'flex';
}

function ouvrirVueGlobaleCote() {
    const container = document.getElementById('table-excel-container');
    let html = `<table class="excel-table">`;
    const couleurGrille = '#b4c6e7';
    let totalSousDossiersGlobalCount = 0;

    html += `<tr class="excel-header-row1"><th rowspan="2" class="col-prenom">PRENOMS</th><th rowspan="2" class="col-nom">NOMS</th>`;
    sessionsCotes.forEach(st => {
        let colspan = (st.sous && st.sous.length > 0) ? st.sous.length + 1 : 2;
        html += `<th colspan="${colspan}" style="background:${couleurGrille}; font-size:13px; color:#000;">${st.nom.toUpperCase()}</th>`;
        if (st.sous && st.sous.length > 0) totalSousDossiersGlobalCount += st.sous.length;
    });
    html += `<th rowspan="2" style="background:#ffc107; font-size:13px; color:#000;">% GLOBAL</th></tr><tr>`;
    sessionsCotes.forEach(st => {
        if (!st.sous || st.sous.length === 0) { html += `<th style="background:${couleurGrille};">-</th><th style="background:${couleurGrille}; font-size:10px; color:#000;">%</th>`; }
        else { st.sous.forEach(sd => { html += `<th style="background:${couleurGrille}; font-size:10px; color:#000;">${sd}</th>`; }); html += `<th style="background:${couleurGrille}; font-size:10px; color:#000;">%</th>`; }
    });
    html += `</tr>`;

    let tousEtudiants = [...getEtudiantsFiltres()].sort((a,b) => a.prenom.localeCompare(b.prenom));
    tousEtudiants.forEach(etu => {
        html += `<tr><td class="col-prenom" style="background:#fff;">${etu.prenom.toUpperCase()}</td><td class="col-nom" style="background:#fff;">${etu.nom.toUpperCase()} ${etu.postnom||''}</td>`;
        let totalGradesGlobal = 0;
        sessionsCotes.forEach(st => {
            if (!st.sous || st.sous.length === 0) { html += `<td></td><td class="excel-total" style="${getCouleurPourcentage(0)}">0%</td>`; }
            else {
                let gradesCount = 0;
                st.sous.forEach(sd => {
                    let coteVal = '';
                    if (cotesData[st.nom] && cotesData[st.nom][sd]) {
                        let cObj = cotesData[st.nom][sd].find(c => c.code === etu.code);
                        if (cObj && cObj.cote) { coteVal = cObj.cote; gradesCount++; totalGradesGlobal++; }
                    }
                    html += `<td><b>${coteVal}</b></td>`;
                });
                let pct = Math.round((gradesCount / st.sous.length) * 100);
                html += `<td class="excel-total" style="${getCouleurPourcentage(pct)}"><b>${pct}%</b></td>`;
            }
        });
        let pctGlobal = totalSousDossiersGlobalCount > 0 ? Math.round((totalGradesGlobal / totalSousDossiersGlobalCount) * 100) : 0;
        html += `<td class="excel-total" style="${getCouleurPourcentage(pctGlobal)}; font-size:14px;"><b>${pctGlobal}%</b></td></tr>`;
    });
    container.innerHTML = html + `</table>`;
    document.getElementById('modal-vue-globale').style.display = 'flex';
}

function fermerVueGlobale() { document.getElementById('modal-vue-globale').style.display = 'none'; }

function telechargerPDF(elementId, nomFichier) {
    const el = document.getElementById(elementId);
    const btns = document.querySelectorAll('.btn-pdf, .close-report-btn, .btn-close-globale, .btn-save-edit');
    btns.forEach(b => b.style.display = 'none');
    html2canvas(el, { scale: 2, useCORS: true, backgroundColor: '#ffffff' }).then(canvas => {
        btns.forEach(b => b.style.display = '');
        const { jsPDF } = window.jspdf;
        const imgW = canvas.width; const imgH = canvas.height;
        const orientation = imgW > imgH ? 'l' : 'p';
        const pdf = new jsPDF(orientation, 'mm', 'a4');
        const pageW = pdf.internal.pageSize.getWidth() - 10;
        const pageH = pdf.internal.pageSize.getHeight() - 10;
        const ratio = Math.min(pageW / imgW, pageH / imgH);
        pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 5, 5, imgW*ratio, imgH*ratio);
        pdf.save(nomFichier + '.pdf');
    }).catch(() => { btns.forEach(b => b.style.display = ''); alert('Erreur PDF'); });
}