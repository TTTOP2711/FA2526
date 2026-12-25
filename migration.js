// ==================== ADMIN-TAB "DATENMODELL": MIGRATION, TESTDATEN, FOTO-TEST ====================

const POI_FROM_LEGACY = { danger: 'danger', viewpoint: 'viewpoint', parking: 'parking', startpoint: 'startpoint', service: 'service' };

// ---------- Migration: alte Marker → places / trails / pois (reine Planung, schreibt noch nichts) ----------
function pickAnchor(members) {
    const pts = members.filter(m => !m.isRoute && typeof m.lat === 'number');
    const pick = pts.find(m => m.type === 'startpoint') || pts.find(m => m.type === 'parking') || pts[0];
    if (pick) return [pick.lat, pick.lng];
    const route = members.find(m => m.isRoute && m.points && m.points.length);
    return route ? route.points[0] : [0, 0];
}

function planMigration(allMarkers, doneIds, parkType, now) {
    now = now || new Date().toISOString();
    const ops = [];
    const sum = { parks: 0, parkTrails: 0, parkPois: 0, trails: 0, shops: 0, pois: 0, alreadyDone: 0, partialGroups: [], skipped: [] };
    const isValid = m => m.isRoute ? (Array.isArray(m.points) && m.points.length >= 2)
                                   : (typeof m.lat === 'number' && typeof m.lng === 'number');

    const usable = [];
    allMarkers.forEach(m => {
        if (!m.firebaseId || !isValid(m)) sum.skipped.push(m.name || '(ohne Name)');
        else if (doneIds.has(m.firebaseId)) sum.alreadyDone++;
        else usable.push(m);
    });

    const common = m => ({ createdAt: m.createdAt || now, approvedAt: m.approvedAt || m.createdAt || now, migratedAt: now });
    const trailOp = (m, placeId) => ({ collection: 'trails', id: newId('trails'), data: buildTrailDoc(Object.assign({
        placeId: placeId, name: m.name, description: m.description || '', difficulty: m.difficulty || 'medium',
        pointsString: encodePoints(m.points), lengthM: Math.round(pathLengthMeters(m.points)), address: m.address || null,
        legacy: { markerIds: [m.firebaseId] } }, common(m))) });
    const poiOp = (m, parentType, parentId) => ({ collection: 'pois', id: newId('pois'), data: buildPoiDoc(Object.assign({
        kind: POI_FROM_LEGACY[m.type] || 'highlight', name: m.name, description: m.description || '',
        lat: m.lat, lng: m.lng, parentType: parentType, parentId: parentId,
        legacy: { markerIds: [m.firebaseId] } }, common(m))) });

    // 1) Tourpakete → Park + zugehörige Strecken/Punkte
    const groups = new Map();
    usable.filter(m => m.groupId).forEach(m => {
        const k = String(m.groupId);
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(m);
    });
    groups.forEach((members, gid) => {
        if (allMarkers.some(x => String(x.groupId) === gid && doneIds.has(x.firebaseId))) {
            sum.partialGroups.push(members[0].groupName || gid);
            return;
        }
        const placeId = newId('places');
        const first = members[0];
        const anchor = pickAnchor(members);
        const withAddr = members.find(x => x.address);
        ops.push({ collection: 'places', id: placeId, data: buildPlaceDoc(Object.assign({
            kind: 'park', parkType: parkType, name: first.groupName || first.name, description: first.groupDescription || '',
            lat: anchor[0], lng: anchor[1],
            address: Object.assign(emptyAddress(), withAddr ? withAddr.address : {}),
            legacy: { groupId: gid, markerIds: members.map(x => x.firebaseId) } }, common(first))) });
        sum.parks++;
        members.forEach(m => {
            if (m.isRoute) { ops.push(trailOp(m, placeId)); sum.parkTrails++; }
            else { ops.push(poiOp(m, 'place', placeId)); sum.parkPois++; }
        });
    });

    // 2) Einzelne Marker ohne Tourpaket
    usable.filter(m => !m.groupId).forEach(m => {
        if (m.isRoute) { ops.push(trailOp(m, null)); sum.trails++; }
        else if (m.type === 'service') {
            ops.push({ collection: 'places', id: newId('places'), data: buildPlaceDoc(Object.assign({
                kind: 'shop', name: m.name, description: m.description || '', lat: m.lat, lng: m.lng,
                address: Object.assign(emptyAddress(), m.address || {}),
                legacy: { markerIds: [m.firebaseId] } }, common(m))) });
            sum.shops++;
        } else { ops.push(poiOp(m, null, null)); sum.pois++; }
    });

    return { ops: ops, summary: sum };
}

function renderMigrationSummary(s, total) {
    const li = t => `<li>${t}</li>`;
    return `<strong>Trockenlauf:</strong> ${total} neue Dokumente würden angelegt.<ul>` +
        li(`${s.parks} Parks (aus Tourpaketen) mit ${s.parkTrails} Strecken und ${s.parkPois} Punkten`) +
        li(`${s.trails} freistehende Strecken`) +
        li(`${s.shops} Werkstätten (alte einzelne „Service“-Marker)`) +
        li(`${s.pois} Einzelpunkte ohne Zuordnung`) +
        (s.alreadyDone ? li(`${s.alreadyDone} Marker bereits migriert (übersprungen)`) : '') +
        (s.partialGroups.length ? li('⚠️ Teilweise migrierte Tourpakete (übersprungen, bitte prüfen): ' + s.partialGroups.map(escapeHtml).join(', ')) : '') +
        (s.skipped.length ? li('⚠️ Ohne gültige Daten oder Firebase-ID übersprungen: ' + s.skipped.map(escapeHtml).join(', ')) : '') +
        '</ul><p>Die alten Marker bleiben unverändert. Die Migration kann wiederholt werden, bereits migrierte Marker werden übersprungen.</p>';
}

async function previewMigration() {
    const out = document.getElementById('dmMigrationOutput');
    if (!db) { out.textContent = '⚠️ Keine Firebase-Verbindung.'; return; }
    if (markers.length === 0) { out.textContent = 'Keine alten Marker geladen – es gibt nichts zu migrieren.'; return; }
    out.textContent = 'Berechne …';
    try {
        await loadModelData();
        const done = new Set();
        modelData.places.concat(modelData.trails, modelData.pois).forEach(d => ((d.legacy && d.legacy.markerIds) || []).forEach(id => done.add(id)));
        lastMigrationPlan = planMigration(markers, done, document.getElementById('dmParkType').value);
        out.innerHTML = renderMigrationSummary(lastMigrationPlan.summary, lastMigrationPlan.ops.length);
        document.getElementById('dmRunBtn').disabled = lastMigrationPlan.ops.length === 0;
    } catch (error) {
        out.textContent = '❌ ' + dataModelErrorText(error);
    }
}

async function runMigration() {
    if (!lastMigrationPlan || lastMigrationPlan.ops.length === 0) return;
    const n = lastMigrationPlan.ops.length;
    if (!confirm(`${n} Dokumente in die neuen Collections schreiben?\n\nDie alten Marker bleiben unverändert.`)) return;
    const out = document.getElementById('dmMigrationOutput');
    out.textContent = 'Schreibe …';
    try {
        await commitOps(lastMigrationPlan.ops);
        lastMigrationPlan = null;
        document.getElementById('dmRunBtn').disabled = true;
        out.textContent = `✅ ${n} Dokumente migriert.`;
        refreshModelCounts();
    } catch (error) {
        out.textContent = '❌ ' + dataModelErrorText(error);
    }
}

// ---------- Testdaten ----------
// Erfundene, aber passende Höhenwerte für Testdaten; Auf-/Abstieg und Min/Max werden daraus berechnet
function elevationFields(points, startM, endM) {
    const e = points.map((_, i) => Math.round(startM + (endM - startM) * i / (points.length - 1) + 3 * Math.sin(i * 1.7)));
    const st = computeElevationStats(e);
    return { elevationString: encodeElevations(e), ascentM: st.ascentM, descentM: st.descentM, minElevationM: st.minM, maxElevationM: st.maxM };
}

function buildTestData() {
    const T = { isTest: true };
    const ops = [];
    const add = (collection, data) => { const id = newId(collection); ops.push({ collection: collection, id: id, data: Object.assign({}, data, T) }); return id; };
    const flow = [[50.7105, 10.7215], [50.7098, 10.7226], [50.7091, 10.7231], [50.7083, 10.7228], [50.7076, 10.7239], [50.7069, 10.7247]];
    const stone = [[50.7105, 10.7215], [50.7101, 10.7203], [50.7094, 10.7196], [50.7085, 10.7199], [50.7078, 10.7192]];
    const round = [[50.7200, 10.7400], [50.7212, 10.7418], [50.7225, 10.7425], [50.7238, 10.7412], [50.7241, 10.7392]];

    const park = add('places', buildPlaceDoc({
        kind: 'park', parkType: 'bikepark', name: 'TEST Bikepark Waldblick', lat: 50.7105, lng: 10.7215,
        description: 'Fiktiver Testpark mit zwei Strecken, Parkplatz und Aussichtspunkt. Nur zum Entwickeln der Oberfläche.',
        address: { full: 'Waldstraße 1, 00000 Teststadt, Deutschland', street: 'Waldstraße 1', postcode: '00000', city: 'Teststadt', country: 'Deutschland' },
        contact: { operator: 'Muster Bikepark GmbH', phone: '+49 000 000000', email: 'info@example.com', website: 'https://example.com' },
        openingHours: { text: 'Mo–Fr 9–17 Uhr, Sa/So 9–18 Uhr (Testdaten)', photo: null },
        fees: { text: 'Tageskarte 25 €, ermäßigt 18 € (Testdaten)', photo: null },
        other: { text: 'Waschplatz und Kiosk vor Ort (Testdaten)', photo: null }
    }));
    const t1 = add('trails', buildTrailDoc({
        placeId: park, name: 'TEST Flow Eins', difficulty: 'medium', trailType: 'flow',
        description: 'Fließender Trail mit Anliegern und kleinen Sprüngen.',
        pointsString: encodePoints(flow), lengthM: Math.round(pathLengthMeters(flow)),
        ...elevationFields(flow, 700, 560),
        sections: [{ name: 'Einstieg', difficulty: 'easy', fromIndex: 0, toIndex: 2 }, { name: 'Steilstück', difficulty: 'hard', fromIndex: 2, toIndex: 5 }]
    }));
    add('trails', buildTrailDoc({
        placeId: park, name: 'TEST Steinfeld', difficulty: 'hard', trailType: 'enduro',
        description: 'Technischer Trail durch ein Blockfeld.',
        pointsString: encodePoints(stone), lengthM: Math.round(pathLengthMeters(stone)),
        ...elevationFields(stone, 700, 605),
        sections: [{ name: 'Blockfeld', difficulty: 'extreme', fromIndex: 1, toIndex: 3 }]
    }));
    add('pois', buildPoiDoc({ kind: 'parking', name: 'TEST Parkplatz Süd', description: 'ca. 80 Plätze, kostenlos', lat: 50.7110, lng: 10.7200, parentType: 'place', parentId: park }));
    add('pois', buildPoiDoc({ kind: 'startpoint', name: 'TEST Talstation', lat: 50.7105, lng: 10.7215, parentType: 'place', parentId: park }));
    add('pois', buildPoiDoc({ kind: 'danger', name: 'TEST Wurzelfeld', description: 'Bei Nässe sehr rutschig', lat: 50.7091, lng: 10.7231, parentType: 'trail', parentId: t1 }));
    add('pois', buildPoiDoc({ kind: 'viewpoint', name: 'TEST Aussicht Kanzel', lat: 50.7076, lng: 10.7239, parentType: 'trail', parentId: t1 }));

    add('places', buildPlaceDoc({ kind: 'park', parkType: 'pumptrack', name: 'TEST Pumptrack Dorfplatz', lat: 50.7150, lng: 10.7000,
        description: 'Kleiner Asphalt-Pumptrack, frei zugänglich.', openingHours: { text: 'Immer geöffnet (Testdaten)', photo: null } }));
    add('places', buildPlaceDoc({ kind: 'shop', parkType: null, name: 'TEST Radwerkstatt Süd', lat: 50.7000, lng: 10.7300,
        description: 'Reparatur, Service und Ersatzteile (Testdaten).',
        contact: { operator: 'Muster Radsport', phone: '+49 000 000001', email: 'werkstatt@example.com', website: 'https://example.com' },
        openingHours: { text: 'Di–Sa 10–18 Uhr (Testdaten)', photo: null } }));
    add('trails', buildTrailDoc({ placeId: null, name: 'TEST Panoramarunde', difficulty: 'medium', trailType: 'xc',
        description: 'Freistehende Strecke ohne Park.', pointsString: encodePoints(round), lengthM: Math.round(pathLengthMeters(round)),
        ...elevationFields(round, 690, 760) }));
    return ops;
}

async function seedTestData() {
    if (!db) { alert('⚠️ Keine Firebase-Verbindung.'); return; }
    try {
        await loadModelData();
        if (modelData.places.concat(modelData.trails, modelData.pois).some(d => d.isTest)) {
            alert('Testdaten sind schon vorhanden. Lösche sie zuerst, wenn du sie neu anlegen willst.');
            return;
        }
        const ops = buildTestData();
        if (!confirm(`${ops.length} Testdokumente anlegen?\n\n(Park mit 2 Strecken und 4 Punkten, Pumptrack, Werkstatt, freie Strecke – alle mit "TEST" im Namen)`)) return;
        await commitOps(ops);
        refreshModelCounts();
        alert('✅ Testdaten angelegt.');
    } catch (error) {
        alert('❌ ' + dataModelErrorText(error));
    }
}

async function deleteTestData() {
    if (!db) { alert('⚠️ Keine Firebase-Verbindung.'); return; }
    if (!confirm('Alle Testdaten (isTest = true) in places, trails und pois löschen?\n\nEchte Daten bleiben unberührt.')) return;
    try {
        let count = 0;
        for (const c of ['places', 'trails', 'pois']) {
            const snap = await db.collection(c).where('isTest', '==', true).get();
            for (let i = 0; i < snap.docs.length; i += 400) {
                const batch = db.batch();
                snap.docs.slice(i, i + 400).forEach(d => batch.delete(d.ref));
                await batch.commit();
            }
            count += snap.size;
        }
        refreshModelCounts();
        alert(`✅ ${count} Testdokumente gelöscht.`);
    } catch (error) {
        alert('❌ ' + dataModelErrorText(error));
    }
}

// ---------- Foto-Test ----------
async function testPhotoUpload() {
    const input = document.getElementById('dmPhotoInput');
    const out = document.getElementById('dmPhotoResult');
    if (!input.files[0]) { out.textContent = 'Bitte zuerst ein Foto auswählen.'; return; }
    out.textContent = 'Lade hoch …';
    try {
        const photo = await uploadPhoto(input.files[0]);
        lastTestPhoto = photo;
        out.innerHTML = `✅ Hochgeladen (${photo.width}×${photo.height} px)<br>` +
            `<img src="${escapeHtml(photoUrl(photo, 400))}" alt="Testfoto" style="max-width:100%; border-radius:6px; margin:0.5rem 0;"><br>` +
            `<small>${escapeHtml(photo.url)}</small><br>` +
            '<button class="btn btn-primary" onclick="attachTestPhoto()" style="margin-top:0.5rem;">📎 An alle Testobjekte anhängen</button><br>' +
            (photo.deleteToken
                ? '<button class="btn btn-cancel" onclick="deleteTestPhoto()" style="margin-top:0.5rem;">🗑️ Testfoto wieder löschen</button> <small>(nur 10 Minuten lang möglich)</small>'
                : '<small>ℹ️ Kein Lösch-Token erhalten: Aktiviere im Upload-Preset „Return delete token“.</small>');
    } catch (error) {
        out.textContent = '❌ ' + error.message;
    }
}

async function deleteTestPhoto() {
    const out = document.getElementById('dmPhotoResult');
    if (!lastTestPhoto || !lastTestPhoto.deleteToken) return;
    try {
        await deletePhotoByToken(lastTestPhoto.deleteToken);
        lastTestPhoto = null;
        out.textContent = '🗑️ Testfoto gelöscht.';
    } catch (error) {
        out.textContent = '❌ ' + error.message;
    }
}

// ---------- Tab-Anzeige ----------
function dataModelErrorText(error) {
    if (error && error.code === 'permission-denied') {
        return 'Zugriff verweigert: Die Firestore-Regeln erlauben die neuen Collections (places, trails, pois) noch nicht. Kopiere die bestehende Regel von "markers" dafür.';
    }
    return error && error.message ? error.message : String(error);
}

async function refreshModelCounts() {
    const el = document.getElementById('dmCounts');
    if (!db) { el.textContent = '⚠️ Keine Firebase-Verbindung.'; return; }
    el.textContent = 'Lade …';
    try {
        await loadModelData();
        const all = modelData.places.concat(modelData.trails, modelData.pois);
        const cards = [
            ['Parks', modelData.places.filter(p => p.kind === 'park').length],
            ['Werkstätten', modelData.places.filter(p => p.kind === 'shop').length],
            ['Strecken', modelData.trails.length],
            ['Punkte', modelData.pois.length],
            ['Alte Marker', markers.length]
        ];
        el.innerHTML = cards.map(c => `<div class="dm-count"><strong>${c[1]}</strong>${c[0]}</div>`).join('') +
            `<p style="grid-column: 1 / -1; font-size: 0.85rem; color: #666;">davon Testdaten: ${all.filter(d => d.isTest).length}</p>`;
    } catch (error) {
        el.textContent = '❌ ' + dataModelErrorText(error);
    }
}

function renderDataModelTab() {
    const sel = document.getElementById('dmParkType');
    if (sel && !sel.options.length) {
        sel.innerHTML = Object.keys(parkTypes).map(k => `<option value="${k}">${parkTypes[k].icon} ${parkTypes[k].name}</option>`).join('');
        sel.value = 'trailpark';
    }
    document.getElementById('dmCloudStatus').innerHTML = isCloudinaryConfigured()
        ? `✅ Cloudinary ist eingetragen (Cloud: <strong>${escapeHtml(CLOUDINARY.cloudName)}</strong>).`
        : '⚠️ Cloudinary ist noch nicht eingerichtet: Trage <code>cloudName</code> und <code>uploadPreset</code> in <code>js/config.js</code> ein.';
    refreshModelCounts();
}

// Hängt das zuletzt hochgeladene Testfoto an alle Testobjekte, damit man die Fotogalerie in der Detailansicht sieht
async function attachTestPhoto() {
    const out = document.getElementById('dmPhotoResult');
    if (!lastTestPhoto) { out.textContent = 'Bitte zuerst ein Foto hochladen.'; return; }
    try {
        await loadModelData();
        const photo = { url: lastTestPhoto.url, publicId: lastTestPhoto.publicId, width: lastTestPhoto.width, height: lastTestPhoto.height };
        const batch = db.batch();
        let n = 0;
        ['places', 'trails', 'pois'].forEach(c => modelData[c].filter(d => d.isTest).forEach(d => {
            batch.update(db.collection(c).doc(d.id), { photos: firebase.firestore.FieldValue.arrayUnion(photo) });
            n++;
        }));
        if (n === 0) { out.textContent = 'Keine Testobjekte gefunden. Lege zuerst Testdaten an.'; return; }
        await batch.commit();
        lastTestPhoto = null;   // das Foto wird jetzt verwendet und darf nicht mehr per Token gelöscht werden
        out.textContent = `✅ Foto an ${n} Testobjekte angehängt. Schau in der Karte in die Detailansicht.`;
    } catch (error) {
        out.textContent = '❌ ' + dataModelErrorText(error);
    }
}
