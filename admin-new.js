// ==================== ADMIN: NEUE VORSCHLÄGE PRÜFEN UND VERÖFFENTLICHEN (Phase 5) ====================
// Vorschläge aus dem Assistenten (kind: 'new') kommen von Besuchern und sind NICHT vertrauenswürdig.
// Darum wird jeder Vorschlag vor Anzeige und Veröffentlichung mit sanitizeSuggestion() bereinigt:
// feste Längen, geprüfte Zahlen, nur bekannte Arten, nur Fotos von unserem Cloudinary-Konto.

function cleanStr(v, max) { return typeof v === 'string' ? v.trim().slice(0, max) : ''; }
function validCoord(lat, lng) { return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180; }
function knownKey(table, key) { return typeof key === 'string' && lookup(table, key, null) !== null; }

function cleanPhoto(p) {
    const ok = p && typeof p.url === 'string' && p.url.length < 500 && p.url.startsWith('https://res.cloudinary.com/' + CLOUDINARY.cloudName + '/');
    return ok ? { url: p.url, publicId: cleanStr(p.publicId, 200), width: Number.isFinite(p.width) ? p.width : null, height: Number.isFinite(p.height) ? p.height : null } : null;
}
function cleanPhotos(list) { return (Array.isArray(list) ? list : []).map(cleanPhoto).filter(Boolean).slice(0, 8); }
function cleanInfoBlock(b) { return { text: cleanStr(b && b.text, 2000), photo: cleanPhoto(b && b.photo) }; }

function cleanAddress(a) {
    a = a || {};
    const o = { street: cleanStr(a.street, 120), postcode: cleanStr(a.postcode, 12), city: cleanStr(a.city, 80), country: cleanStr(a.country, 60) };
    o.full = composeAddress(o);
    return o;
}

function cleanContact(c) {
    c = c || {};
    const email = cleanStr(c.email, 120), web = cleanStr(c.website, 200);
    return {
        operator: cleanStr(c.operator, 120),
        phone: cleanStr(c.phone, 40).replace(/[^+\d\s()\/-]/g, ''),
        email: EMAIL_RE.test(email) ? email : '',
        website: /^https?:\/\/[^\s"'<>]+$/i.test(web) ? web : ''
    };
}

function cleanPlace(p) {
    if (!p || (p.kind !== 'park' && p.kind !== 'shop')) throw new Error('Unbekannte Art');
    if (!validCoord(p.lat, p.lng)) throw new Error('Ungültige Koordinaten');
    const name = cleanStr(p.name, 120);
    if (name.length < 2) throw new Error('Name fehlt');
    return {
        kind: p.kind, parkType: p.kind === 'park' ? (knownKey(parkTypes, p.parkType) ? p.parkType : 'trailpark') : null,
        name: name, description: cleanStr(p.description, 3000), lat: p.lat, lng: p.lng,
        address: cleanAddress(p.address), contact: cleanContact(p.contact),
        openingHours: cleanInfoBlock(p.openingHours), fees: cleanInfoBlock(p.fees), other: cleanInfoBlock(p.other),
        photos: cleanPhotos(p.photos)
    };
}

function cleanTrail(t) {
    const pts = decodePoints(cleanStr(t && t.pointsString, 60000));
    if (pts.length < 2 || pts.length > 2000 || !pts.every(p => validCoord(p[0], p[1]))) throw new Error('Ungültige Strecke');
    const name = cleanStr(t.name, 120);
    if (name.length < 2) throw new Error('Name der Strecke fehlt');
    return {
        name: name, description: cleanStr(t.description, 3000),
        difficulty: knownKey(DIFFICULTY_NAMES, t.difficulty) ? t.difficulty : 'medium',
        trailType: knownKey(trailKinds, t.trailType) ? t.trailType : 'other',
        pointsString: encodePoints(pts), lengthM: Math.round(pathLengthMeters(pts)), photos: cleanPhotos(t.photos)
    };
}

function cleanPoi(o, trailCount) {
    if (!o || !validCoord(o.lat, o.lng)) throw new Error('Ungültiger Punkt');
    const name = cleanStr(o.name, 120);
    if (name.length < 2) throw new Error('Name eines Punktes fehlt');
    const m = /^trail:(\d{1,2})$/.exec(o.parent || '');
    return { kind: knownKey(poiKinds, o.kind) ? o.kind : 'highlight', name: name, description: cleanStr(o.description, 1000),
        lat: o.lat, lng: o.lng, parent: m && Number(m[1]) < trailCount ? o.parent : 'place' };
}

// Wirft einen Fehler, wenn der Vorschlag nicht brauchbar ist
function sanitizeSuggestion(s) {
    if (!s || s.kind !== 'new' || !knownKey({ park: 1, shop: 1, trail: 1 }, s.entity) || !s.payload || typeof s.payload !== 'object') throw new Error('Unbekanntes Format');
    const pl = s.payload;
    const out = { entity: s.entity, createdAt: cleanStr(s.createdAt, 40), trails: [], pois: [], targetPlaceId: '' };
    if (s.entity === 'trail') {
        out.trails = (Array.isArray(pl.trails) ? pl.trails : []).slice(0, 1).map(cleanTrail);
        if (out.trails.length !== 1) throw new Error('Strecke fehlt');
        out.targetPlaceId = cleanStr(pl.targetPlaceId, 40);
        out.name = out.trails[0].name;
    } else {
        out.place = cleanPlace(pl.place);
        if (out.place.kind !== s.entity) throw new Error('Art passt nicht');
        out.trails = s.entity === 'park' ? (Array.isArray(pl.trails) ? pl.trails : []).slice(0, 30).map(cleanTrail) : [];
        out.name = out.place.name;
    }
    out.pois = (Array.isArray(pl.pois) ? pl.pois : []).slice(0, 60).map(o => cleanPoi(o, out.trails.length));
    return out;
}

// Aus einem bereinigten Vorschlag die Dokumente für places, trails und pois bauen
function suggestionToOps(c) {
    const now = new Date().toISOString(), ops = [];
    const common = { status: 'published', createdAt: c.createdAt || now, approvedAt: now };
    let placeId = null;
    if (c.place) {
        placeId = newId('places');
        ops.push({ collection: 'places', id: placeId, data: buildPlaceDoc(Object.assign({}, c.place, common)) });
    } else if (c.targetPlaceId && findItem('place', c.targetPlaceId)) {
        placeId = c.targetPlaceId;   // Strecke zu einem bestehenden Park
    }
    const trailIds = c.trails.map(() => newId('trails'));
    c.trails.forEach((t, i) => ops.push({ collection: 'trails', id: trailIds[i], data: buildTrailDoc(Object.assign({}, t, { placeId: placeId }, common)) }));
    c.pois.forEach(o => {
        const m = /^trail:(\d+)$/.exec(o.parent);
        const trailId = m ? trailIds[Number(m[1])] : (c.entity === 'trail' ? trailIds[0] : null);
        const parent = trailId ? { parentType: 'trail', parentId: trailId } : (placeId ? { parentType: 'place', parentId: placeId } : { parentType: null, parentId: null });
        const poi = { kind: o.kind, name: o.name, description: o.description, lat: o.lat, lng: o.lng };
        ops.push({ collection: 'pois', id: newId('pois'), data: buildPoiDoc(Object.assign(poi, parent, common)) });
    });
    return ops;
}

// Admin im Assistenten: "Direkt veröffentlichen"
async function publishSuggestionNow(suggestion) {
    await commitOps(suggestionToOps(sanitizeSuggestion(suggestion)));
}

// ---------- Anzeige im Admin-Dashboard ----------
function newSuggestionSummary(c) {
    const e = escapeHtml, lines = [];
    const p = c.place;
    if (p) {
        if (p.address.full) lines.push(`📍 ${e(p.address.full)}`);
        if (p.contact.operator || p.contact.phone || p.contact.email || p.contact.website) {
            lines.push('📇 ' + [p.contact.operator, p.contact.phone, p.contact.email, p.contact.website].filter(Boolean).map(e).join(' · '));
        }
        ['openingHours', 'fees', 'other'].forEach(k => {
            if (p[k].text || p[k].photo) lines.push(`${({ openingHours: '🕒 Öffnungszeiten', fees: '🎟️ Gebühren', other: 'ℹ️ Sonstiges' })[k]}: ${e(p[k].text.slice(0, 120))}${p[k].photo ? ' 📷' : ''}`);
        });
    } else {
        const t = c.trails[0];
        lines.push(`${difficultyText(t.difficulty)} · ${e(lookup(trailKinds, t.trailType, ''))} · ${formatLength(t.lengthM)}`);
        if (c.targetPlaceId) { const park = findItem('place', c.targetPlaceId); lines.push(park ? `🏞️ Gehört zu: ${e(park.name)}` : '⚠️ Ziel-Park nicht gefunden: wird als freistehende Strecke angelegt'); }
    }
    const desc = p ? p.description : c.trails[0].description;
    if (desc) lines.push(`📝 ${e(desc.slice(0, 300))}${desc.length > 300 ? ' …' : ''}`);
    const photos = (p ? p.photos.length : 0) + c.trails.reduce((n, t) => n + t.photos.length, 0);
    const facts = [];
    if (p && c.trails.length) facts.push(`${c.trails.length} Strecke${c.trails.length > 1 ? 'n' : ''} (${formatLength(c.trails.reduce((n, t) => n + t.lengthM, 0))})`);
    if (c.pois.length) facts.push(`${c.pois.length} Punkt${c.pois.length > 1 ? 'e' : ''}`);
    if (photos) facts.push(`${photos} Foto${photos > 1 ? 's' : ''}`);
    if (facts.length) lines.push('➕ ' + facts.join(' · '));
    return lines.map(l => `<p style="margin: 0.3rem 0;">${l}</p>`).join('');
}

function renderNewSuggestionCard(s) {
    const sid = escapeHtml(s.firebaseId);
    const when = s.createdAt ? new Date(s.createdAt).toLocaleString('de-DE') : '';
    let c;
    try {
        c = sanitizeSuggestion(s);
    } catch (err) {
        return `<div class="suggestion-card" data-sid="${sid}"><div class="suggestion-header"><div class="suggestion-title">⚠️ Ungültiger Vorschlag</div>` +
            `<span class="suggestion-badge badge-pending">${escapeHtml(err.message)}</span></div>` +
            `<div class="suggestion-actions"><button class="btn btn-reject" data-sact="reject">🗑️ Verwerfen</button></div></div>`;
    }
    const icon = c.entity === 'trail' ? '🚵' : placeStyle(c.place).icon;
    const kindName = c.entity === 'trail' ? 'Strecke' : (c.entity === 'shop' ? 'Werkstatt' : placeStyle(c.place).name);
    return `<div class="suggestion-card" data-sid="${sid}" style="border-left-color: var(--secondary-green);">` +
        `<div class="suggestion-header"><div><div class="suggestion-title">${icon} ${escapeHtml(c.name)}</div>` +
        `<div style="font-size: 0.9rem; color: #666; margin-top: 0.3rem;">Neu: ${escapeHtml(kindName)}</div></div>` +
        `<span class="suggestion-badge badge-pending">Ausstehend</span></div>` +
        newSuggestionSummary(c) +
        `<p style="font-size: 0.85rem; color: #999;">Eingereicht: ${escapeHtml(when)}</p>` +
        `<div class="suggestion-actions"><button class="btn btn-approve" data-sact="approve">✅ Veröffentlichen</button>` +
        `<button class="btn btn-reject" data-sact="reject">❌ Ablehnen</button>` +
        `<button class="btn btn-primary" data-sact="preview" style="flex: 0.6;">👁️ Vorschau</button></div></div>`;
}

function initAdminNew() {
    document.getElementById('suggestionsList').addEventListener('click', e => {
        const btn = e.target.closest('[data-sact]');
        const card = btn && btn.closest('[data-sid]');
        if (!card) return;
        const sid = card.dataset.sid;
        if (btn.dataset.sact === 'approve') approveNewSuggestion(sid);
        else if (btn.dataset.sact === 'reject') rejectNewSuggestion(sid);
        else if (btn.dataset.sact === 'preview') previewNewSuggestion(sid);
    });
}

// ---------- Aktionen ----------
function findNewSuggestion(sid) {
    return markerSuggestions.find(s => s.firebaseId === sid && s.kind === 'new');
}

function afterSuggestionDecision(sid) {
    markerSuggestions = markerSuggestions.filter(s => s.firebaseId !== sid);
    if (currentPreviewId !== null) { clearPreviewMarkers(); reopenAdminDashboard(); }
    else updateAdminDashboard();
}

async function approveNewSuggestion(sid) {
    const s = findNewSuggestion(sid);
    if (!s) return;
    try {
        const clean = sanitizeSuggestion(s);
        if (!confirm(`"${clean.name}" veröffentlichen?\n\nEs erscheint sofort auf der Karte.`)) return;
        await commitOps(suggestionToOps(clean));
        await db.collection('suggestions').doc(sid).update({ status: 'approved' });
        afterSuggestionDecision(sid);
        alert('✅ Veröffentlicht.');
    } catch (error) {
        console.error('Veröffentlichen fehlgeschlagen:', error);
        alert('❌ Veröffentlichen fehlgeschlagen: ' + friendlyError(error));
    }
}

async function rejectNewSuggestion(sid) {
    const s = findNewSuggestion(sid);
    if (!s || !confirm('Vorschlag wirklich ablehnen?')) return;
    try {
        await db.collection('suggestions').doc(sid).update({ status: 'rejected' });
        afterSuggestionDecision(sid);
    } catch (error) {
        alert('❌ Ablehnen fehlgeschlagen: ' + friendlyError(error));
    }
}

function previewNewSuggestion(sid) {
    const s = findNewSuggestion(sid);
    if (!s) return;
    let c;
    try { c = sanitizeSuggestion(s); } catch (err) { alert('Vorschau nicht möglich: ' + err.message); return; }
    closeAdminDashboard();
    setTimeout(() => {
        clearPreviewMarkers();
        currentPreviewId = sid;   // sperrt die Karte für andere Aktionen, solange die Vorschau läuft
        const pts = [];
        const add = layer => { layer.addTo(map); previewMarkers.push(layer); };
        if (c.place) { add(L.marker([c.place.lat, c.place.lng], { icon: placeIcon(c.place, false), interactive: false })); pts.push([c.place.lat, c.place.lng]); }
        c.trails.forEach(t => {
            const line = decodePoints(t.pointsString);
            add(L.polyline(line, { color: trailColor(t), weight: 5, opacity: 0.9, dashArray: '8, 6', interactive: false }));
            line.forEach(p => pts.push(p));
        });
        c.pois.forEach(o => { add(L.marker([o.lat, o.lng], { icon: poiIcon(o, false), interactive: false })); pts.push([o.lat, o.lng]); });
        if (pts.length) map.fitBounds(L.latLngBounds(pts), { padding: [60, 60], maxZoom: 17 });
        showNewPreviewBanner(sid, c.name);
    }, 100);
}

function showNewPreviewBanner(sid, name) {
    hidePreviewBanner();
    const banner = document.createElement('div');
    banner.id = 'previewBanner';
    banner.style.cssText = 'position: fixed; top: 20px; left: 50%; transform: translateX(-50%); background: var(--accent-orange); color: white; padding: 0.8rem 1.2rem; border-radius: 8px; box-shadow: 0 4px 6px rgba(0,0,0,0.3); z-index: 9999; font-weight: bold; display: flex; gap: 0.6rem; align-items: center; flex-wrap: wrap; max-width: calc(100% - 24px); justify-content: center;';
    const label = document.createElement('span');
    label.textContent = '👁️ VORSCHAU: ' + name;   // textContent: kein HTML
    banner.appendChild(label);
    [['← Zurück zum Admin', 'white', 'var(--accent-orange)', returnToAdmin],
     ['✅ Veröffentlichen', 'var(--primary-green)', 'white', () => approveNewSuggestion(sid)],
     ['❌ Ablehnen', '#dc2626', 'white', () => rejectNewSuggestion(sid)]].forEach(b => {
        const btn = document.createElement('button');
        btn.textContent = b[0];
        btn.style.cssText = `padding: 0.5rem 0.9rem; background: ${b[1]}; color: ${b[2]}; border: none; border-radius: 4px; cursor: pointer; font-weight: bold;`;
        btn.addEventListener('click', b[3]);
        banner.appendChild(btn);
    });
    document.body.appendChild(banner);
}
