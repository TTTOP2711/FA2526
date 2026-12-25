// ==================== DATEN LADEN/SPEICHERN (FIREBASE + LOCALSTORAGE) ====================

// ==================== DATEN-SPEICHERUNG ====================
// NOTIZ: LocalStorage = Browser-interner Speicher (bleibt auch nach Browser-Schließen erhalten)
// Speichert Daten als String (deshalb JSON.stringify nötig)
// Vorteil: Offline-Funktionalität! Daten bleiben auch ohne Internet verfügbar
function saveMarkersToStorage() {
    localStorage.setItem('mtb_markers', JSON.stringify(markers));
}

function loadMarkersFromStorage() {
    // Erst von Firebase laden (für alle User gleich)
    if (db) {
        console.log('🔥 Starte Firebase Echtzeit-Listener für Marker...');

        // ECHTZEIT-LISTENER: Aktualisiert automatisch bei Änderungen!
        // NOTIZ: onSnapshot = Realtime Database Feature
        // Immer wenn sich Daten in Firebase ändern, wird diese Funktion automatisch ausgeführt!
        // Das ist der Unterschied zu normalem "get()" das nur einmal lädt
        db.collection('markers')
            .onSnapshot((snapshot) => {
                // NOTIZ für Facharbeit: Dieser Log zeigt dass Realtime-Sync funktioniert
                console.log('🔄 Firebase Realtime-Update:', snapshot.size, 'Marker geladen');

                markers = [];

                snapshot.forEach(doc => {
                    const data = doc.data();

                    // Konvertiere pointsString zurück zu Array
                    // NOTIZ: Firebase kann keine nested Arrays speichern, deshalb String-Format
                    if (data.isRoute && data.pointsString) {
                        data.points = data.pointsString.split('|').map(p => {
                            const [lat, lng] = p.split(',').map(parseFloat);
                            return [lat, lng];
                        });
                    }

                    markers.push({
                        firebaseId: doc.id,
                        ...data
                    });
                });

                // Karte komplett neu laden
                reloadMap();
                updateMarkerList();

                // Admin-Liste auch aktualisieren wenn offen
                const adminDashboard = document.getElementById('adminDashboard');
                if (adminDashboard && adminDashboard.classList.contains('active')) {
                    updateAdminMarkerList();
                }

                // Auch lokal speichern als Backup
                saveMarkersToStorage();
            }, (error) => {
                console.error('❌ Firebase Echtzeit-Listener Fehler:', error);
                // Bei Fehler: Fallback auf LocalStorage
                loadFromLocalStorage();
            });
    } else {
        console.warn('⚠️ Kein Firebase - lade von localStorage');
        // Offline: Von localStorage laden
        loadFromLocalStorage();
    }
}

function loadFromLocalStorage() {
    const stored = localStorage.getItem('mtb_markers');
    if (stored) {
        markers = JSON.parse(stored);
        markers.forEach(m => addMarkerToMap(m));
        updateMarkerList();
        console.log(`📂 ${markers.length} Marker von localStorage geladen`);
    }
}

function saveSuggestionsToStorage() {
    // Lokal speichern (Backup)
    localStorage.setItem('mtb_suggestions', JSON.stringify(markerSuggestions));

    // NICHT zu Firebase schicken - Vorschläge werden direkt beim Erstellen hochgeladen
}

function loadSuggestionsFromStorage() {
    if (!db) {
        // Offline: Aus localStorage laden
        const stored = localStorage.getItem('mtb_suggestions');
        if (stored) {
            markerSuggestions = JSON.parse(stored);
        }
        return;
    }

    // ECHTZEIT-LISTENER für Vorschläge
    if (suggestionsUnsubscribe) suggestionsUnsubscribe();   // alten Listener beenden, sonst stapeln sie sich
    suggestionsUnsubscribe = db.collection('suggestions')
        .where('status', '==', 'pending')
        .onSnapshot((snapshot) => {
            console.log('🔄 Vorschläge-Änderung erkannt von Firebase');
            markerSuggestions = [];

            snapshot.forEach(doc => {
                const data = doc.data();
                // Alte Vorschläge brauchen eine Zahl als ID, denn sie wird in onclick-Attribute geschrieben.
                // Alles andere könnte Schadcode enthalten und wird ignoriert.
                if (data.kind !== 'new') {
                    data.id = Number(data.id);
                    if (!Number.isFinite(data.id)) { console.warn('Vorschlag mit ungültiger ID ignoriert:', doc.id); return; }
                }
                markerSuggestions.push(Object.assign({}, data, { firebaseId: doc.id }));   // firebaseId zuletzt, damit sie nicht überschrieben werden kann
            });

            // Admin-Dashboard aktualisieren wenn offen
            if (document.getElementById('adminDashboard')?.classList.contains('active')) {
                updateAdminDashboard();
            }
        }, (error) => {
            console.error('Fehler beim Laden der Vorschläge:', error);
            // Fallback: localStorage
            const stored = localStorage.getItem('mtb_suggestions');
            if (stored) {
                markerSuggestions = JSON.parse(stored);
            }
        });
}
