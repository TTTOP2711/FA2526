// ==================== DETAILANSICHT (Phase 4): PARK, WERKSTATT, STRECKE, PUNKT ====================
// Das Panel zeigt für das ausgewählte Objekt: mobil zuerst eine Vorschau (Bild, Name, Kurzinfo),
// nach einem Tipp die vollständige, scrollbare Ansicht. Am Desktop ist es gleich die volle Ansicht (Seitenleiste).
// Einstieg ist immer selectItem() in map-layers.js, das openItemSheet() aufruft.

// ---------- Hilfsfunktionen (Texte und Adressen aus der Datenbank nie ungeprüft einsetzen) ----------
function safeHttps(url) { return typeof url === 'string' && /^https:\/\//i.test(url) ? url : ''; }
function safeWebUrl(url) { return typeof url === 'string' && /^https?:\/\//i.test(url) ? url : ''; }
function nl2br(text) { return escapeHtml(text).replace(/\n/g, '<br>'); }
function publishedList(list) { return list.filter(d => !d.status || d.status === 'published'); }
function hostOf(url) { try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return url; } }
function meters(m) { return Math.round(m) + ' m'; }

function difficultyBadge(d) {
    const name = difficultyName(d);
    return name ? `<span class="diff-badge" style="background:${lookup(difficultyColors, d, FALLBACK_COLOR)}">${escapeHtml(name)}</span>` : '';
}

function galleryHtml(photos, fallbackIcon) {
    const urls = (photos || []).map(p => safeHttps(p && p.url)).filter(Boolean);
    if (urls.length === 0) {
        return `<div class="gallery-empty"><span>${fallbackIcon}</span><small>Noch keine Fotos</small></div>`;
    }
    return `<div class="gallery">` + urls.map((u, i) =>
        `<img src="${escapeHtml(photoUrl(u, 900))}" data-full="${escapeHtml(photoUrl(u, 1600))}" loading="lazy" alt="Foto ${i + 1}">`).join('') +
        `</div>` + (urls.length > 1 ? `<div class="gallery-count">${urls.length} Fotos · seitlich wischen</div>` : '');
}

function infoBlockHtml(icon, title, block) {
    const photo = block && block.photo ? safeHttps(block.photo.url) : '';
    if (!block || (!block.text && !photo)) return '';
    return `<div class="info-block"><h5>${icon} ${title}</h5>` +
        (block.text ? `<p class="detail-text">${nl2br(block.text)}</p>` : '') +
        (photo ? `<img class="info-photo" src="${escapeHtml(photoUrl(photo, 800))}" data-full="${escapeHtml(photoUrl(photo, 1600))}" loading="lazy" alt="${escapeHtml(title)}">` : '') +
        `</div>`;
}

function statTilesHtml(tiles) {
    return `<div class="stat-tiles">` + tiles.map(t => `<div class="stat-tile"><strong>${escapeHtml(t[0])}</strong><small>${escapeHtml(t[1])}</small></div>`).join('') + `</div>`;
}

function addressHtml(item) {
    let h = '';
    if (item.address && item.address.full) h += `<p class="detail-address">📍 ${escapeHtml(item.address.full)}</p>`;
    if (Number.isFinite(item.lat) && Number.isFinite(item.lng)) {
        h += `<a class="route-link" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/dir/?api=1&amp;destination=${item.lat},${item.lng}">🧭 Route planen</a>`;
    }
    return h;
}

function contactHtml(c) {
    if (!c) return '';
    const rows = [];
    if (c.operator) rows.push(`<div class="contact-row">🏢 ${escapeHtml(c.operator)}</div>`);
    if (c.phone) rows.push(`<div class="contact-row">📞 <a href="tel:${escapeHtml(String(c.phone).replace(/[^+\d]/g, ''))}">${escapeHtml(c.phone)}</a></div>`);
    if (c.email && /^[^\s@<>"']+@[^\s@<>"']+$/.test(c.email)) rows.push(`<div class="contact-row">✉️ <a href="mailto:${escapeHtml(c.email)}">${escapeHtml(c.email)}</a></div>`);
    const web = safeWebUrl(c.website);
    if (web) rows.push(`<div class="contact-row">🌐 <a href="${escapeHtml(web)}" target="_blank" rel="noopener noreferrer">${escapeHtml(hostOf(web))}</a></div>`);
    return rows.length ? `<h4 class="detail-h">Kontakt</h4><div class="contact">${rows.join('')}</div>` : '';
}

// Vorläufig per E-Mail an den Admin; in Phase 7 ersetzt durch ein Formular mit Prüfung im Admin-Bereich
function reportHref(type, item) {
    const label = type === 'place' ? (item.kind === 'shop' ? 'Werkstatt' : 'Park') : type === 'trail' ? 'Strecke' : 'Punkt';
    const body = `Objekt: ${item.name} (${label}, ID ${item.id})\n\nWas stimmt nicht oder was soll geändert werden?\n\n`;
    return `mailto:${ADMIN_EMAIL}?subject=${encodeURIComponent('MTB Trails – Meldung: ' + item.name)}&body=${encodeURIComponent(body)}`;
}

function actionsHtml(type, item) {
    return `<div class="detail-actions"><a class="report-link" href="${escapeHtml(reportHref(type, item))}">⚠️ Problem melden / Änderung vorschlagen</a></div>`;
}

function trailRowsHtml(list) {
    return list.map(t => {
        const kind = lookup(trailKinds, t.trailType, '');
        return `<button class="row-btn" data-open-type="trail" data-open-id="${escapeHtml(t.id)}">` +
            `<span class="diff-dot" style="background:${trailColor(t)}"></span>` +
            `<span class="row-text"><strong>${escapeHtml(t.name)}</strong><small>${escapeHtml([difficultyName(t.difficulty), kind].filter(Boolean).join(' · '))}</small></span>` +
            `<span class="row-len">${formatLength(t.lengthM)}</span><span class="explore-arrow">›</span></button>`;
    }).join('');
}

function poiRowsHtml(list) {
    return list.map(o => {
        const k = lookup(poiKinds, o.kind, poiKinds.highlight);
        return `<button class="row-btn" data-open-type="poi" data-open-id="${escapeHtml(o.id)}">` +
            `<span class="row-icon">${k.icon}</span>` +
            `<span class="row-text"><strong>${escapeHtml(o.name)}</strong><small>${k.name}</small></span><span class="explore-arrow">›</span></button>`;
    }).join('');
}

// ---------- Höhenprofil (SVG) ----------
function elevationProfileSvg(points, elevations) {
    if (!elevations || elevations.length !== points.length || points.length < 2) return '';
    const dist = [0];
    for (let i = 1; i < points.length; i++) dist.push(dist[i - 1] + distanceMeters(points[i - 1], points[i]));
    const total = dist[dist.length - 1] || 1;
    const minE = Math.min.apply(null, elevations), maxE = Math.max.apply(null, elevations);
    const range = Math.max(maxE - minE, 1);
    const W = 320, H = 130, L0 = 40, R0 = 8, T0 = 12, B0 = 22;
    const x = d => L0 + (d / total) * (W - L0 - R0);
    const y = e => T0 + (1 - (e - minE) / range) * (H - T0 - B0);
    const line = points.map((_, i) => `${x(dist[i]).toFixed(1)},${y(elevations[i]).toFixed(1)}`).join(' ');
    return `<svg class="elev-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Höhenprofil der Strecke">` +
        `<polygon points="${x(0).toFixed(1)},${H - B0} ${line} ${x(total).toFixed(1)},${H - B0}" fill="rgba(74,124,44,0.25)"/>` +
        `<polyline points="${line}" fill="none" stroke="#4a7c2c" stroke-width="2" stroke-linejoin="round"/>` +
        `<text x="${L0 - 4}" y="${(y(maxE) + 4).toFixed(1)}" text-anchor="end">${Math.round(maxE)} m</text>` +
        `<text x="${L0 - 4}" y="${(y(minE) + 4).toFixed(1)}" text-anchor="end">${Math.round(minE)} m</text>` +
        `<text x="${L0}" y="${H - 6}">0</text><text x="${W - R0}" y="${H - 6}" text-anchor="end">${formatLength(total)}</text></svg>`;
}

function sectionLengthM(points, s) {
    const from = Math.max(0, s.fromIndex | 0), to = Math.min(points.length - 1, s.toIndex | 0);
    return to > from ? pathLengthMeters(points.slice(from, to + 1)) : 0;
}

// ---------- Inhalte der drei Objektarten ----------
function buildPlaceDetail(p) {
    const s = placeStyle(p), isPark = p.kind !== 'shop';
    const trails = publishedList(modelData.trails).filter(t => t.placeId === p.id);
    const trailIds = new Set(trails.map(t => t.id));
    const pois = publishedList(modelData.pois).filter(o => (o.parentType === 'place' && o.parentId === p.id) || (o.parentType === 'trail' && trailIds.has(o.parentId)));

    let h = galleryHtml(p.photos, s.icon);
    h += `<div class="detail-top"><h3 class="detail-name">${escapeHtml(p.name)}</h3><div class="detail-kind">${s.icon} ${escapeHtml(s.name)}</div>${addressHtml(p)}</div>`;
    if (isPark) {
        const st = computePlaceStats(p.id, trails);
        h += statTilesHtml([[trails.length, 'Trails'], [st.totalLengthM ? formatLength(st.totalLengthM) : '–', 'Gesamtstrecke'], [st.elevationDiffM != null ? st.elevationDiffM + ' m' : '–', 'Höhenunterschied']]);
    }
    const about = (p.description ? `<p class="detail-text">${nl2br(p.description)}</p>` : '') +
        infoBlockHtml('🕒', 'Öffnungszeiten', p.openingHours) +
        infoBlockHtml('🎟️', isPark ? 'Pässe &amp; Gebühren' : 'Preise &amp; Gebühren', p.fees) +
        infoBlockHtml('ℹ️', isPark ? 'Sonstiges vor Ort' : 'Leistungen &amp; Sonstiges', p.other);
    if (about) h += `<h4 class="detail-h">${isPark ? 'Über diesen Spot' : 'Infos'}</h4>${about}`;
    if (isPark && trails.length) h += `<h4 class="detail-h">Trails (${trails.length})</h4><div class="rows">${trailRowsHtml(trails)}</div>`;
    if (pois.length) h += `<h4 class="detail-h">Orte im Bereich (${pois.length})</h4><div class="rows">${poiRowsHtml(pois)}</div>`;
    return h + contactHtml(p.contact) + actionsHtml('place', p);
}

function buildTrailDetail(t) {
    const pts = decodePoints(t.pointsString), elev = decodeElevations(t.elevationString);
    const parent = t.placeId ? findItem('place', t.placeId) : null;
    const pois = publishedList(modelData.pois).filter(o => o.parentType === 'trail' && o.parentId === t.id);
    const kind = lookup(trailKinds, t.trailType, '');
    const num = v => v != null ? Math.round(v) + ' m' : '–';

    let h = galleryHtml(t.photos, '🚵');
    h += `<div class="detail-top"><h3 class="detail-name">${escapeHtml(t.name)}</h3>` +
        `<div class="detail-kind">${difficultyBadge(t.difficulty)} ${escapeHtml(kind)}</div>` +
        (parent ? `<button class="link-btn" data-open-type="place" data-open-id="${escapeHtml(parent.id)}">${placeStyle(parent).icon} Teil von: ${escapeHtml(parent.name)}</button>` : '') + `</div>`;
    h += statTilesHtml([[formatLength(t.lengthM), 'Länge'], ['↓ ' + num(t.descentM), 'Abstieg'], ['↑ ' + num(t.ascentM), 'Anstieg']]);
    if (t.minElevationM != null && t.maxElevationM != null) {
        h += `<p class="detail-note">Höhenunterschied: ${Math.round(t.maxElevationM - t.minElevationM)} m (${Math.round(t.minElevationM)}–${Math.round(t.maxElevationM)} m über NN)</p>`;
    }
    if (t.description) h += `<p class="detail-text">${nl2br(t.description)}</p>`;

    const sections = Array.isArray(t.sections) ? t.sections.filter(s => s && pts.length > 1) : [];
    if (sections.length) {
        h += `<h4 class="detail-h">Abschnitte (${sections.length})</h4><div class="rows">` + sections.map(s =>
            `<div class="row-static"><span class="diff-dot" style="background:${lookup(difficultyColors, s.difficulty, FALLBACK_COLOR)}"></span>` +
            `<span class="row-text"><strong>${escapeHtml(s.name || 'Abschnitt')}</strong><small>${escapeHtml(difficultyName(s.difficulty))}</small></span>` +
            `<span class="row-len">${formatLength(sectionLengthM(pts, s))}</span></div>`).join('') + `</div>`;
    }
    const profile = elevationProfileSvg(pts, elev);
    if (profile) h += `<h4 class="detail-h">Höhenprofil</h4>${profile}`;
    if (pts.length > 1) h += `<h4 class="detail-h">Vogelperspektive</h4><div class="sheet-map" id="sheetMap"></div>`;
    if (pois.length) h += `<h4 class="detail-h">Auf der Strecke (${pois.length})</h4><div class="rows">${poiRowsHtml(pois)}</div>`;
    return h + actionsHtml('trail', t);
}

function buildPoiDetail(o) {
    const k = lookup(poiKinds, o.kind, poiKinds.highlight);
    const parent = o.parentId ? findItem(o.parentType === 'trail' ? 'trail' : 'place', o.parentId) : null;
    let h = galleryHtml(o.photos, k.icon);
    h += `<div class="detail-top"><h3 class="detail-name">${escapeHtml(o.name)}</h3><div class="detail-kind">${k.icon} ${k.name}</div>` +
        (parent ? `<button class="link-btn" data-open-type="${o.parentType === 'trail' ? 'trail' : 'place'}" data-open-id="${escapeHtml(parent.id)}">Gehört zu: ${escapeHtml(parent.name)}</button>` : '') +
        addressHtml(o) + `</div>`;
    if (o.description) h += `<p class="detail-text">${nl2br(o.description)}</p>`;
    return h + actionsHtml('poi', o);
}

// ---------- Kopfzeile (Vorschau) ----------
function sheetHeadInfo(type, item) {
    if (type === 'place') {
        const s = placeStyle(item);
        if (item.kind === 'shop') return { icon: s.icon, subtitle: 'Werkstatt' };
        const st = computePlaceStats(item.id, publishedList(modelData.trails));
        return { icon: s.icon, subtitle: `${s.name} · ${st.trailCount} Strecken` + (st.totalLengthM ? ' · ' + formatLength(st.totalLengthM) : '') };
    }
    if (type === 'trail') return { icon: '🚵', subtitle: [difficultyText(item.difficulty), formatLength(item.lengthM)].filter(Boolean).join(' · ') };
    const k = lookup(poiKinds, item.kind, poiKinds.highlight);
    return { icon: k.icon, subtitle: k.name };
}

function setSheetHead(type, item) {
    const info = sheetHeadInfo(type, item);
    document.getElementById('panelTitle').textContent = item.name;
    document.getElementById('panelSubtitle').textContent = info.subtitle;
    const thumb = (item.photos || []).map(p => safeHttps(p && p.url)).find(Boolean) || '';   // erstes gültiges Foto, wie in der Galerie
    document.getElementById('panelThumb').innerHTML = thumb ? `<img src="${escapeHtml(photoUrl(thumb, 160))}" alt="">` : `<span>${info.icon}</span>`;
    document.getElementById('panelBack').style.display = sheetStack.length ? 'block' : 'none';
}

// ---------- Vogelperspektive: kleine, feste Satellitenkarte der Strecke ----------
function destroySheetMap() {
    if (sheetMap) { sheetMap.remove(); sheetMap = null; }
}

function initSheetMap(t) {
    const el = document.getElementById('sheetMap');
    const pts = decodePoints(t.pointsString);
    if (!el || typeof L === 'undefined' || pts.length < 2) return;
    sheetMap = L.map(el, { zoomControl: false, dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false });
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: '© Esri' }).addTo(sheetMap);
    sheetMap.fitBounds(L.latLngBounds(pts), { padding: [24, 24] });
    L.polyline(pts, { color: '#ffffff', weight: 8, opacity: 0.9 }).addTo(sheetMap);
    L.polyline(pts, { color: trailColor(t), weight: 4 }).addTo(sheetMap);
    (Array.isArray(t.sections) ? t.sections : []).forEach(s => {
        const from = Math.max(0, s.fromIndex | 0), to = Math.min(pts.length - 1, s.toIndex | 0);
        if (to > from) L.polyline(pts.slice(from, to + 1), { color: lookup(difficultyColors, s.difficulty, trailColor(t)), weight: 4 }).addTo(sheetMap);
    });
    const end = (txt, color, ll) => L.marker(ll, { interactive: false, icon: L.divIcon({
        html: `<div class="mtb-badge mtb-badge-sm" style="background:${color}">${txt}</div>`, className: 'mtb-icon', iconSize: [26, 26], iconAnchor: [13, 13] }) }).addTo(sheetMap);
    end('S', '#10b981', pts[0]);
    end('Z', '#dc2626', pts[pts.length - 1]);
    publishedList(modelData.pois).filter(o => o.parentType === 'trail' && o.parentId === t.id && Number.isFinite(o.lat) && Number.isFinite(o.lng))
        .forEach(o => L.marker([o.lat, o.lng], { icon: poiIcon(o, false), interactive: false }).addTo(sheetMap));
}

// ---------- Anzeigen ----------
function sheetSignatureFor(ref) {
    const item = findItem(ref.type, ref.id);
    return JSON.stringify([item, modelData.trails.filter(t => t.placeId === ref.id || t.id === ref.id), modelData.pois.filter(o => o.parentId === ref.id)]);
}

function renderSheet() {
    if (!sheetItem) return;
    const item = findItem(sheetItem.type, sheetItem.id);
    if (!item) { leaveDetail(); setPanelState('closed'); return; }
    destroySheetMap();
    document.getElementById('detailSection').innerHTML =
        sheetItem.type === 'place' ? buildPlaceDetail(item) : sheetItem.type === 'trail' ? buildTrailDetail(item) : buildPoiDetail(item);
    setSheetHead(sheetItem.type, item);
    sheetSignature = sheetSignatureFor(sheetItem);
    document.getElementById('panelBody').scrollTop = 0;
    if (sheetItem.type === 'trail') {
        initSheetMap(item);
        setTimeout(() => { if (sheetMap) sheetMap.invalidateSize(); }, 350);   // nach dem Aufklappen neu vermessen
    }
}

// Daten haben sich geändert (z.B. Admin hat etwas bearbeitet) → nur neu zeichnen, wenn es dieses Objekt betrifft
function refreshSheet() {
    if (!sheetItem) return;
    if (!findItem(sheetItem.type, sheetItem.id)) { leaveDetail(); setPanelState('closed'); return; }
    if (sheetSignatureFor(sheetItem) !== sheetSignature) renderSheet();
}

// opts.push: aus dem Panel heraus geöffnet (Zurück-Knopf möglich) · opts.back: Rückkehr zum vorigen Objekt
function openItemSheet(type, id, opts) {
    opts = opts || {};
    if (!findItem(type, id)) return;
    if (opts.push && sheetItem) sheetStack.push(sheetItem);
    else if (!opts.back) sheetStack = [];
    sheetItem = { type: type, id: id };
    const keepOpen = panelMode === 'detail' && panelState === 'open';   // wer schon liest, bleibt aufgeklappt
    panelLegacyOpen = false;
    setPanelMode('detail');
    renderSheet();
    setPanelState(isDesktopView() || keepOpen || opts.push || opts.back ? 'open' : 'peek');
}

function sheetBack(event) {
    if (event) event.stopPropagation();
    const prev = sheetStack.pop();
    if (prev) selectItem(prev.type, prev.id, { back: true });
}

// Erster Klick auf die leere Karte schließt nur die Detailansicht (statt gleich einen Marker zu beginnen)
function handleMapClickForSheet() {
    if (panelMode === 'detail' && panelState !== 'closed') {
        closePanel();
        return true;
    }
    return false;
}

// ---------- Vollbild-Foto ----------
function openLightbox(url) {
    const src = safeHttps(url);
    if (!src) return;
    document.getElementById('lightboxImg').src = src;
    document.getElementById('lightbox').classList.add('open');
}

function closeLightbox() {
    document.getElementById('lightbox').classList.remove('open');
    document.getElementById('lightboxImg').removeAttribute('src');
}

// ---------- Start ----------
function initSheet() {
    document.getElementById('detailSection').addEventListener('click', e => {
        const target = e.target.closest('[data-open-type]');
        if (target) { selectItem(target.dataset.openType, target.dataset.openId, { push: true }); return; }
        const img = e.target.closest('.gallery img, .info-photo');
        if (img) openLightbox(img.dataset.full || img.src);
    });

    // Wischen an der Kopfzeile: nach oben = aufklappen, nach unten = einklappen/schließen (nur mobil)
    const head = document.getElementById('panelHead');
    let startY = null;
    head.addEventListener('touchstart', e => { startY = e.touches[0].clientY; }, { passive: true });
    head.addEventListener('touchend', e => {
        if (startY === null) return;
        const dy = e.changedTouches[0].clientY - startY;
        startY = null;
        if (Math.abs(dy) < 40 || isDesktopView()) return;
        if (dy < 0 && panelState === 'peek') setPanelState('open');
        else if (dy > 0 && panelState === 'open') (panelMode === 'detail' || legacyActive()) ? setPanelState('peek') : closePanel();
        else if (dy > 0 && panelState === 'peek' && panelMode === 'detail' && !legacyActive()) closePanel();
    }, { passive: true });
}
