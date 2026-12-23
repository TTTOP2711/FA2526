// ==================== KARTE: PARKS, WERKSTÄTTEN, STRECKEN, PUNKTE (Phase 2) ====================
// Zeichnet die Objekte des neuen Datenmodells (modelData) auf die Karte:
//   immer sichtbar:   Parks, Werkstätten und freistehende Strecken (als Symbol, bei vielen zusammengefasst)
//   ab ZOOM_TRAILS:   Strecken als farbige Linien
//   ab ZOOM_POIS:     Punkte (Parkplatz, Gefahrenstelle, ...)
// Die Ebenen werden beim Zoomen nur ein- oder ausgeblendet und nicht neu aufgebaut.

const ZOOM_TRAILS = 12;
const ZOOM_POIS = 14;
const FALLBACK_COLOR = '#6b7280';

// ---------- Ebenen und Echtzeit-Daten ----------
function initModelLayers() {
    legacyLayer = L.layerGroup().addTo(map);   // alte Marker (verschwinden nach der Migration)
    trailsLayer = L.layerGroup();
    poisLayer = L.layerGroup();
    placesCluster = L.markerClusterGroup({
        showCoverageOnHover: false,
        maxClusterRadius: 50,
        iconCreateFunction: cluster => L.divIcon({
            html: `<div class="mtb-cluster">${cluster.getChildCount()}</div>`,
            className: 'mtb-icon',
            iconSize: [44, 44]
        })
    }).addTo(map);

    map.on('zoomend', updateLayerVisibility);
    updateLayerVisibility();
}

function startModelListeners() {
    if (!db) return;
    ['places', 'trails', 'pois'].forEach(key => {
        db.collection(COLLECTIONS[key]).onSnapshot(snapshot => {
            modelData[key] = snapshot.docs.map(d => Object.assign({ id: d.id }, d.data()));
            scheduleModelRender();
        }, error => console.error(`❌ Echtzeit-Listener ${key}:`, error));
    });
}

function scheduleModelRender() {
    clearTimeout(modelRenderTimer);
    modelRenderTimer = setTimeout(renderModelLayers, 50);   // fasst die drei Collections zusammen
}

function setLayerVisible(layer, visible) {
    if (visible && !map.hasLayer(layer)) map.addLayer(layer);
    if (!visible && map.hasLayer(layer)) map.removeLayer(layer);
}

function updateLayerVisibility() {
    const zoom = map.getZoom();
    setLayerVisible(trailsLayer, zoom >= ZOOM_TRAILS);
    setLayerVisible(poisLayer, zoom >= ZOOM_POIS);
}

// ---------- Symbole ----------
function badgeIcon(emoji, color, size, selected) {
    const px = { lg: 42, md: 34, sm: 26 }[size];
    return L.divIcon({
        html: `<div class="mtb-badge mtb-badge-${size}${selected ? ' selected' : ''}" style="background:${color}">${emoji}</div>`,
        className: 'mtb-icon',
        iconSize: [px, px],
        iconAnchor: [px / 2, px / 2],
        popupAnchor: [0, -px / 2]
    });
}

function placeStyle(p) {
    if (p.kind === 'shop') return shopType;
    return lookup(parkTypes, p.parkType, { name: 'Park', icon: '🏞️', color: '#4a7c2c' });
}
function trailColor(t) { return lookup(difficultyColors, t.difficulty, FALLBACK_COLOR); }
function placeIcon(p, sel) { const s = placeStyle(p); return badgeIcon(s.icon, s.color, 'lg', sel); }
function trailIcon(t, sel) { return badgeIcon('🚵', trailColor(t), 'md', sel); }
function poiIcon(o, sel) { const k = lookup(poiKinds, o.kind, poiKinds.highlight); return badgeIcon(k.icon, k.color, 'sm', sel); }

// ---------- Objekte zeichnen ----------
function findItem(type, id) {
    const list = type === 'place' ? modelData.places : type === 'trail' ? modelData.trails : modelData.pois;
    return list.find(d => d.id === id);
}

function renderModelLayers() {
    if (!map || !placesCluster) return;
    const published = list => list.filter(d => !d.status || d.status === 'published');
    const places = published(modelData.places), trails = published(modelData.trails), pois = published(modelData.pois);

    placesCluster.clearLayers();
    trailsLayer.clearLayers();
    poisLayer.clearLayers();
    mapObjects = { place: {}, trail: {}, poi: {}, anchor: {} };

    places.forEach(p => {
        if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) return;
        const marker = L.marker([p.lat, p.lng], { icon: placeIcon(p, false), title: p.name, riseOnHover: true });
        marker.on('click', () => selectItem('place', p.id));
        placesCluster.addLayer(marker);
        mapObjects.place[p.id] = marker;
    });

    trails.forEach(t => {
        const pts = decodePoints(t.pointsString);
        if (pts.length < 2) return;
        const line = L.polyline(pts, { color: trailColor(t), weight: 4, opacity: 0.85, bubblingMouseEvents: false });
        line.on('click', () => selectItem('trail', t.id));
        trailsLayer.addLayer(line);
        mapObjects.trail[t.id] = line;

        if (!t.placeId) {   // freistehende Strecke: Symbol am Start, damit sie auch weit herausgezoomt auffindbar ist
            const anchor = L.marker(pts[0], { icon: trailIcon(t, false), title: t.name });
            anchor.on('click', () => selectItem('trail', t.id));
            placesCluster.addLayer(anchor);
            mapObjects.anchor[t.id] = anchor;
        }
    });

    pois.forEach(o => {
        if (!Number.isFinite(o.lat) || !Number.isFinite(o.lng)) return;
        const marker = L.marker([o.lat, o.lng], { icon: poiIcon(o, false), title: o.name });
        marker.on('click', () => selectItem('poi', o.id));
        poisLayer.addLayer(marker);
        mapObjects.poi[o.id] = marker;
    });

    // Bereits migrierte alte Marker ausblenden, damit nichts doppelt erscheint
    const ids = new Set();
    modelData.places.concat(modelData.trails, modelData.pois)
        .forEach(d => ((d.legacy && d.legacy.markerIds) || []).forEach(id => ids.add(id)));
    const changed = ids.size !== migratedLegacyIds.size;
    migratedLegacyIds = ids;
    if (changed) reloadMap();

    if (selectedItem && !findItem(selectedItem.type, selectedItem.id)) selectedItem = null;
    applySelection();
    if (typeof renderExploreList === 'function') renderExploreList();   // Liste im Panel aktualisieren
    if (typeof refreshSheet === 'function') refreshSheet();             // Detailansicht aktualisieren, falls betroffen
}

// ---------- Auswahl ----------
function isSelected(type, id) {
    return !!selectedItem && selectedItem.type === type && selectedItem.id === id;
}

function isTrailHighlighted(t) {   // ausgewählt oder Teil des ausgewählten Parks
    return isSelected('trail', t.id) || (!!selectedItem && selectedItem.type === 'place' && t.placeId === selectedItem.id);
}

function applySelection() {
    Object.keys(mapObjects.place).forEach(id => mapObjects.place[id].setIcon(placeIcon(findItem('place', id), isSelected('place', id))));
    Object.keys(mapObjects.anchor).forEach(id => mapObjects.anchor[id].setIcon(trailIcon(findItem('trail', id), isSelected('trail', id))));
    Object.keys(mapObjects.poi).forEach(id => mapObjects.poi[id].setIcon(poiIcon(findItem('poi', id), isSelected('poi', id))));
    Object.keys(mapObjects.trail).forEach(id => {
        const t = findItem('trail', id), line = mapObjects.trail[id];
        const sel = isSelected('trail', id), rel = isTrailHighlighted(t);
        line.setStyle({ weight: sel ? 8 : rel ? 6 : 4, opacity: (sel || rel) ? 1 : 0.85 });
        if (rel) line.bringToFront();
    });
}

function clearSelection() {
    selectedItem = null;
    applySelection();
}

function collectItemPoints(type, id) {
    const item = findItem(type, id);
    if (!item) return [];
    let pts = [];
    if (type === 'poi') {
        pts = [[item.lat, item.lng]];
    } else if (type === 'trail') {
        pts = decodePoints(item.pointsString);
        modelData.pois.filter(o => o.parentType === 'trail' && o.parentId === id).forEach(o => pts.push([o.lat, o.lng]));
    } else {
        pts = [[item.lat, item.lng]];
        const trails = modelData.trails.filter(t => t.placeId === id);
        trails.forEach(t => decodePoints(t.pointsString).forEach(p => pts.push(p)));
        const trailIds = new Set(trails.map(t => t.id));
        modelData.pois
            .filter(o => (o.parentType === 'place' && o.parentId === id) || (o.parentType === 'trail' && trailIds.has(o.parentId)))
            .forEach(o => pts.push([o.lat, o.lng]));
    }
    return pts.filter(p => Number.isFinite(p[0]) && Number.isFinite(p[1]));
}

function focusItem(type, id) {
    const pts = collectItemPoints(type, id);
    if (pts.length === 0) return;
    if (pts.length === 1) {
        map.setView(pts[0], Math.max(map.getZoom(), ZOOM_POIS + 1));
        return;
    }
    const bounds = L.latLngBounds(pts);
    const zoom = Math.min(17, Math.max(map.getBoundsZoom(bounds, false, L.point(60, 60)), ZOOM_POIS));
    map.setView(bounds.getCenter(), zoom);   // mindestens ZOOM_POIS, damit Strecken und Punkte sichtbar sind
}

// opts: { push: true } = aus der Detailansicht heraus geöffnet · { back: true } = Zurück-Knopf
function selectItem(type, id, opts) {
    if (!findItem(type, id)) return;
    selectedItem = { type: type, id: id };
    applySelection();
    focusItem(type, id);
    if (typeof openItemSheet === 'function') openItemSheet(type, id, opts);   // Detailansicht (sheet.js)
}

// ---------- Suche nach neuen Objekten ----------
function searchModelItems(lowerQuery) {
    const hit = d => (d.name || '').toLowerCase().includes(lowerQuery) || (d.description || '').toLowerCase().includes(lowerQuery);
    const out = [];
    modelData.places.filter(hit).forEach(p => {
        const s = placeStyle(p);
        out.push({ type: 'item', itemType: 'place', itemId: p.id, icon: s.icon, title: p.name, subtitle: s.name, badge: p.kind === 'shop' ? 'Werkstatt' : 'Park' });
    });
    modelData.trails.filter(hit).forEach(t => {
        out.push({ type: 'item', itemType: 'trail', itemId: t.id, icon: '🚵', title: t.name, subtitle: formatLength(t.lengthM), badge: 'Strecke' });
    });
    modelData.pois.filter(hit).forEach(o => {
        const k = lookup(poiKinds, o.kind, poiKinds.highlight);
        out.push({ type: 'item', itemType: 'poi', itemId: o.id, icon: k.icon, title: o.name, subtitle: k.name, badge: 'Punkt' });
    });
    return out.slice(0, 6);
}
