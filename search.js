// ==================== SUCHE (MARKER, ORTE, KOORDINATEN) ====================

function handleSearchInput(e) {
    const query = e.target.value.trim();

    // Debounce - warte 300ms nach letzter Eingabe
    clearTimeout(searchTimeout);

    if (query.length < 2) {
        closeSearchDropdown();
        return;
    }

    searchTimeout = setTimeout(() => {
        performSearch(query);
    }, 300);
}

// ==================== SUCHE ====================
// NOTIZ: async function = Funktion die asynchron läuft (wartet auf externe Daten)
// Ermöglicht "await" = pausiert Funktion bis Promise fertig ist
// Wichtig bei API-Aufrufen, Datei-Uploads, Datenbank-Queries
async function performSearch(query) {
    const results = [];

    // 1. Koordinaten-Suche
    // NOTIZ: RegEx (Regular Expression) = Muster zum Text-Matching
    // \d+ = eine oder mehr Ziffern, \.? = optionaler Punkt, [,\s]+ = Komma oder Leerzeichen
    const coordMatch = query.match(/(-?\d+\.?\d*)[,\s]+(-?\d+\.?\d*)/);
    if (coordMatch) {
        const lat = parseFloat(coordMatch[1]);
        const lng = parseFloat(coordMatch[2]);
        if (!isNaN(lat) && !isNaN(lng)) {
            results.push({
                type: 'coordinates',
                icon: '📍',
                title: 'Koordinaten',
                subtitle: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
                lat: lat,
                lng: lng,
                zoom: 15
            });
        }
    }

    // 2. Eigene Marker durchsuchen
    const lowerQuery = query.toLowerCase();
    const matchingMarkers = markers.filter(m =>
        m.name.toLowerCase().includes(lowerQuery) ||
        (m.description && m.description.toLowerCase().includes(lowerQuery))
    );

    matchingMarkers.slice(0, 5).forEach(m => {
        const typeConfig = markerTypes[m.type];
        results.push({
            type: 'marker',
            icon: typeConfig.icon,
            title: m.name,
            subtitle: typeConfig.name,
            markerId: m.id,
            isRoute: m.isRoute,
            lat: m.lat,
            lng: m.lng
        });
    });

    // 2b. Neue Objekte (Parks, Werkstätten, Strecken, Punkte)
    searchModelItems(lowerQuery).forEach(r => results.push(r));

    // 3. Geocoding-Suche (Städte/Orte)
    // NOTIZ: fetch() = moderne Web API für HTTP-Requests (ersetzt jQuery.ajax)
    // await = wartet bis fetch() fertig ist (sonst würde Code sofort weiterlaufen!)
    // try/catch = Fehlerbehandlung falls Netzwerk-Fehler auftritt
    try {
        const response = await fetch(
            `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=5&addressdetails=1`,
            {
                headers: {
                    'User-Agent': 'MTB-Trails-App'  // Nominatim erfordert User-Agent
                }
            }
        );

        // NOTIZ: .json() ist auch async → braucht await!
        // Konvertiert Response-Body von JSON-String zu JavaScript-Objekt
        const data = await response.json();

        data.forEach(result => {
            const lat = parseFloat(result.lat);
            const lng = parseFloat(result.lon);

            // Icon basierend auf Typ
            let icon = '📍';
            if (result.type === 'city' || result.class === 'place') icon = '🏙️';
            if (result.type === 'village') icon = '🏘️';
            if (result.type === 'town') icon = '🏘️';
            if (result.class === 'natural') icon = '🏔️';
            if (result.class === 'leisure') icon = '🌲';

            results.push({
                type: 'location',
                icon: icon,
                title: result.name || result.display_name.split(',')[0],
                subtitle: result.display_name,
                lat: lat,
                lng: lng,
                zoom: 12
            });
        });
    } catch (error) {
        console.error('Geocoding-Fehler:', error);
    }

    // Ergebnisse anzeigen
    displaySearchResults(results);
}

function displaySearchResults(results) {
    const dropdown = document.getElementById('searchResultsDropdown');

    if (results.length === 0) {
        dropdown.innerHTML = `
            <div class="search-result-item" style="cursor: default;">
                <div class="search-result-title" style="color: #999;">
                    Keine Ergebnisse gefunden
                </div>
            </div>
        `;
        dropdown.classList.add('active');
        return;
    }

    dropdown.innerHTML = results.map((result, index) => `
        <div class="search-result-item" onclick="selectSearchResult(${index})">
            <span class="search-result-icon">${result.icon}</span>
            <span style="display: inline-block; vertical-align: middle;">
                <div class="search-result-title">
                    ${escapeHtml(result.title)}
                    ${result.type === 'marker' ? '<span class="search-result-type">Eigener Marker</span>' : ''}
                            ${result.type === 'item' ? '<span class="search-result-type" style="background-color: #8b5cf6;">' + result.badge + '</span>' : ''}
                    ${result.type === 'location' ? '<span class="search-result-type" style="background-color: #3b82f6;">Ort</span>' : ''}
                    ${result.type === 'coordinates' ? '<span class="search-result-type" style="background-color: #d97316;">Koordinaten</span>' : ''}
                </div>
                <div class="search-result-subtitle">${escapeHtml(result.subtitle)}</div>
            </span>
        </div>
    `).join('');

    dropdown.classList.add('active');

    // Speichere Ergebnisse für selectSearchResult
    window.searchResults = results;
}

function selectSearchResult(index) {
    const result = window.searchResults[index];

    if (result.type === 'item') {
        selectItem(result.itemType, result.itemId);
    } else if (result.type === 'marker') {
        // Zu eigenem Marker zoomen
        if (result.isRoute) {
            focusMarker(null, null, true, result.markerId);
        } else {
            map.setView([result.lat, result.lng], 15);
        }
    } else {
        // Zu Koordinaten/Ort zoomen
        map.setView([result.lat, result.lng], result.zoom || 12);

        // Temporären Marker setzen
        const tempMarker = L.marker([result.lat, result.lng]).addTo(map);
        tempMarker.bindPopup(`
            <div style="min-width: 150px;">
                <h4 style="margin: 0 0 0.5rem 0;">${result.icon} ${escapeHtml(result.title)}</h4>
                <p style="margin: 0; font-size: 0.85rem;">
                    ${result.lat.toFixed(5)}, ${result.lng.toFixed(5)}
                </p>
            </div>
        `).openPopup();

        // Marker nach 5 Sekunden entfernen
        setTimeout(() => {
            map.removeLayer(tempMarker);
        }, 5000);
    }

    // Dropdown schließen und Input leeren
    closeSearchDropdown();
    document.getElementById('searchInput').value = '';
}

function closeSearchDropdown() {
    document.getElementById('searchResultsDropdown').classList.remove('active');
}
