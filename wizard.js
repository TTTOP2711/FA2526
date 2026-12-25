// ==================== ASSISTENT: NEUEN EINTRAG ERFASSEN (Phase 5) ====================
// Mehrstufiges Formular für Werkstatt, Park und Strecke. Der Entwurf wird laufend im Browser gespeichert (localStorage).
// Zum Schluss geht ein Vorschlag an die Datenbank ("suggestions"), den der Admin prüft und veröffentlicht.

const DRAFT_KEY = 'mtb_draft';
const MAX_PHOTOS = 6;
const EMAIL_RE = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;

const WIZARD_STEPS = {
    shop:  ['basics', 'info', 'contact', 'photos', 'review'],
    park:  ['basics', 'info', 'contact', 'photos', 'trails', 'review'],
    trail: ['draw', 'basics', 'pois', 'photos', 'review']
};
const STEP_TITLES = {
    draw: 'Strecke zeichnen', basics: 'Grunddaten', info: 'Infos', contact: 'Kontakt',
    photos: 'Fotos', trails: 'Strecken & Punkte', pois: 'Punkte auf der Strecke', review: 'Überblick'
};

// ---------- Hilfsfunktionen ----------
function wz(id) { return document.getElementById(id); }
function wval(id) { const el = wz(id); return el ? String(el.value || '').trim() : ''; }
function wizardIsOpen() { return wz('wizard').classList.contains('open'); }
function currentStepId() { return WIZARD_STEPS[draft.type][draft.step]; }
function mainPhotos() { return draft.type === 'trail' ? draft.trails[0].photos : draft.place.photos; }
function difficultyOptions() { return Object.keys(DIFFICULTY_NAMES).map(k => [k, DIFFICULTY_EMOJI[k] + ' ' + DIFFICULTY_NAMES[k]]); }
function composeAddress(a) { return [a.street, [a.postcode, a.city].filter(Boolean).join(' '), a.country].filter(Boolean).join(', '); }
function normalizeWebsite(w) { return !w ? '' : (/^https?:\/\//i.test(w) ? w : 'https://' + w); }
function friendlyError(e) { return e && e.code === 'permission-denied' ? 'Keine Berechtigung (Firestore-Regeln prüfen).' : (e && e.message) || String(e); }

// ---------- Entwurf ----------
function newDraft(type, ll) {
    const d = {
        type: type, step: 0, lat: ll.lat, lng: ll.lng, createdAt: new Date().toISOString(), targetPlaceId: '',
        place: {
            parkType: 'trailpark', name: '', description: '', address: emptyAddress(),
            contact: { operator: '', phone: '', email: '', website: '' },
            openingHours: emptyInfoBlock(), fees: emptyInfoBlock(), other: emptyInfoBlock(), photos: []
        },
        trails: [], pois: []
    };
    if (type === 'trail') d.trails.push({ name: '', difficulty: 'medium', trailType: 'other', description: '', points: [[ll.lat, ll.lng]], photos: [] });
    return d;
}

function saveDraft() { if (draft) lsSet(DRAFT_KEY, JSON.stringify(draft)); }
function clearDraft() { lsRemove(DRAFT_KEY); }

function loadDraft() {
    const raw = lsGet(DRAFT_KEY);
    if (!raw) return null;
    try {
        const d = JSON.parse(raw);
        return d && WIZARD_STEPS[d.type] && d.place && Array.isArray(d.trails) && Array.isArray(d.pois) && (d.type !== 'trail' || d.trails[0]) ? d : null;
    } catch (e) { return null; }
}

function draftTitle(d) {
    const main = d.type === 'trail' ? d.trails[0] : d.place;
    return main && main.name ? main.name : '(ohne Namen)';
}

function draftIsEmpty() {
    if (!draft) return true;
    const main = draft.type === 'trail' ? draft.trails[0] : draft.place;
    const hasContent = main.name || main.description || main.photos.length ||
        (draft.type === 'trail' ? main.points.length > 1 : (draft.trails.length || draft.pois.length));
    return !hasContent;
}

// ---------- Öffnen, Schließen, Pausieren (zum Zeichnen verschwindet der Assistent kurz) ----------
function openWizardUi() {
    closePanel();
    wz('wizard').classList.add('open');
}

function startWizard(type, ll) {
    draft = newDraft(type, ll);
    wizardSub = null;
    saveDraft();
    openWizardUi();
    renderWizard();
    if (type === 'trail') startTrailDraw();
    else fillAddress(false);
}

function resumeWizard() {
    const d = loadDraft();
    if (!d) { showToast('Kein Entwurf vorhanden.'); return; }
    draft = d;
    wizardSub = null;
    draft.step = Math.min(Math.max(draft.step | 0, 0), WIZARD_STEPS[draft.type].length - 1);
    openWizardUi();
    renderWizard();
}

function closeWizard() {
    if (!wizardIsOpen()) return;
    if (!wizardSub) collectStep();
    wizardSub = null;
    if (draftIsEmpty()) clearDraft();
    else { saveDraft(); showToast('📝 Entwurf gespeichert. Du findest ihn unter ➕.', 4000); }
    wz('wizard').classList.remove('open');
}

function wizardPause() { wz('wizard').classList.remove('open'); }
function wizardResume() { wz('wizard').classList.add('open'); renderWizard(true); }

// ---------- Formularfelder ----------
function fText(id, label, value, o) {
    o = o || {};
    return `<div class="wf-group">${label ? `<label for="${id}">${label}${o.required ? ' <span class="req">*</span>' : ''}</label>` : ''}` +
        `<input type="${o.type || 'text'}" id="${id}" value="${escapeHtml(value || '')}" maxlength="${o.max || 200}" placeholder="${escapeHtml(o.placeholder || '')}" autocomplete="off"></div>`;
}

function fArea(id, label, value, o) {
    o = o || {};
    return `<div class="wf-group">${label ? `<label for="${id}">${label}</label>` : ''}` +
        `<textarea id="${id}" rows="${o.rows || 3}" maxlength="${o.max || 2000}" placeholder="${escapeHtml(o.placeholder || '')}">${escapeHtml(value || '')}</textarea></div>`;
}

function fSelect(id, label, value, options) {
    return `<div class="wf-group"><label for="${id}">${label}</label><select id="${id}">` +
        options.map(o => `<option value="${escapeHtml(o[0])}"${o[0] === value ? ' selected' : ''}>${escapeHtml(o[1])}</option>`).join('') + `</select></div>`;
}

function fChips(attr, label, current, options, required) {
    return `<div class="wf-group"><label>${label}${required ? ' <span class="req">*</span>' : ''}</label><div class="chip-row">` +
        options.map(o => `<button type="button" class="chip${o[0] === current ? ' active' : ''}" data-${attr}="${escapeHtml(o[0])}">${escapeHtml(o[1])}</button>`).join('') + `</div></div>`;
}

function photoGridHtml(photos, removeAct) {
    return `<div class="photo-grid">` + photos.map((p, i) =>
        `<div class="photo-thumb"><img src="${escapeHtml(photoUrl(p, 240))}" alt="Foto ${i + 1}">` +
        (removeAct ? `<button type="button" data-act="${removeAct}" data-index="${i}" aria-label="Foto entfernen">✕</button>` : '') + `</div>`).join('') + `</div>`;
}

// ---------- Schritte ----------
function renderDrawStep() {
    const t = draft.trails[0], n = t.points.length;
    return `<p class="wf-hint">Zeichne die Strecke auf der Karte: Setze Punkte entlang des Weges, vom Start bis zum Ziel.</p>` +
        `<div class="draw-summary">${n >= 2 ? `✅ ${n} Punkte · ${formatLength(pathLengthMeters(t.points))}` : (n === 1 ? 'Startpunkt gesetzt' : 'Noch nichts gezeichnet')}</div>` +
        `<button type="button" class="btn btn-primary" data-act="draw">✏️ ${n >= 2 ? 'Weiter zeichnen oder ändern' : 'Strecke zeichnen'}</button>`;
}

function addressBlockHtml(a) {
    return `<div class="wf-group"><label>Adresse (optional)</label>` +
        `<button type="button" class="chip" data-act="geocode">📍 Aus dem Standort ermitteln</button>` +
        `<div class="wf-row2">${fText('wf-street', '', a.street, { placeholder: 'Straße + Nr.' })}${fText('wf-postcode', '', a.postcode, { placeholder: 'PLZ', max: 12 })}</div>` +
        `<div class="wf-row2">${fText('wf-city', '', a.city, { placeholder: 'Ort' })}${fText('wf-country', '', a.country, { placeholder: 'Land' })}</div></div>`;
}

const PARK_SEARCH_RADIUS_M = 20000;   // Parks werden nur im Umkreis von 20 km um den Start der Strecke angeboten

// Parks im Umkreis, die zur Suche passen (Name oder Ort), nach Entfernung sortiert
function nearbyParks(query) {
    const start = draft.trails[0].points[0];
    const q = (query || '').trim().toLowerCase();
    return publishedList(modelData.places)
        .filter(p => p.kind === 'park' && Number.isFinite(p.lat) && Number.isFinite(p.lng))
        .map(p => ({ p: p, d: distanceMeters(start, [p.lat, p.lng]) }))
        .filter(x => x.d <= PARK_SEARCH_RADIUS_M &&
            (!q || (x.p.name || '').toLowerCase().includes(q) || ((x.p.address && x.p.address.city) || '').toLowerCase().includes(q)))
        .sort((a, b) => a.d - b.d);
}

function parkResultsHtml(query) {
    const found = nearbyParks(query);
    if (!found.length) return `<p class="wf-empty">${query ? 'Keine Treffer' : 'Kein Park'} im Umkreis von 20 km.</p>`;
    return found.slice(0, 6).map(x => {
        const city = x.p.address && x.p.address.city ? escapeHtml(x.p.address.city) + ' · ' : '';
        return `<button type="button" class="row-btn" data-act="park-pick" data-id="${escapeHtml(x.p.id)}">` +
            `<span class="row-icon">${placeStyle(x.p).icon}</span>` +
            `<span class="row-text"><strong>${escapeHtml(x.p.name)}</strong><small>${city}${formatLength(x.d)} entfernt</small></span></button>`;
    }).join('') + (found.length > 6 ? `<p class="wf-empty">… und ${found.length - 6} weitere. Tippe einen Namen, um zu suchen.</p>` : '');
}

function parkPickerHtml() {
    const label = 'Gehört die Strecke zu einem Park? <span class="wf-opt">(optional)</span>';
    const chosen = draft.targetPlaceId ? findItem('place', draft.targetPlaceId) : null;
    if (chosen) {
        return `<div class="wf-group"><label>${label}</label><div class="park-chosen"><span>${placeStyle(chosen).icon} <strong>${escapeHtml(chosen.name)}</strong></span>` +
            `<button type="button" data-act="park-clear">✕ Park entfernen</button></div></div>`;
    }
    if (!nearbyParks('').length) {
        return `<div class="wf-group"><label>${label}</label><p class="wf-hint">Im Umkreis von 20 km ist noch kein Park eingetragen. Die Strecke wird als freistehende Strecke angelegt.</p></div>`;
    }
    return `<div class="wf-group"><label for="wf-parkSearch">${label}</label>` +
        `<input type="search" id="wf-parkSearch" placeholder="Park suchen (Name oder Ort) …" autocomplete="off" maxlength="60">` +
        `<div class="park-results" id="wf-parkResults">${parkResultsHtml('')}</div>` +
        `<p class="wf-hint">Ohne Auswahl bleibt die Strecke freistehend. Es werden nur Parks im Umkreis von 20 km gezeigt.</p></div>`;
}

function updateParkResults(query) {
    const box = wz('wf-parkResults');
    if (box) box.innerHTML = parkResultsHtml(query);
}

function pickPark(id) {
    if (!nearbyParks('').some(x => x.p.id === id)) return;   // nur Parks aus der Umkreis-Suche
    collectStep();                                           // bereits Getipptes nicht verlieren
    draft.targetPlaceId = id;
    saveDraft();
    renderWizard(true);
}

function renderBasicsStep() {
    if (draft.type === 'trail') {
        const t = draft.trails[0];
        return fText('wf-name', 'Name der Strecke', t.name, { required: true, max: 120, placeholder: 'z. B. Flow Trail Waldweg' }) +
            fChips('difficulty', 'Schwierigkeit', t.difficulty, difficultyOptions(), true) +
            fSelect('wf-trailType', 'Art', t.trailType, Object.keys(trailKinds).map(k => [k, trailKinds[k]])) +
            fArea('wf-description', 'Beschreibung', t.description, { placeholder: 'Untergrund, Highlights, schwierige Stellen …' }) +
            parkPickerHtml();
    }
    const p = draft.place, isPark = draft.type === 'park';
    return (isPark ? fChips('park-type', 'Art des Parks', p.parkType, Object.keys(parkTypes).map(k => [k, parkTypes[k].icon + ' ' + parkTypes[k].name]), true) : '') +
        fText('wf-name', isPark ? 'Name des Parks' : 'Name der Werkstatt', p.name, { required: true, max: 120, placeholder: isPark ? 'z. B. Bikepark Waldblick' : 'z. B. Radwerkstatt Süd' }) +
        fArea('wf-description', 'Beschreibung', p.description, { placeholder: isPark ? 'Was macht den Park aus?' : 'Was bietet die Werkstatt?' }) +
        addressBlockHtml(p.address);
}

function infoEditHtml(key, icon, title, placeholder) {
    const b = draft.place[key];
    return `<div class="info-edit"><h4>${icon} ${title}</h4>` + fArea(`wf-${key}-text`, '', b.text, { placeholder: placeholder, rows: 3 }) +
        (b.photo
            ? `<div class="photo-grid">` + `<div class="photo-thumb"><img src="${escapeHtml(photoUrl(b.photo, 240))}" alt=""><button type="button" data-act="info-photo-remove" data-key="${key}" aria-label="Foto entfernen">✕</button></div></div>`
            : `<label class="photo-add"><input type="file" accept="image/*" data-upload="info" data-key="${key}" hidden>📷 Foto hinzufügen (optional)</label>`) + `</div>`;
}

function renderInfoStep() {
    const isPark = draft.type === 'park';
    return `<p class="wf-hint">Alles hier ist optional. Ein Foto vom Aushang hilft oft mehr als viel Text.</p>` +
        infoEditHtml('openingHours', '🕒', 'Öffnungszeiten', 'z. B. Mo–Fr 9–17 Uhr, Sa/So 9–18 Uhr') +
        infoEditHtml('fees', '🎟️', isPark ? 'Pässe & Gebühren' : 'Preise & Gebühren', isPark ? 'z. B. Tageskarte 25 €, Saisonkarte …' : 'z. B. Preise für Service und Reparatur') +
        infoEditHtml('other', 'ℹ️', isPark ? 'Sonstiges vor Ort' : 'Leistungen & Sonstiges', isPark ? 'z. B. Waschplatz, Kiosk, Leihräder …' : 'z. B. Ersatzteile, Leihräder, E-Bike-Service …');
}

function renderContactStep() {
    const c = draft.place.contact;
    return `<p class="wf-hint">Alles hier ist optional.</p>` +
        fText('wf-operator', draft.type === 'park' ? 'Betreiber' : 'Inhaber / Firma', c.operator, { max: 120 }) +
        fText('wf-phone', 'Telefon', c.phone, { type: 'tel', max: 40 }) +
        fText('wf-email', 'E-Mail', c.email, { type: 'email', max: 120 }) +
        fText('wf-website', 'Website', c.website, { type: 'url', max: 200, placeholder: 'https://…' });
}

function renderPhotosStep() {
    const photos = mainPhotos();
    return `<p class="wf-hint">Bis zu ${MAX_PHOTOS} Fotos. Sie werden verkleinert hochgeladen, Ortsdaten im Foto werden dabei entfernt.</p>` +
        (photos.length ? photoGridHtml(photos, 'photo-remove') : '') +
        (photos.length < MAX_PHOTOS
            ? `<label class="photo-add"><input type="file" accept="image/*" multiple data-upload="photos" hidden>📷 Fotos hinzufügen</label>`
            : '') +
        (isCloudinaryConfigured() ? '' : `<p class="wf-hint">⚠️ Foto-Upload ist noch nicht eingerichtet.</p>`);
}

function poiRowsEdit() {
    return draft.pois.length
        ? draft.pois.map((o, i) => {
            const k = lookup(poiKinds, o.kind, poiKinds.highlight);
            return `<div class="wf-row"><span>${k.icon} <strong>${escapeHtml(o.name)}</strong><small>${k.name}</small></span><button type="button" data-act="poi-del" data-index="${i}" aria-label="Punkt entfernen">🗑️ Entfernen</button></div>`;
        }).join('')
        : `<p class="wf-empty">Noch keine Punkte.</p>`;
}

function renderSubForm() {
    const d = wizardSub.data;
    if (wizardSub.mode === 'trail') {
        return `<h4 class="wf-h">Neue Strecke</h4><div class="draw-summary">✅ ${d.points.length} Punkte · ${formatLength(pathLengthMeters(d.points))}</div>` +
            fText('wf-sub-name', 'Name der Strecke', d.name, { required: true, max: 120 }) +
            fChips('sub-difficulty', 'Schwierigkeit', d.difficulty, difficultyOptions(), true) +
            fSelect('wf-sub-trailType', 'Art', d.trailType, Object.keys(trailKinds).map(k => [k, trailKinds[k]])) +
            fArea('wf-sub-description', 'Beschreibung', d.description, { rows: 2 }) +
            `<div class="wf-actions"><button type="button" class="btn btn-cancel" data-act="sub-cancel">Abbrechen</button><button type="button" class="btn btn-primary" data-act="sub-save">Strecke speichern</button></div>`;
    }
    const parentOptions = draft.type === 'trail' ? '' : fSelect('wf-sub-parent', 'Gehört zu', d.parent,
        [['place', 'Park (allgemein)']].concat(draft.trails.map((t, i) => ['trail:' + i, 'Strecke: ' + t.name])));
    return `<h4 class="wf-h">Neuer Punkt</h4><p class="wf-hint">📍 ${d.lat.toFixed(5)}, ${d.lng.toFixed(5)}</p>` +
        fSelect('wf-sub-kind', 'Art des Punktes', d.kind, Object.keys(poiKinds).map(k => [k, poiKinds[k].icon + ' ' + poiKinds[k].name])) +
        fText('wf-sub-name', 'Name', d.name, { required: true, max: 120, placeholder: 'z. B. Parkplatz Süd' }) +
        fArea('wf-sub-description', 'Beschreibung', d.description, { rows: 2 }) + parentOptions +
        `<div class="wf-actions"><button type="button" class="btn btn-cancel" data-act="sub-cancel">Abbrechen</button><button type="button" class="btn btn-primary" data-act="sub-save">Punkt speichern</button></div>`;
}

function renderTrailsStep() {
    if (wizardSub) return renderSubForm();
    const rows = draft.trails.length
        ? draft.trails.map((t, i) => `<div class="wf-row"><span>${DIFFICULTY_EMOJI[t.difficulty] || ''} <strong>${escapeHtml(t.name)}</strong><small>${formatLength(pathLengthMeters(t.points))}</small></span>` +
            `<button type="button" data-act="trail-del" data-index="${i}" aria-label="Strecke entfernen">🗑️ Entfernen</button></div>`).join('')
        : `<p class="wf-empty">Noch keine Strecken.</p>`;
    return `<p class="wf-hint">Optional: Zeichne Strecken dieses Parks und setze wichtige Punkte. Das geht auch später.</p>` +
        `<h4 class="wf-h">Strecken (${draft.trails.length})</h4>${rows}` +
        `<button type="button" class="btn btn-secondary" data-act="trail-add">✏️ Strecke zeichnen</button>` +
        `<h4 class="wf-h">Punkte (${draft.pois.length})</h4>${poiRowsEdit()}` +
        `<button type="button" class="btn btn-secondary" data-act="poi-add">📍 Punkt setzen</button>`;
}

function renderPoisStep() {
    if (wizardSub) return renderSubForm();
    return `<p class="wf-hint">Optional: Parkplatz, Aussichtspunkt, Gefahrenstelle oder Highlight entlang der Strecke.</p>` +
        `<h4 class="wf-h">Punkte (${draft.pois.length})</h4>${poiRowsEdit()}` +
        `<button type="button" class="btn btn-secondary" data-act="poi-add">📍 Punkt setzen</button>`;
}

function renderReviewStep() {
    const t = draft.type, e = escapeHtml;
    const main = t === 'trail' ? draft.trails[0] : draft.place;
    let h = `<div class="review"><h3>${ADD_TYPES[t].icon} ${e(main.name)}</h3>`;
    if (t === 'park') h += `<p>${e(parkTypes[draft.place.parkType].icon + ' ' + parkTypes[draft.place.parkType].name)}</p>`;
    if (t === 'trail') h += `<p>${difficultyBadge(main.difficulty)} ${e(lookup(trailKinds, main.trailType, ''))} · ${formatLength(pathLengthMeters(main.points))}</p>`;
    if (t !== 'trail' && draft.place.address.full) h += `<p>📍 ${e(draft.place.address.full)}</p>`;
    if (main.description) h += `<p class="review-text">${nl2br(main.description.slice(0, 300))}${main.description.length > 300 ? ' …' : ''}</p>`;
    const facts = [];
    if (t !== 'trail') ['openingHours', 'fees', 'other'].forEach(k => { if (draft.place[k].text || draft.place[k].photo) facts.push(({ openingHours: 'Öffnungszeiten', fees: 'Gebühren', other: 'Sonstiges' })[k]); });
    if (main.photos.length) facts.push(`${main.photos.length} Foto${main.photos.length > 1 ? 's' : ''}`);
    if (t === 'park' && draft.trails.length) facts.push(`${draft.trails.length} Strecke${draft.trails.length > 1 ? 'n' : ''}`);
    if (draft.pois.length) facts.push(`${draft.pois.length} Punkt${draft.pois.length > 1 ? 'e' : ''}`);
    if (facts.length) h += `<p class="review-facts">${facts.map(f => `<span>${e(f)}</span>`).join('')}</p>`;
    if (main.photos.length) h += photoGridHtml(main.photos.slice(0, 3), '');
    h += `<p class="wf-hint">Dein Vorschlag wird vom Admin geprüft, bevor er auf der Karte erscheint.</p></div>`;
    h += `<input type="text" id="wf-hp" class="wf-hp" tabindex="-1" autocomplete="off" aria-hidden="true">`;   // Honeypot: nur Bots füllen es aus
    if (isAdminLoggedIn) h += `<label class="wf-check"><input type="checkbox" id="wf-publish"> ✅ Direkt veröffentlichen (nur Admin)</label>`;
    return h + `<button type="button" class="link-btn" data-act="discard">🗑️ Entwurf verwerfen</button>`;
}

const STEP_RENDERERS = { draw: renderDrawStep, basics: renderBasicsStep, info: renderInfoStep, contact: renderContactStep,
    photos: renderPhotosStep, trails: renderTrailsStep, pois: renderPoisStep, review: renderReviewStep };

function renderWizard(keepScroll) {
    const steps = WIZARD_STEPS[draft.type], id = steps[draft.step], body = wz('wizardBody');
    const scroll = body.scrollTop;
    wz('wizardTitle').textContent = `${ADD_TYPES[draft.type].icon} ${ADD_TYPES[draft.type].name} hinzufügen`;
    wz('wizardStepInfo').textContent = `Schritt ${draft.step + 1} von ${steps.length}: ${STEP_TITLES[id]}`;
    wz('wizardProgressBar').style.width = ((draft.step + 1) / steps.length * 100) + '%';
    body.innerHTML = STEP_RENDERERS[id]();
    wz('wizardBack').style.visibility = draft.step === 0 ? 'hidden' : 'visible';
    wz('wizardNext').textContent = draft.step === steps.length - 1 ? '📨 Absenden' : 'Weiter →';
    body.scrollTop = keepScroll ? scroll : 0;
}

// ---------- Eingaben übernehmen und prüfen ----------
function collectStep() {
    if (!draft || wizardSub) return;
    const id = currentStepId();
    if (id === 'basics') {
        if (!wz('wf-name')) return;
        if (draft.type === 'trail') {
            const t = draft.trails[0];
            t.name = wval('wf-name'); t.trailType = lookup(trailKinds, wval('wf-trailType'), null) ? wval('wf-trailType') : 'other';
            t.description = wval('wf-description');
        } else {
            const p = draft.place;
            p.name = wval('wf-name'); p.description = wval('wf-description');
            p.address = { street: wval('wf-street'), postcode: wval('wf-postcode'), city: wval('wf-city'), country: wval('wf-country') };
            p.address.full = composeAddress(p.address);
        }
    } else if (id === 'info') {
        ['openingHours', 'fees', 'other'].forEach(k => { const el = wz(`wf-${k}-text`); if (el) draft.place[k].text = String(el.value || '').trim(); });
    } else if (id === 'contact' && wz('wf-phone')) {
        draft.place.contact = { operator: wval('wf-operator'), phone: wval('wf-phone'), email: wval('wf-email'), website: normalizeWebsite(wval('wf-website')) };
    }
    saveDraft();
}

function validateStep(id) {
    if (id === 'draw') return draft.trails[0].points.length < 2 ? 'Bitte zeichne die Strecke (mindestens 2 Punkte).' : '';
    if (id === 'basics') {
        const name = draft.type === 'trail' ? draft.trails[0].name : draft.place.name;
        if (name.length < 2) return 'Bitte gib einen Namen ein.';
    }
    if (id === 'contact') {
        const c = draft.place.contact;
        if (c.email && !EMAIL_RE.test(c.email)) return 'Die E-Mail-Adresse sieht nicht richtig aus.';
        if (c.website && !/^https?:\/\/[^\s"'<>]+\.[^\s"'<>]+$/i.test(c.website)) return 'Die Website-Adresse sieht nicht richtig aus.';
    }
    return '';
}

function wizardNext() {
    if (wizardSub) { showToast('Bitte erst speichern oder abbrechen.'); return; }
    collectStep();
    const err = validateStep(currentStepId());
    if (err) { showToast('⚠️ ' + err); return; }
    if (draft.step === WIZARD_STEPS[draft.type].length - 1) { submitWizard(); return; }
    draft.step++;
    saveDraft();
    renderWizard();
}

function wizardBack() {
    if (wizardSub) { wizardSub = null; renderWizard(true); return; }
    collectStep();
    if (draft.step > 0) { draft.step--; saveDraft(); renderWizard(); }
}

// ---------- Klicks im Assistenten ----------
function initWizard() {
    const body = wz('wizardBody');
    body.addEventListener('click', e => {
        const chip = e.target.closest('[data-park-type],[data-difficulty],[data-sub-difficulty]');
        if (chip) { applyChip(chip); return; }
        const btn = e.target.closest('[data-act]');
        if (btn) wizardAction(btn.dataset.act, btn.dataset);
    });
    body.addEventListener('input', e => {
        if (e.target && e.target.id === 'wf-parkSearch') updateParkResults(e.target.value);
    });
    body.addEventListener('change', e => {
        const input = e.target.closest('[data-upload]');
        if (input) handleUpload(input);
    });
}

function applyChip(chip) {
    const d = chip.dataset;
    if (d.parkType && lookup(parkTypes, d.parkType, null)) draft.place.parkType = d.parkType;
    else if (d.difficulty && lookup(DIFFICULTY_NAMES, d.difficulty, null)) draft.trails[0].difficulty = d.difficulty;
    else if (d.subDifficulty && wizardSub && lookup(DIFFICULTY_NAMES, d.subDifficulty, null)) wizardSub.data.difficulty = d.subDifficulty;
    else return;
    Array.from(chip.parentNode.children).forEach(c => c.classList.toggle('active', c === chip));
    saveDraft();
}

function wizardAction(act, data) {
    const idx = Number(data && data.index);
    if (act === 'geocode') fillAddress(true);
    else if (act === 'draw') startTrailDraw();
    else if (act === 'trail-add') addTrailStart();
    else if (act === 'poi-add') addPoiStart();
    else if (act === 'trail-del') deleteTrail(idx);
    else if (act === 'poi-del') { draft.pois.splice(idx, 1); saveDraft(); renderWizard(true); }
    else if (act === 'sub-save') saveSub();
    else if (act === 'sub-cancel') { wizardSub = null; renderWizard(true); }
    else if (act === 'photo-remove') removeMainPhoto(idx);
    else if (act === 'info-photo-remove') removeInfoPhoto(data.key);
    else if (act === 'park-pick') pickPark(data.id);
    else if (act === 'park-clear') { collectStep(); draft.targetPlaceId = ''; saveDraft(); renderWizard(true); }
    else if (act === 'discard') discardDraft();
}

function discardDraft() {
    if (!confirm('Entwurf wirklich verwerfen? Alle Eingaben gehen verloren.')) return;
    mainPhotos().concat(['openingHours', 'fees', 'other'].map(k => draft.place[k].photo).filter(Boolean)).forEach(dropUploaded);
    clearDraft();
    draft = null;
    wizardSub = null;
    wz('wizard').classList.remove('open');
    showToast('Entwurf verworfen.');
}

// ---------- Zeichnen, Strecken und Punkte ----------
function startTrailDraw() {
    const t = draft.trails[0];
    wizardPause();
    startDrawing(t.points, pts => { t.points = pts; saveDraft(); wizardResume(); }, () => wizardResume());
}

function addTrailStart() {
    wizardPause();
    startDrawing([], pts => {
        wizardSub = { mode: 'trail', data: { name: '', difficulty: 'medium', trailType: 'other', description: '', points: pts } };
        wizardResume();
    }, () => wizardResume());
}

function addPoiStart() {
    wizardPause();
    startPickLocation('📍 Tippe auf die Karte, wo der Punkt liegt.', ll => {
        wizardSub = { mode: 'poi', data: { kind: 'parking', name: '', description: '', lat: ll.lat, lng: ll.lng, parent: draft.type === 'trail' ? 'trail:0' : 'place' } };
        wizardResume();
    }, () => wizardResume());
}

function saveSub() {
    const d = wizardSub.data;
    d.name = wval('wf-sub-name');
    d.description = wval('wf-sub-description');
    if (d.name.length < 2) { showToast('⚠️ Bitte gib einen Namen ein.'); return; }
    if (wizardSub.mode === 'trail') {
        d.trailType = lookup(trailKinds, wval('wf-sub-trailType'), null) ? wval('wf-sub-trailType') : 'other';
        draft.trails.push({ name: d.name, difficulty: d.difficulty, trailType: d.trailType, description: d.description, points: d.points, photos: [] });
    } else {
        d.kind = lookup(poiKinds, wval('wf-sub-kind'), null) ? wval('wf-sub-kind') : 'highlight';
        if (wz('wf-sub-parent')) d.parent = wval('wf-sub-parent');
        draft.pois.push({ kind: d.kind, name: d.name, description: d.description, lat: d.lat, lng: d.lng, parent: d.parent });
    }
    wizardSub = null;
    saveDraft();
    renderWizard(true);
}

function deleteTrail(i) {
    if (!(i >= 0 && i < draft.trails.length)) return;
    draft.trails.splice(i, 1);
    // Punkte dieser Strecke gehören dann zum Park, die Nummern der folgenden Strecken rücken auf
    draft.pois.forEach(o => {
        const m = /^trail:(\d+)$/.exec(o.parent);
        if (!m) return;
        const n = Number(m[1]);
        o.parent = n === i ? 'place' : (n > i ? 'trail:' + (n - 1) : o.parent);
    });
    saveDraft();
    renderWizard(true);
}

// ---------- Adresse aus dem Standort ----------
async function fillAddress(overwrite) {
    if (!draft || draft.type === 'trail') return;
    const type = draft.type;
    collectStep();
    let a = null;
    try {
        const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${draft.lat}&lon=${draft.lng}&zoom=18&addressdetails=1&accept-language=de`);
        const addr = (await res.json()).address || {};
        a = { street: [addr.road, addr.house_number].filter(Boolean).join(' '), postcode: addr.postcode || '', city: addr.city || addr.town || addr.village || addr.municipality || '', country: addr.country || '' };
    } catch (e) { /* offline oder gesperrt */ }
    if (!draft || draft.type !== type) return;   // Assistent wurde inzwischen geschlossen
    if (!a) { if (overwrite) showToast('Adresse konnte nicht ermittelt werden. Bitte von Hand eintragen.'); return; }
    const cur = draft.place.address;
    Object.keys(a).forEach(k => { if (overwrite || !cur[k]) cur[k] = a[k]; });
    cur.full = composeAddress(cur);
    saveDraft();
    if (wizardIsOpen() && !wizardSub && currentStepId() === 'basics') renderWizard(true);
}

// ---------- Fotos ----------
function dropUploaded(ph) {
    if (ph && uploadTokens[ph.publicId]) {
        deletePhotoByToken(uploadTokens[ph.publicId]).catch(() => {});   // klappt nur in den ersten 10 Minuten
        delete uploadTokens[ph.publicId];
    }
}

function removeMainPhoto(i) {
    const removed = mainPhotos().splice(i, 1)[0];
    dropUploaded(removed);
    saveDraft();
    renderWizard(true);
}

function removeInfoPhoto(key) {
    if (!lookup({ openingHours: 1, fees: 1, other: 1 }, key, 0)) return;
    dropUploaded(draft.place[key].photo);
    draft.place[key].photo = null;
    collectStep();
    saveDraft();
    renderWizard(true);
}

async function handleUpload(input) {
    const files = Array.from(input.files || []);
    const mode = input.dataset.upload, key = input.dataset.key;
    input.value = '';
    if (!files.length) return;
    if (!isCloudinaryConfigured()) { showToast('Foto-Upload ist noch nicht eingerichtet.'); return; }
    collectStep();   // Texte nicht verlieren
    showToast(`📤 Lade ${files.length} Foto${files.length > 1 ? 's' : ''} hoch …`, 20000);
    let failed = '';
    for (const file of files) {
        if (mode === 'photos' && mainPhotos().length >= MAX_PHOTOS) { failed = `Maximal ${MAX_PHOTOS} Fotos.`; break; }
        try {
            const up = await uploadPhoto(file);
            const photo = { url: up.url, publicId: up.publicId, width: up.width, height: up.height };
            if (up.deleteToken) uploadTokens[up.publicId] = up.deleteToken;
            if (mode === 'photos') mainPhotos().push(photo);
            else if (lookup({ openingHours: 1, fees: 1, other: 1 }, key, 0)) draft.place[key].photo = photo;
        } catch (e) { failed = e.message; }
    }
    saveDraft();
    renderWizard(true);
    showToast(failed ? '⚠️ ' + failed : '✅ Foto hochgeladen.');
}

// ---------- Absenden ----------
function buildSuggestion() {
    const t = draft.type, p = draft.place;
    const info = b => ({ text: b.text, photo: b.photo });
    const payload = {
        trails: draft.trails.map(tr => ({ name: tr.name, description: tr.description, difficulty: tr.difficulty, trailType: tr.trailType,
            pointsString: encodePoints(tr.points), lengthM: Math.round(pathLengthMeters(tr.points)), photos: tr.photos })),
        pois: draft.pois.map(o => ({ kind: o.kind, name: o.name, description: o.description, lat: o.lat, lng: o.lng, parent: o.parent })),
        targetPlaceId: t === 'trail' ? (draft.targetPlaceId || null) : null
    };
    if (t !== 'trail') {
        payload.place = { kind: t === 'shop' ? 'shop' : 'park', parkType: t === 'park' ? p.parkType : null, name: p.name, description: p.description,
            lat: draft.lat, lng: draft.lng, address: p.address, contact: p.contact,
            openingHours: info(p.openingHours), fees: info(p.fees), other: info(p.other), photos: p.photos };
    }
    const main = t === 'trail' ? draft.trails[0] : p;
    return { kind: 'new', entity: t, status: 'pending', name: main.name, description: main.description || '', createdAt: new Date().toISOString(), payload: payload };
}

async function submitWizard() {
    if (wizardSubmitting) return;
    if (wval('wf-hp')) { finishSubmit('✅ Danke! Dein Vorschlag wurde gesendet.'); return; }   // Honeypot: so tun, als ob
    const publishNow = isAdminLoggedIn && !!wz('wf-publish') && wz('wf-publish').checked;
    if (!publishNow && Date.now() - Number(lsGet('mtb_last_submit') || 0) < 30000) { showToast('⏳ Bitte warte einen Moment, bevor du den nächsten Vorschlag sendest.'); return; }
    const steps = WIZARD_STEPS[draft.type];
    for (let i = 0; i < steps.length; i++) {
        const err = validateStep(steps[i]);
        if (err) { draft.step = i; renderWizard(); showToast('⚠️ ' + err); return; }
    }
    wizardSubmitting = true;
    wz('wizardNext').disabled = true;
    try {
        const suggestion = JSON.parse(JSON.stringify(buildSuggestion()));   // entfernt "undefined"
        if (publishNow) {
            await publishSuggestionNow(suggestion);
            finishSubmit('✅ Veröffentlicht. Der Eintrag erscheint gleich auf der Karte.');
        } else {
            if (!db) throw new Error('Keine Verbindung zur Datenbank.');
            await db.collection('suggestions').add(suggestion);
            lsSet('mtb_last_submit', String(Date.now()));
            finishSubmit('✅ Danke! Dein Vorschlag wurde gesendet und wird geprüft.');
        }
    } catch (e) {
        console.error('Senden fehlgeschlagen:', e);
        showToast('❌ Senden fehlgeschlagen: ' + friendlyError(e), 6000);
    } finally {
        wizardSubmitting = false;
        wz('wizardNext').disabled = false;
    }
}

function finishSubmit(message) {
    clearDraft();
    draft = null;
    wizardSub = null;
    wz('wizard').classList.remove('open');
    showToast(message, 6000);
}
