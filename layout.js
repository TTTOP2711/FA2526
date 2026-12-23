// ==================== LAYOUT: MENÜLEISTE, PANEL, KARTENOPTIONEN, ANSICHT (Phase 3) ====================
// Aufbau: Karte als Vollbild-Hintergrund, darüber Suchleiste (oben), Kartenoptionen (Seite),
// Menüleiste (unten) und ein Panel. Das Panel ist mobil ein Bottom Sheet, am Desktop eine Seitenleiste.
// Welche Ansicht aktiv ist, steht als Klasse "view-mobile" oder "view-desktop" am <html>-Element
// (gesetzt von window.applyViewMode im <head> der index.html).

let panelState = 'closed';      // 'closed' | 'peek' (nur Kopfzeile, nur mobil) | 'open'
let panelLegacyOpen = false;    // Panel wurde automatisch für eine alte Funktion (Tourpaket, Strecke, ...) geöffnet
let exploreFilter = 'all';
let panelMode = 'explore';      // 'explore' (Liste) | 'detail' (Detailansicht eines Objekts)
let toastTimer = null;

// Bereiche der alten Seitenleiste, die ihre Sichtbarkeit selbst über style.display steuern
const LEGACY_SECTIONS = ['activeGroupInfo', 'activeRouteInfo', 'activeSingleMarkerInfo', 'markerDetailsView'];

function isDesktopView() {
    return document.documentElement.classList.contains('view-desktop');
}

// ---------- Ansicht: automatisch / mobil / desktop ----------
function setViewMode(mode) {
    try { localStorage.setItem('mtb_view_mode', mode); } catch (e) { /* z.B. privater Modus */ }
    window.applyViewMode();
    updateViewSwitch();
    syncPanelClasses();
}

function updateViewSwitch() {
    let mode = 'auto';
    try { mode = localStorage.getItem('mtb_view_mode') || 'auto'; } catch (e) { /* ignorieren */ }
    document.querySelectorAll('#viewSwitch button').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
}

// ---------- Panel ----------
function syncPanelClasses() {
    const panel = document.getElementById('panel');
    const desktop = isDesktopView();
    // Am Desktop gibt es keinen Peek-Zustand: "peek" wird wie "open" angezeigt
    panel.classList.toggle('open', panelState === 'open' || (desktop && panelState === 'peek'));
    panel.classList.toggle('peek', !desktop && panelState === 'peek');
}

function setPanelState(state, title) {
    panelState = state;
    if (title) document.getElementById('panelTitle').textContent = title;
    syncPanelClasses();
    refreshNavActive();
}

function closePanel(event) {
    if (event) event.stopPropagation();   // Klick auf ✕ soll nicht zusätzlich die Kopfzeile umschalten
    panelLegacyOpen = false;
    if (panelMode === 'detail') leaveDetail();   // Auswahl auf der Karte aufheben
    setPanelState('closed');
}

function togglePanelPeek() {
    if (panelState === 'peek') setPanelState('open');
    else if (panelState === 'open' && !isDesktopView()) setPanelState('peek');
}

// ---------- Menüleiste ----------
function navTo(name) {
    closeLayerPanel();
    if (name !== 'more') closeMoreMenu();

    if (name === 'map') {
        closePanel();
    } else if (name === 'list') {
        if (legacyActive()) setPanelState('open');                                  // laufende Aktion: Panel aufklappen
        else if (panelState !== 'closed' && panelMode === 'explore') closePanel();  // nochmal tippen = schließen
        else {
            if (panelMode === 'detail') leaveDetail();                              // von der Detailansicht zur Liste
            setPanelState('open', 'Entdecken');
        }
    } else if (name === 'add') {
        showToast('📍 Tippe auf die Karte, um einen Punkt oder eine Strecke vorzuschlagen.', 5000);
    } else if (name === 'news') {
        showToast('📰 Aktuelles kommt bald.');
    } else if (name === 'more') {
        toggleMoreMenu();
    }
}

function refreshNavActive() {
    const moreOpen = document.getElementById('moreMenu').classList.contains('open');
    const active = moreOpen ? 'more' : (panelState !== 'closed' && !panelLegacyOpen && panelMode === 'explore' ? 'list' : 'map');
    document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.nav === active));
}

function toggleMoreMenu() {
    document.getElementById('moreMenu').classList.toggle('open');
    refreshNavActive();
}

function closeMoreMenu() {
    document.getElementById('moreMenu').classList.remove('open');
    refreshNavActive();
}

function toggleLayerPanel() {
    closeMoreMenu();
    document.getElementById('layerPanel').classList.toggle('open');
}

function closeLayerPanel() {
    document.getElementById('layerPanel').classList.remove('open');
}

function showToast(message, ms) {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), ms || 3500);
}

// ---------- Alte Seitenleisten-Bereiche (Tourpaket, Strecke zeichnen, Marker-Details) ----------
function legacySectionShown(id) {
    const el = document.getElementById(id);
    return !!el && el.style.display === 'block';
}

function legacyActive() {
    return LEGACY_SECTIONS.some(legacySectionShown);
}

function legacyPanelTitle() {
    if (legacySectionShown('markerDetailsView')) return 'Details';
    if (legacySectionShown('activeGroupInfo')) return '📦 Tourpaket: ' + document.getElementById('activeGroupNameSidebar').textContent;
    if (legacySectionShown('activeRouteInfo')) return '🛤️ Strecke zeichnen';
    return '📍 Neuer Marker';
}

// Wird aufgerufen, sobald einer der alten Bereiche ein- oder ausgeblendet wird
function onLegacySectionsChanged() {
    const active = legacyActive();
    if (active && panelMode === 'detail') leaveDetail();   // eine alte Funktion übernimmt das Panel
    applyPanelSections();
    if (active) {
        const first = !panelLegacyOpen;   // gerade erst übernommen (Liste oder Detailansicht war offen oder Panel zu)
        panelLegacyOpen = true;
        // mobil nur die Kopfzeile zeigen, damit die Karte frei bleibt (Marker-Details klappen ganz auf)
        const full = isDesktopView() || legacySectionShown('markerDetailsView');
        if (first || panelState === 'closed') setPanelState(full ? 'open' : 'peek', legacyPanelTitle());
        else if (full && panelState === 'peek') setPanelState('open', legacyPanelTitle());
        else document.getElementById('panelTitle').textContent = legacyPanelTitle();
    } else if (panelLegacyOpen) {
        panelLegacyOpen = false;
        setPanelState('closed');
    }
}

// ---------- Liste "Entdecken" ----------
function exploreRows() {
    const published = list => list.filter(d => !d.status || d.status === 'published');
    const rows = [];
    published(modelData.places).forEach(p => {
        if (p.kind === 'shop') {
            rows.push({ cat: 'shop', type: 'place', id: p.id, icon: shopType.icon, name: p.name, sub: 'Werkstatt' });
        } else {
            const s = placeStyle(p), st = computePlaceStats(p.id);
            rows.push({ cat: 'park', type: 'place', id: p.id, icon: s.icon, name: p.name,
                sub: `${s.name} · ${st.trailCount} Strecken` + (st.totalLengthM ? ' · ' + formatLength(st.totalLengthM) : '') });
        }
    });
    published(modelData.trails).forEach(t => {
        rows.push({ cat: 'trail', type: 'trail', id: t.id, icon: '🚵', name: t.name, sub: `${getDifficultyLabel(t.difficulty)} · ${formatLength(t.lengthM)}` });
    });
    return rows.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'de'));
}

function renderExploreList() {
    const list = document.getElementById('exploreList');
    if (!list) return;
    const all = exploreRows();
    const rows = all.filter(r => exploreFilter === 'all' || r.cat === exploreFilter);
    document.querySelectorAll('#exploreChips .chip').forEach(c => c.classList.toggle('active', c.dataset.filter === exploreFilter));

    if (rows.length === 0) {
        list.innerHTML = `<p class="explore-empty">${all.length ? 'Nichts in dieser Kategorie.' : 'Noch keine Einträge.'}</p>`;
        return;
    }
    list.innerHTML = rows.map(r =>
        `<button class="explore-item" data-type="${r.type}" data-id="${escapeHtml(r.id)}">` +
            `<span class="explore-icon">${r.icon}</span>` +
            `<span class="explore-text"><strong>${escapeHtml(r.name)}</strong><small>${r.sub}</small></span>` +
            `<span class="explore-arrow">›</span></button>`).join('');
}

// ---------- Start ----------
function initLayout() {
    window.addEventListener('resize', () => { window.applyViewMode(); syncPanelClasses(); });
    updateViewSwitch();

    // Klick auf Liste und Filter
    document.getElementById('exploreList').addEventListener('click', e => {
        const row = e.target.closest('.explore-item');
        if (!row) return;
        selectItem(row.dataset.type, row.dataset.id);
    });
    document.getElementById('exploreChips').addEventListener('click', e => {
        const chip = e.target.closest('.chip');
        if (!chip) return;
        exploreFilter = chip.dataset.filter;
        renderExploreList();
    });

    // Kartenansicht gewählt → Auswahlfeld wieder schließen
    document.querySelectorAll('.layer-btn').forEach(b => b.addEventListener('click', closeLayerPanel));

    // Klick irgendwo sonst (auch auf die Karte) schließt Auswahlfeld und Mehr-Menü
    document.addEventListener('click', e => {
        if (!e.target.closest('.map-side-controls')) closeLayerPanel();
        if (!e.target.closest('#moreMenu') && !e.target.closest('[data-nav="more"]')) closeMoreMenu();
    });

    // Alte Bereiche beobachten, damit das Panel automatisch erscheint, wenn sie gebraucht werden
    const observer = new MutationObserver(onLegacySectionsChanged);
    LEGACY_SECTIONS.forEach(id => {
        const el = document.getElementById(id);
        if (el) observer.observe(el, { attributes: true, attributeFilter: ['style'] });
    });
    onLegacySectionsChanged();
    renderExploreList();
    initSheet();   // Detailansicht (sheet.js)
}

// ---------- Darstellung: Liste, Detailansicht oder alte Funktion ----------
function setPanelMode(mode) {
    panelMode = mode;
    applyPanelSections();
}

function applyPanelSections() {
    const legacy = legacyActive();
    document.getElementById('exploreSection').style.display = (!legacy && panelMode === 'explore') ? '' : 'none';
    document.getElementById('detailSection').style.display = (!legacy && panelMode === 'detail') ? '' : 'none';
    document.getElementById('panel').classList.toggle('detail-mode', !legacy && panelMode === 'detail');
}

// Detailansicht verlassen: Auswahl auf der Karte aufheben, Liste wieder anzeigen
function leaveDetail() {
    sheetItem = null;
    sheetStack = [];
    destroySheetMap();
    clearSelection();
    document.getElementById('panelTitle').textContent = 'Entdecken';
    setPanelMode('explore');
}
