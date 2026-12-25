// ==================== APP-START UND EVENT-LISTENER ====================

// ==================== APP-START ====================
// NOTIZ: DOMContentLoaded = Event das feuert wenn HTML komplett geladen ist
// WICHTIG: Erst wenn DOM fertig ist, kann man auf HTML-Elemente zugreifen!
// Deshalb wartet der Code hier bis alles geladen ist
document.addEventListener('DOMContentLoaded', () => {
    console.log('DOM geladen - starte Initialisierung');

    // NOTIZ: setTimeout mit 100ms Verzögerung
    // Grund: Gibt Browser Zeit alle externen Scripte (Leaflet, Firebase) zu laden
    setTimeout(() => {
        initMap();                  // Karte initialisieren
        initModelLayers();          // Ebenen für Parks, Strecken, Punkte (neues Datenmodell)
        loadMarkersFromStorage();   // alte Marker aus Firebase/LocalStorage laden
        startModelListeners();      // neue Objekte (places, trails, pois) in Echtzeit laden
        setupEventListeners();      // Event-Listener für Buttons etc. registrieren
        initLayout();               // Menüleiste, Panel, Liste, Ansicht (mobil/desktop)
        initAdd();                  // Long-Press, Auswahl und Assistent zum Hinzufügen
        initAdminNew();             // Admin: neue Vorschläge prüfen
        updateMarkerList();         // Sidebar-Liste aktualisieren

        // Besucher-Zähler erhöhen (für Statistiken)
        trackPageView();

        // Anmeldestatus verfolgen (Firebase merkt sich die Anmeldung auch nach dem Neuladen)
        if (auth) {
            auth.onAuthStateChanged((user) => {
                isAdminLoggedIn = !!user;
            });
        }

        // Admin-Login mit Enter-Taste bestätigen
        ['adminEmailInput', 'adminPasswordInput'].forEach(id => {
            const input = document.getElementById(id);
            if (input) {
                input.addEventListener('keypress', (e) => {
                    if (e.key === 'Enter') adminSignIn();
                });
            }
        });
    }, 100);
});

function setupEventListeners() {
    document.querySelectorAll('.layer-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.layer-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            switchMapLayer(btn.dataset.layer);
        });
    });

    document.getElementById('modalClose').addEventListener('click', closeModal);
    document.getElementById('markerModal').addEventListener('click', (e) => {
        if (e.target.id === 'markerModal') closeModal();
    });

    // Event-Listener für "Auf Karte anzeigen" Button
    const showGroupBtn = document.getElementById('showGroupOnMapBtn');
    if (showGroupBtn) {
        // Entferne alte Listener falls vorhanden
        showGroupBtn.replaceWith(showGroupBtn.cloneNode(true));
        const newShowGroupBtn = document.getElementById('showGroupOnMapBtn');

        newShowGroupBtn.addEventListener('click', function(e) {
            e.preventDefault();
            e.stopPropagation();
            console.log('🖱️ Button geklickt - Event-Listener');
            showGroupOnMap();
        }, { once: false, capture: false });

        console.log('✅ showGroupOnMap Event-Listener registriert');
    }

    const textarea = document.getElementById('markerDescription');
    if (textarea) {
        textarea.addEventListener('input', autoExpandTextarea);
    }

    // Such-Event-Listener
    const searchInput = document.getElementById('searchInput');
    if (searchInput) {
        console.log('✅ Suchfeld gefunden und Event-Listener registriert');
        searchInput.addEventListener('input', handleSearchInput);
        searchInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                const firstResult = document.querySelector('.search-result-item');
                if (firstResult) {
                    firstResult.click();
                }
            }
        });
    } else {
        console.error('❌ Suchfeld nicht gefunden!');
    }

    // Klick außerhalb schließt Dropdown
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.search-container')) {
            closeSearchDropdown();
        }
    });

    // Difficulty Dropdown: Route-Preview bei Änderung aktualisieren
    const difficultySelect = document.getElementById('markerDifficulty');
    if (difficultySelect) {
        difficultySelect.addEventListener('change', () => {
            if (routeMode && routePoints.length > 1) {
                updateRoutePreview();
            }
        });
    }
}
