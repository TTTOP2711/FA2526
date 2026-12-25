// ==================== HINZUFÜGEN: LONG-PRESS, AUSWAHL, KARTEN-WERKZEUGE (Phase 5) ====================
// Ablauf: Long-Press auf die Karte (oder ➕ und dann Tippen) → Auswahl Park / Strecke / Werkstatt → "Weiter"
//         → Assistent (wizard.js). Beim Zeichnen und beim Ort-Wählen übernimmt eine Werkzeugleiste die Karte.

const ADD_TYPES = {
    park:  { icon: '🏞️', name: 'Park' },
    trail: { icon: '🚵', name: 'Strecke' },
    shop:  { icon: '🔧', name: 'Werkstatt' }
};

function isPreviewActive() {
    return currentPreviewId !== null || previewMarker !== null || previewPolyline !== null || previewMarkers.length > 0;
}

function initAdd() {
    drawLayer = L.layerGroup().addTo(map);

    // Long-Press: Leaflet löst "contextmenu" aus (Rechtsklick am Desktop, langes Drücken am Handy)
    map.on('contextmenu', e => {
        if (mapTool || isPreviewActive() || wizardIsOpen()) return;
        openAddMenu(e.latlng);
    });

    document.getElementById('addOptions').addEventListener('click', e => {
        const option = e.target.closest('.add-option');
        if (option) selectAddType(option.dataset.type);
    });
    document.getElementById('addDraftHint').addEventListener('click', e => {
        const btn = e.target.closest('[data-draft]');
        if (!btn) return;
        if (btn.dataset.draft === 'resume') { closeAddMenu(); resumeWizard(); }
        else { clearDraft(); renderDraftHint(); }
    });
    document.getElementById('mapToolBar').addEventListener('click', e => {
        const btn = e.target.closest('[data-tool]');
        if (btn) mapToolAction(btn.dataset.tool);
    });
    initWizard();
}

// ---------- Auswahl: Was soll hier hin? ----------
function pinIcon() {
    return L.divIcon({ html: '<div class="add-pin">📍</div>', className: 'mtb-icon', iconSize: [30, 42], iconAnchor: [15, 40] });
}

function openAddMenu(latlng) {
    closePanel();
    closeAddMenu();
    addMenuLatLng = { lat: latlng.lat, lng: latlng.lng };
    addMenuType = null;
    addPin = L.marker([latlng.lat, latlng.lng], { icon: pinIcon(), interactive: false, keyboard: false }).addTo(map);
    document.getElementById('addCoords').textContent = `${latlng.lat.toFixed(5)}, ${latlng.lng.toFixed(5)}`;
    document.querySelectorAll('#addOptions .add-option').forEach(b => b.classList.remove('selected'));
    document.getElementById('addConfirmBtn').disabled = true;
    renderDraftHint();
    document.getElementById('addMenu').classList.add('open');
}

function closeAddMenu() {
    if (addPin) { map.removeLayer(addPin); addPin = null; }
    addMenuLatLng = null;
    addMenuType = null;
    document.getElementById('addMenu').classList.remove('open');
}

function selectAddType(type) {
    if (!ADD_TYPES[type]) return;
    addMenuType = type;
    document.querySelectorAll('#addOptions .add-option').forEach(b => b.classList.toggle('selected', b.dataset.type === type));
    document.getElementById('addConfirmBtn').disabled = false;
}

function confirmAddMenu() {
    if (!addMenuType || !addMenuLatLng) return;
    if (loadDraft() && !confirm('Es gibt einen gespeicherten Entwurf.\n\nEinen neuen Eintrag beginnen und den Entwurf verwerfen?')) return;
    const type = addMenuType, latlng = addMenuLatLng;
    closeAddMenu();
    startWizard(type, latlng);
}

function renderDraftHint() {
    const hint = document.getElementById('addDraftHint');
    const d = loadDraft();
    hint.innerHTML = d
        ? `<div class="add-draft">📝 Entwurf: <strong>${escapeHtml(draftTitle(d))}</strong> (${escapeHtml(ADD_TYPES[d.type].name)})` +
          `<span><button type="button" data-draft="resume">Fortsetzen</button><button type="button" data-draft="discard">Verwerfen</button></span></div>`
        : '';
}

// ➕ in der Menüleiste: erst den Ort antippen, dann auswählen
function startAddByTap() {
    if (mapTool || wizardIsOpen()) return;
    closePanel();
    closeMoreMenu();
    startPickLocation('📍 Tippe auf die Karte, wo der Eintrag hin soll. (Oder halte die Karte gedrückt.)', ll => openAddMenu(ll), null);
}

// ---------- Karten-Werkzeuge: Ort wählen und Strecke zeichnen ----------
function startPickLocation(text, onPick, onCancel) {
    mapTool = { kind: 'pick', text: text, onPick: onPick, onCancel: onCancel };
    renderMapTool();
}

function startDrawing(points, onDone, onCancel) {
    mapTool = { kind: 'draw', points: points.map(p => [p[0], p[1]]), onDone: onDone, onCancel: onCancel, dirty: false };
    renderMapTool();
    redrawDrawing();
    if (mapTool.points.length) map.panTo(mapTool.points[mapTool.points.length - 1]);
}

function endMapTool() {
    if (drawLayer) drawLayer.clearLayers();
    mapTool = null;
    renderMapTool();
}

function renderMapTool() {
    const bar = document.getElementById('mapToolBar');
    if (!mapTool) { bar.classList.remove('open'); bar.innerHTML = ''; return; }
    if (mapTool.kind === 'pick') {
        bar.innerHTML = `<div class="tool-text">${escapeHtml(mapTool.text)}</div><div class="tool-buttons"><button type="button" data-tool="cancel">✕ Abbrechen</button></div>`;
    } else {
        const n = mapTool.points.length;
        const len = n > 1 ? formatLength(pathLengthMeters(mapTool.points)) : '0 m';
        bar.innerHTML = `<div class="tool-text">🛤️ Tippe auf die Karte, um Punkte zu setzen.<br><strong>${n} ${n === 1 ? 'Punkt' : 'Punkte'} · ${len}</strong></div>` +
            `<div class="tool-buttons">` +
            `<button type="button" data-tool="undo"${n ? '' : ' disabled'}>↩ Letzten Punkt entfernen</button>` +
            `<button type="button" data-tool="clear"${n ? '' : ' disabled'}>🗑️ Von vorne beginnen</button>` +
            `<button type="button" data-tool="cancel">✕ Abbrechen</button>` +
            `<button type="button" class="primary" data-tool="finish"${n > 1 ? '' : ' disabled'}>✓ Fertig</button></div>`;
    }
    bar.classList.add('open');
}

function redrawDrawing() {
    drawLayer.clearLayers();
    if (!mapTool || mapTool.kind !== 'draw') return;
    const pts = mapTool.points;
    if (pts.length > 1) {
        L.polyline(pts, { color: '#ffffff', weight: 8, opacity: 0.9, interactive: false }).addTo(drawLayer);
        L.polyline(pts, { color: '#8b5cf6', weight: 4, interactive: false }).addTo(drawLayer);
    }
    const badge = (label, color, p) => L.marker(p, { interactive: false, keyboard: false, icon: L.divIcon({
        html: `<div class="mtb-badge mtb-badge-sm" style="background:${color}">${label}</div>`, className: 'mtb-icon', iconSize: [26, 26], iconAnchor: [13, 13] }) }).addTo(drawLayer);
    pts.forEach((p, i) => {
        if (i === 0) badge('S', '#10b981', p);
        else if (i === pts.length - 1) badge(String(i + 1), '#8b5cf6', p);
        else L.circleMarker(p, { radius: 4, color: '#ffffff', weight: 2, fillColor: '#8b5cf6', fillOpacity: 1, interactive: false }).addTo(drawLayer);
    });
}

function mapToolAction(action) {
    if (!mapTool) return;
    const tool = mapTool;
    if (action === 'cancel') {
        // Hat man schon gezeichnet, vorher nachfragen (die Zeichnung geht verloren, Vorheriges bleibt erhalten)
        if (tool.kind === 'draw' && tool.dirty && !confirm('Zeichnung verwerfen?\n\nDie gesetzten Punkte gehen verloren.')) return;
        endMapTool();
        if (tool.onCancel) tool.onCancel();
        return;
    }
    if (tool.kind !== 'draw') return;
    if (action === 'undo') { tool.points.pop(); tool.dirty = true; }
    else if (action === 'clear') {
        if (tool.points.length > 2 && !confirm('Alle Punkte löschen und von vorne beginnen?')) return;
        tool.points = [];
        tool.dirty = true;
    } else if (action === 'finish') {
        if (tool.points.length < 2) return;
        const points = tool.points.slice();
        endMapTool();
        tool.onDone(points);
        return;
    }
    redrawDrawing();
    renderMapTool();
}

// Wird von onMapClick aufgerufen. true = der Klick wurde von einem Werkzeug verwendet
function handleMapClickForAdd(e) {
    if (!mapTool) return false;
    const latlng = { lat: e.latlng.lat, lng: e.latlng.lng };
    if (mapTool.kind === 'pick') {
        const tool = mapTool;
        endMapTool();
        tool.onPick(latlng);
    } else {
        mapTool.points.push([latlng.lat, latlng.lng]);
        mapTool.dirty = true;
        redrawDrawing();
        renderMapTool();
    }
    return true;
}
