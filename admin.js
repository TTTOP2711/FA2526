// ==================== ADMIN: LOGIN, DASHBOARD, MARKER VERWALTEN, BACKUP ====================

function deleteMarker(id) {
    if (!confirm('Marker wirklich löschen?\n\n⚠️ Nur als Admin: Dies löscht den Marker dauerhaft!')) {
        return;
    }

    const marker = markers.find(m => m.id === id);

    if (!marker) {
        console.error('❌ Marker nicht gefunden!');
        return;
    }

    // SOFORT aus lokalem Array entfernen
    markers = markers.filter(m => m.id !== id);

    // Alle UIs sofort aktualisieren
    saveMarkersToStorage();
    reloadMap();
    updateMarkerList();

    // Admin-Liste SOFORT und DIREKT aktualisieren
    const adminDashboard = document.getElementById('adminDashboard');

    if (adminDashboard && adminDashboard.classList.contains('active')) {
        updateAdminMarkerList();

        // FORCE UPDATE - setze totalMarkerCount nochmal
        const countElement = document.getElementById('totalMarkerCount');
        if (countElement) {
            countElement.textContent = markers.length;
        }
    }

    // Auch aus Firebase löschen (im Hintergrund)
    if (db && marker.firebaseId) {
        db.collection('markers').doc(marker.firebaseId).delete()
            .catch(error => {
                console.error('❌ Firebase Lösch-Fehler:', error);
            });
    }
}

// ==================== ADMIN FUNKTIONEN ====================

// Admin-Login über Firebase Authentication (E-Mail + Passwort).
// WICHTIG: Die eigentliche Sicherheit liegen in den Firestore-Regeln, nicht in diesem Browser-Code.
function showAdminLogin() {
    // Schon angemeldet (die Anmeldung bleibt nach dem Neuladen erhalten)? Dann direkt ins Dashboard
    if (isAdminLoggedIn) {
        openAdminDashboard();
        return;
    }
    document.getElementById('adminLoginOverlay').classList.add('active');
    document.getElementById('adminPasswordInput').value = '';
    document.getElementById('adminEmailInput').focus();
}

function closeAdminLogin() {
    document.getElementById('adminLoginOverlay').classList.remove('active');
}

async function adminSignIn() {
    if (!auth) {
        alert('⚠️ Anmeldung nicht verfügbar: Firebase Authentication konnte nicht geladen werden.');
        return;
    }
    const email = document.getElementById('adminEmailInput').value.trim();
    const password = document.getElementById('adminPasswordInput').value;
    if (!email || !password) {
        alert('⚠️ Bitte E-Mail und Passwort eingeben.');
        return;
    }
    try {
        await auth.signInWithEmailAndPassword(email, password);
        isAdminLoggedIn = true;
        closeAdminLogin();
        openAdminDashboard();
    } catch (error) {
        console.error('Login-Fehler:', error.code);
        alert(error.code === 'auth/too-many-requests'
            ? '⚠️ Zu viele Versuche. Bitte warte kurz und probiere es dann nochmal.'
            : '❌ Anmeldung fehlgeschlagen. Bitte E-Mail und Passwort prüfen.');
        document.getElementById('adminPasswordInput').value = '';
    }
}

async function adminSignOut() {
    try {
        if (auth) await auth.signOut();
    } catch (error) {
        console.error('Abmelden fehlgeschlagen:', error);
    }
    isAdminLoggedIn = false;
    if (suggestionsUnsubscribe) { suggestionsUnsubscribe(); suggestionsUnsubscribe = null; }
    markerSuggestions = [];
    closeAdminDashboard();
}

function openAdminDashboard() {
    loadSuggestionsFromStorage();
    document.getElementById('adminDashboard').classList.add('active');
    updateAdminDashboard();
    loadPageViewStats(); // Lade Besucher-Statistiken
}

function closeAdminDashboard() {
    document.getElementById('adminDashboard').classList.remove('active');
}

function switchAdminTab(tabName) {
    // Tabs umschalten
    document.querySelectorAll('.admin-tab').forEach(tab => tab.classList.remove('active'));
    document.querySelectorAll('.admin-tab-content').forEach(content => content.classList.remove('active'));

    // Tab-Button aktivieren (mit Fehlerbehandlung für programmatische Aufrufe)
    const tabButton = Array.from(document.querySelectorAll('.admin-tab')).find(btn => 
        btn.textContent.includes(tabName === 'suggestions' ? 'Vorschläge' : 
                                 tabName === 'markers' ? 'Alle Marker' : 
                                 tabName === 'stats' ? 'Statistiken' : 
                                 tabName === 'datamodel' ? 'Datenmodell' : 'Backup')
    );
    if (tabButton) {
        tabButton.classList.add('active');
    }

    document.getElementById('tab-' + tabName).classList.add('active');

    if (tabName === 'markers') {
        updateAdminMarkerList();
    } else if (tabName === 'stats') {
        // Content-Statistiken aktualisieren
        document.getElementById('statsMarkerCount').textContent = markers.length;
        document.getElementById('statsSuggestionCount').textContent = markerSuggestions.filter(s => s.status === 'pending').length;

        // Tourpakete zählen (Marker mit groupId)
        const uniqueGroups = new Set(markers.filter(m => m.groupId).map(m => m.groupId));
        document.getElementById('statsTourpaketCount').textContent = uniqueGroups.size;
    } else if (tabName === 'datamodel') {
        renderDataModelTab();
    }
}

function updateAdminDashboard() {
    // Vorschläge aktualisieren
    const suggestionsList = document.getElementById('suggestionsList');
    const pendingSuggestions = markerSuggestions
        .filter(s => s.status === 'pending')
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)); // Neueste zuerst

    document.getElementById('suggestionCount').textContent = pendingSuggestions.length;

    if (pendingSuggestions.length === 0) {
        suggestionsList.innerHTML = '<p style="color: #999; text-align: center; padding: 2rem;">Keine neuen Vorschläge</p>';
        return;
    }

    suggestionsList.innerHTML = pendingSuggestions.map(s => {
        if (s.kind === 'new') return renderNewSuggestionCard(s);   // neue Vorschläge aus dem Assistenten (admin-new.js)

        // Tourpaket-Vorschlag
        if (s.type === 'tourpaket') {
            return `
                <div class="suggestion-card" style="border: 2px solid var(--accent-orange);">
                    <div class="suggestion-header">
                        <div>
                            <div class="suggestion-title">📦 Tourpaket: ${escapeHtml(s.name)}</div>
                            <div style="font-size: 0.9rem; color: #666; margin-top: 0.3rem;">
                                ${s.items.length} Elemente im Paket
                            </div>
                        </div>
                        <span class="suggestion-badge badge-pending">Ausstehend</span>
                    </div>

                    ${s.description ? `<p style="margin: 0.5rem 0;"><strong>Beschreibung:</strong> ${escapeHtml(s.description)}</p>` : ''}
                    <p style="font-size: 0.85rem; color: #999; margin: 0.5rem 0;">Eingereicht: ${new Date(s.createdAt).toLocaleString('de-DE')}</p>

                    <div style="margin-top: 1rem;">
                        <strong style="display: block; margin-bottom: 1rem;">Enthaltene Elemente:</strong>

                        ${s.items.map((item, idx) => {
                            const typeConfig = markerTypes[item.type];
                            let coordInfo;
                            if (item.isRoute && item.pointsString) {
                                const pointCount = item.pointsString.split('|').length;
                                coordInfo = `${pointCount} Wegpunkte`;
                            } else if (item.isRoute && item.points) {
                                coordInfo = `${item.points.length} Wegpunkte`;
                            } else {
                                coordInfo = `📍 ${item.lat.toFixed(5)}, ${item.lng.toFixed(5)}`;
                            }

                            return `
                                <div style="background: white; border: 1px solid #ddd; border-radius: 8px; padding: 1rem; margin-bottom: 1rem;">
                                    <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 0.5rem;">
                                        <div>
                                            <strong style="font-size: 1.1rem;">${typeConfig.icon} ${escapeHtml(item.name)}</strong>
                                            <div style="font-size: 0.9rem; color: #666; margin-top: 0.3rem;">
                                                ${typeConfig.name} • ${coordInfo}
                                            </div>
                                        </div>
                                        <span style="background: var(--light-beige); padding: 0.3rem 0.6rem; border-radius: 4px; font-size: 0.8rem; font-weight: 600;">
                                            #${idx + 1}
                                        </span>
                                    </div>

                                    ${item.difficulty ? `<p style="margin: 0.5rem 0;"><strong>Schwierigkeit:</strong> ${getDifficultyLabel(item.difficulty)}</p>` : ''}
                                    ${item.description ? `<p style="margin: 0.5rem 0;"><strong>Beschreibung:</strong> ${escapeHtml(item.description)}</p>` : ''}
                                    ${item.address && item.address.full ? `<p style="margin: 0.5rem 0;"><strong>📍 Adresse:</strong> ${escapeHtml(item.address.full)}</p>` : ''}

                                    <div style="display: flex; gap: 0.5rem; margin-top: 1rem;">
                                        <button class="btn btn-approve" onclick="approveTourpaketItem(${s.id}, ${idx})" style="flex: 1;">
                                            ✅ Annehmen
                                        </button>
                                        <button class="btn btn-reject" onclick="rejectTourpaketItem(${s.id}, ${idx})" style="flex: 1;">
                                            ❌ Ablehnen
                                        </button>
                                        <button class="btn btn-secondary" onclick="previewTourpaketItem(${s.id}, ${idx})" style="flex: 0.8;">
                                            👁️ Vorschau
                                        </button>
                                    </div>
                                </div>
                            `;
                        }).join('')}
                    </div>

                    <div style="margin-top: 1.5rem; padding-top: 1rem; border-top: 2px solid #ddd;">
                        <strong style="display: block; margin-bottom: 0.5rem;">Gesamtes Tourpaket:</strong>
                        <div style="display: flex; gap: 0.5rem;">
                            <button class="btn btn-secondary" onclick="previewTourpaket(${s.id})" style="flex: 1;">
                                👁️ Alle auf Karte zeigen
                            </button>
                            <button class="btn btn-approve" onclick="approveTourpaket(${s.id})" style="flex: 1;">
                                ✅ Alles annehmen
                            </button>
                            <button class="btn btn-reject" onclick="rejectSuggestion(${s.id})" style="flex: 1;">
                                ❌ Alles ablehnen
                            </button>
                        </div>
                    </div>
                </div>
            `;
        }

        // Normaler Marker-Vorschlag
        const typeConfig = markerTypes[s.type];
        let coordInfo;
        if (s.isRoute && s.pointsString) {
            const pointCount = s.pointsString.split('|').length;
            coordInfo = `${pointCount} Wegpunkte`;
        } else if (s.isRoute && s.points) {
            coordInfo = `${s.points.length} Wegpunkte`;
        } else {
            coordInfo = `${s.lat.toFixed(5)}, ${s.lng.toFixed(5)}`;
        }

        return `
            <div class="suggestion-card">
                <div class="suggestion-header">
                    <div>
                        <div class="suggestion-title">${typeConfig.icon} ${escapeHtml(s.name)}</div>
                        <div style="font-size: 0.9rem; color: #666; margin-top: 0.3rem;">
                            ${typeConfig.name} • ${coordInfo}
                        </div>
                    </div>
                    <span class="suggestion-badge badge-pending">Ausstehend</span>
                </div>

                ${s.difficulty ? `<p><strong>Schwierigkeit:</strong> ${getDifficultyLabel(s.difficulty)}</p>` : ''}
                ${s.description ? `<p><strong>Beschreibung:</strong> ${escapeHtml(s.description)}</p>` : ''}
                ${s.address && s.address.full ? `<p><strong>📍 Adresse:</strong> ${escapeHtml(s.address.full)}</p>` : ''}
                <p style="font-size: 0.85rem; color: #999;">Eingereicht: ${new Date(s.createdAt).toLocaleString('de-DE')}</p>

                <div class="suggestion-actions">
                    <button class="btn btn-approve" onclick="approveSuggestion(${s.id})">✅ Annehmen</button>
                    <button class="btn btn-reject" onclick="rejectSuggestion(${s.id})">❌ Ablehnen</button>
                    <button class="btn btn-primary" onclick="previewSuggestion(${s.id})" style="flex: 0.5;">👁️ Vorschau</button>
                </div>
            </div>
        `;
    }).join('');
}

function updateAdminMarkerList() {
    const list = document.getElementById('adminMarkerList');
    document.getElementById('totalMarkerCount').textContent = markers.length;

    if (markers.length === 0) {
        list.innerHTML = '<p style="color: #999; text-align: center; padding: 2rem;">Keine Marker vorhanden</p>';
        return;
    }

    // Sortiere nach Bestätigungsdatum (neueste zuerst)
    const sortedMarkers = [...markers].sort((a, b) => {
        const dateA = new Date(a.approvedAt || a.createdAt || 0);
        const dateB = new Date(b.approvedAt || b.createdAt || 0);
        return dateB - dateA;
    });

    list.innerHTML = sortedMarkers.map(m => {
        const t = markerTypes[m.type];
        const coordDisplay = m.isRoute ? `${m.points.length} Wegpunkte` : `📍 ${m.lat.toFixed(4)}, ${m.lng.toFixed(4)}`;
        const approvalDate = m.approvedAt ? new Date(m.approvedAt).toLocaleString('de-DE', { 
            year: 'numeric', month: '2-digit', day: '2-digit' 
        }) : '';

        return `
            <div class="marker-item" style="cursor: default;">
                <div class="marker-item-header">
                    <span class="marker-item-title">${escapeHtml(m.name)}</span>
                    <span class="marker-item-type">${t.icon}</span>
                </div>
                <div class="marker-item-coords">${coordDisplay}</div>
                ${approvalDate ? `<div style="font-size: 0.75rem; color: #999; margin-top: 0.3rem;">✓ ${approvalDate}</div>` : ''}
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; margin-top: 0.5rem;">
                    <button class="btn btn-secondary" onclick="editMarker(${m.id})" style="padding: 0.5rem; font-size: 0.85rem;">✏️ Bearbeiten</button>
                    <button class="delete-marker-btn" onclick="deleteMarker(${m.id})" style="padding: 0.5rem; font-size: 0.85rem;">🗑️ Löschen</button>
                </div>
            </div>
        `;
    }).join('');
}

// ==================== ADMIN: MARKER BEARBEITEN ====================
// NOTIZ: Diese Funktion ermöglicht dem Admin bestehende Marker zu editieren
// Workflow: Admin klickt "✏️ Bearbeiten" → Modal mit vorausgefüllten Feldern → Speichern
function editMarker(id) {
    // Array.find() = sucht erstes Element das die Bedingung erfüllt
    const marker = markers.find(m => m.id === id);
    if (!marker) {
        alert('Marker nicht gefunden!');
        return;
    }

    // Setze Edit-Modus durch globale Variable
    // NOTIZ: editingMarkerId wird später in saveMarkerChanges() geprüft
    editingMarkerId = id;

    // Admin-Dashboard schließen
    closeAdminDashboard();

    // Modal öffnen und Felder vorausfüllen
    // NOTIZ: classList.add('active') = fügt CSS-Klasse hinzu → macht Modal sichtbar
    document.getElementById('markerModal').classList.add('active');

    // Name und Beschreibung vorausfüllen
    // NOTIZ: .value = setzt den Inhalt eines Input-Feldes
    // || '' = Fallback falls Feld leer ist (verhindert "undefined" im Input)
    document.getElementById('markerName').value = marker.name || '';
    document.getElementById('markerDescription').value = marker.description || '';

    // Typ setzen
    // NOTIZ: Spread Operator {...marker} = erstellt Kopie des Objekts
    // Wichtig: Änderungen am tempMarkerData ändern nicht das Original!
    tempMarkerData = { ...marker };
    const typeConfig = markerTypes[marker.type];
    document.getElementById('selectedTypeLabel').textContent = `${typeConfig.icon} ${typeConfig.name}`;

    // Schwierigkeit setzen falls vorhanden
    if (['startpoint', 'route'].includes(marker.type)) {
        document.getElementById('difficultyGroup').style.display = 'block';
        if (marker.difficulty) {
            document.getElementById('markerDifficulty').value = marker.difficulty;
        }
    } else {
        document.getElementById('difficultyGroup').style.display = 'none';
    }

    // Buttons anpassen für Edit-Modus
    const sendBtn = document.getElementById('sendEmailBtn');
    const addGroupBtn = document.getElementById('addToGroupBtn');

    sendBtn.style.display = 'inline-block';
    sendBtn.textContent = '💾 Änderungen speichern';
    sendBtn.onclick = () => saveMarkerChanges();

    addGroupBtn.style.display = 'none';

    // Modal-Titel ändern
    const modalTitle = document.querySelector('#markerModal h2');
    if (modalTitle) {
        modalTitle.textContent = '✏️ Marker bearbeiten';
    }

    // Sidebar für einzelnen Marker aktualisieren
    updateSingleMarkerInfo();
}

// ==================== ADMIN: ÄNDERUNGEN SPEICHERN ====================
// NOTIZ: Diese Funktion speichert die bearbeiteten Marker-Daten
// Muss sowohl lokales Array ALS AUCH Firebase aktualisieren!
function saveMarkerChanges() {
    if (!editingMarkerId) return;

    // Geänderte Werte aus Formular auslesen
    const name = document.getElementById('markerName').value.trim();
    const description = document.getElementById('markerDescription').value.trim();
    const difficulty = document.getElementById('markerDifficulty').value;

    // Validierung
    if (!name) {
        alert('⚠️ Bitte gib einen Namen ein!');
        return;
    }

    // Marker in Array finden und aktualisieren
    // NOTIZ: findIndex() = gibt Index (Position) des Elements zurück, nicht das Element selbst
    // Wichtig für direktes Aktualisieren: markers[index].name = ...
    const markerIndex = markers.findIndex(m => m.id === editingMarkerId);
    if (markerIndex === -1) {
        alert('❌ Marker nicht gefunden!');
        return;
    }

    // Update Marker-Daten im lokalen Array
    // NOTIZ: Direkte Manipulation des Array-Elements
    markers[markerIndex].name = name;
    markers[markerIndex].description = description;
    if (['startpoint', 'route'].includes(markers[markerIndex].type)) {
        markers[markerIndex].difficulty = difficulty;
    }

    // In Firebase aktualisieren
    // NOTIZ: .update() statt .add() → ändert bestehendes Dokument
    // WICHTIG: firebaseId verwenden (nicht die lokale id!)
    if (db) {
        const markerDoc = markers[markerIndex];
        const updateData = {
            name: name,
            description: description
        };

        if (['startpoint', 'route'].includes(markerDoc.type)) {
            updateData.difficulty = difficulty;
        }

        // Prüfe ob Firebase-ID vorhanden ist
        const docId = markerDoc.firebaseId || markerDoc.id.toString();

        db.collection('markers').doc(docId).update(updateData)
            .then(() => {
                // 1. Lokalen Storage aktualisieren
                saveMarkersToStorage();

                // 2. Karte aktualisieren (Marker neu rendern)
                reloadMap();
                updateMarkerList();

                // 3. ERST Modal schließen und Edit-Modus beenden
                closeModal();
                editingMarkerId = null;

                // 4. Kurze Verzögerung, dann Admin-Dashboard öffnen + Erfolgs-Meldung
                // NOTIZ: setTimeout verhindert UI-Kollisionen zwischen Modal-Schließen und Dashboard-Öffnen
                setTimeout(() => {
                    openAdminDashboard();
                    setTimeout(() => {
                        switchAdminTab('markers');
                        // Erfolgs-Meldung ERST ganz am Ende
                        alert('✅ Marker erfolgreich aktualisiert!');
                    }, 50);
                }, 100);
            })
            .catch(error => {
                console.error('Fehler beim Aktualisieren:', error);
                console.error('Document ID war:', docId);

                // Auch bei Fehler lokal speichern
                saveMarkersToStorage();
                reloadMap();
                updateMarkerList();

                // Modal schließen
                closeModal();
                editingMarkerId = null;

                // Zurück zum Admin-Dashboard
                setTimeout(() => {
                    openAdminDashboard();
                    setTimeout(() => {
                        switchAdminTab('markers');
                        // Error-Meldung am Ende
                        alert('⚠️ Lokal aktualisiert, aber Firebase-Fehler:\n' + error.message);
                    }, 50);
                }, 100);
            });
    } else {
        // Offline: Nur lokal speichern
        saveMarkersToStorage();
        reloadMap();
        updateMarkerList();

        // Modal schließen
        closeModal();
        editingMarkerId = null;

        // Zurück zum Admin-Dashboard
        setTimeout(() => {
            openAdminDashboard();
            setTimeout(() => {
                switchAdminTab('markers');
                // Erfolgs-Meldung am Ende
                alert('✅ Marker lokal aktualisiert!');
            }, 50);
        }, 100);
    }
}

function exportMarkersAdmin() {
    if (markers.length === 0) {
        alert('⚠️ Keine Marker zum Exportieren!');
        return;
    }

    let csv = 'name,coordinates,type,difficulty,description,groupId,groupName\n';
    markers.forEach(m => {
        let coords;
        if (m.isRoute && m.points) {
            coords = m.points.map(p => `${p[0]}/${p[1]}`).join('|');
        } else {
            coords = `${m.lat},${m.lng}`;
        }
        csv += `"${escapeHtml(m.name)}","${coords}",${m.type},${m.difficulty || 'medium'},"${m.description || ''}",${m.groupId || ''},${m.groupName || ''}\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `mtb-backup-${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    alert('✅ Backup erstellt und heruntergeladen!');
}

function importMarkersAdmin() {
    const fileInput = document.getElementById('adminImportFile');
    const file = fileInput.files[0];

    if (!file) {
        alert('⚠️ Bitte wähle eine CSV-Datei aus!');
        return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
        try {
            const csv = event.target.result;
            const lines = csv.split('\n').filter(line => line.trim());

            if (lines.length === 0) throw new Error('CSV-Datei ist leer');

            const dataLines = lines.slice(1);
            if (dataLines.length === 0) throw new Error('CSV enthält keine Daten');

            const confirmed = confirm(
                `${dataLines.length} Marker gefunden.\n\n⚠️ ACHTUNG: Alle bestehenden Marker werden ERSETZT!\n\nFortfahren?`
            );
            if (!confirmed) return;

            // Import-Logik (wie vorher)
            markers = [];
            let successCount = 0;
            let errorCount = 0;

            dataLines.forEach((line, index) => {
                try {
                    const values = line.match(/(".*?"|[^,]+)(?=\s*,|\s*$)/g);
                    if (values) {
                        const cleanValues = values.map(v => v.replace(/^"|"$/g, '').trim());

                        const name = cleanValues[0];
                        const coordsStr = cleanValues[1];
                        const type = cleanValues[2]?.toLowerCase().trim();
                        const difficulty = cleanValues[3]?.toLowerCase().trim() || 'medium';
                        const description = cleanValues[4] || '';
                        const groupId = cleanValues[5] || null;
                        const groupName = cleanValues[6] || null;

                        if (coordsStr.includes('|')) {
                            // Strecke
                            const points = coordsStr.split('|').map(p => {
                                const [lat, lng] = p.split('/').map(parseFloat);
                                return [lat, lng];
                            });

                            markers.push({
                                id: Date.now() + index,
                                name, type, difficulty, description,
                                isRoute: true, points, groupId, groupName,
                                createdAt: new Date().toISOString()
                            });
                        } else {
                            // Punkt
                            const coords = coordsStr.split(',');
                            const lat = parseFloat(coords[0]);
                            const lng = parseFloat(coords[1]);

                            markers.push({
                                id: Date.now() + index,
                                name, lat, lng, type, difficulty, description, groupId, groupName,
                                createdAt: new Date().toISOString()
                            });
                        }
                        successCount++;
                    }
                } catch (error) {
                    errorCount++;
                }
            });

            if (successCount > 0) {
                saveMarkersToStorage();
                reloadMap();
                updateMarkerList();
                updateAdminMarkerList();
            }

            alert(`✅ ${successCount} Marker importiert!${errorCount > 0 ? `\n⚠️ ${errorCount} Fehler` : ''}`);
        } catch (error) {
            alert('❌ Fehler beim Import: ' + error.message);
        }
    };
    reader.readAsText(file);
    fileInput.value = '';
}

// Öffnet das Dashboard erneut (z.B. nach der Vorschau), ohne den Code nochmal abzufragen
function reopenAdminDashboard() {
    if (isAdminLoggedIn) openAdminDashboard();
}

// Vollständiges Backup aller Firestore-Daten als JSON (das CSV-Backup enthält nicht alle Felder)
async function exportFullBackupJSON() {
    if (!db) { alert('⚠️ Keine Firebase-Verbindung – Backup nicht möglich.'); return; }
    try {
        const backup = { exportedAt: new Date().toISOString(), collections: {} };
        for (const name of ['markers', 'suggestions']) {
            const snap = await db.collection(name).get();
            backup.collections[name] = snap.docs.map(d => ({ _id: d.id, ...d.data() }));
        }
        const stats = await db.collection('stats').doc('pageviews').get();
        backup.collections.stats = stats.exists ? [{ _id: 'pageviews', ...stats.data() }] : [];

        const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `mtb-firestore-backup-${new Date().toISOString().split('T')[0]}.json`;
        link.click();
        URL.revokeObjectURL(url);
        alert(`✅ Backup erstellt: ${backup.collections.markers.length} Marker, ${backup.collections.suggestions.length} Vorschläge`);
    } catch (error) {
        console.error('Backup-Fehler:', error);
        alert('❌ Backup fehlgeschlagen: ' + error.message);
    }
}
