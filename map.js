// ==================== KARTE: INITIALISIERUNG, KLICKS, MARKER/STRECKEN ZEICHNEN ====================

function initMap() {
    console.log('Initialisiere Karte...');
    try {
        // NOTIZ: Leaflet.js ist eine Open-Source JavaScript-Bibliothek für interaktive Karten
        // L.map() erstellt die Karte im HTML-Element mit id="map"
        // setView([lat, lng], zoom) setzt die Startposition (hier: Deutschland-Zentrum, Zoom 6)
        map = L.map('map', { zoomControl: false }).setView([51.1657, 10.4515], 6);
        L.control.zoom({ position: 'bottomright' }).addTo(map);   // Zoom-Knöpfe unten rechts (am Handy per CSS ausgeblendet)

        // NOTIZ: Karten-Layer (Tiles) werden von OpenStreetMap geladen
        // Ein Layer ist wie eine "Ebene" - man kann zwischen verschiedenen Ansichten wechseln
        currentLayer = mapLayers.standard;
        currentLayer.addTo(map);

        // Maßstab hinzufügen (zeigt Kilometer-Skala)
        // NOTIZ: Leaflet Controls sind UI-Elemente die auf der Karte platziert werden
        L.control.scale({
            position: 'bottomleft',
            metric: true,
            imperial: false,
            maxWidth: 200
        }).addTo(map);

        // Event-Listener für Kartenklicks
        // NOTIZ: Event-Driven Programming - die Funktion onMapClick wird ausgeführt 
        // wenn der User auf die Karte klickt
        map.on('click', onMapClick);

        // Zoom-Event für dynamische Marker-Größe
        // NOTIZ: Bei jedem Zoom wird updateMarkerSizes aufgerufen um Icons anzupassen
        map.on('zoomend', updateMarkerSizes);

        console.log('Karte erfolgreich initialisiert');
    } catch (error) {
        console.error('Fehler beim Initialisieren der Karte:', error);
    }
}

function switchMapLayer(layerType) {
    if (currentLayer) map.removeLayer(currentLayer);
    currentLayer = mapLayers[layerType];
    currentLayer.addTo(map);
}

function onMapClick(e) {
    // Ist eine Detailansicht offen, schließt der erste Klick nur diese (statt gleich einen Marker zu beginnen)
    if (typeof handleMapClickForSheet === 'function' && handleMapClickForSheet()) return;

    // WICHTIG: Im Vorschau-Modus keine neuen Punkte erlauben!
    if (currentPreviewId !== null || previewMarker !== null || previewPolyline !== null || previewMarkers.length > 0) {
        console.log('⚠️ Vorschau-Modus aktiv - Karten-Klick ignoriert');
        return; // Ignoriere Klicks während Vorschau
    }

    console.log('Karte geklickt:', e.latlng, 'Route-Modus:', routeMode, 'Warte auf Typ:', waitingForType);

    if (routeMode) {
        // Strecken-Modus: Punkt zur Route hinzufügen
        routePoints.push([e.latlng.lat, e.latlng.lng]);
        updateRoutePreview();
        updateRouteInfo(); // Sidebar aktualisieren
        document.getElementById('routePointCountOverlay').textContent = routePoints.length;
        console.log('Route-Punkt hinzugefügt. Gesamt:', routePoints.length);
    } else if (waitingForType) {
        // Warten auf Typ-Auswahl nach Gruppen-Hinzufügen
        if (window.pendingMarkerType) {
            // Typ wurde schon gewählt, jetzt Punkt setzen
            clickedPosition = { lat: e.latlng.lat, lng: e.latlng.lng };
            waitingForType = false;
            tempMarkerData = { 
                lat: clickedPosition.lat, 
                lng: clickedPosition.lng, 
                type: window.pendingMarkerType 
            };
            window.pendingMarkerType = null;
            clickedPosition = null;
            openModal();
        } else {
            // Noch kein Typ gewählt - ignorieren
            return;
        }
    } else {
        // Erster Klick: Position speichern, Typ-Modal anzeigen
        clickedPosition = { lat: e.latlng.lat, lng: e.latlng.lng };
        waitingForType = true;
        showTypeSelectionModal();
    }
}

function addMarkerToMap(markerData) {
    const typeConfig = markerTypes[markerData.type];
    const zoom = map.getZoom();

    if (markerData.isRoute && markerData.points) {
        // Strecke als Linie zeichnen
        const color = difficultyColors[markerData.difficulty];

        // Linienbreite abhängig vom Zoom
        let weight = 3;
        if (zoom >= 10) weight = 4;
        if (zoom >= 13) weight = 5;
        if (zoom < 10) weight = 2;

        const polyline = L.polyline(markerData.points, {
            color: color,
            weight: weight,
            opacity: zoom < 10 ? 0.5 : 0.8
        }).addTo(legacyLayer);

        const popupContent = `
            <div style="min-width: 200px;">
                <h3 style="color: ${color}; margin: 0 0 10px 0;">${typeConfig.icon} ${escapeHtml(markerData.name)}</h3>
                <p><strong>Typ:</strong> ${typeConfig.name}</p>
                <p><strong>Schwierigkeit:</strong> ${getDifficultyLabel(markerData.difficulty)}</p>
                <p><strong>Länge:</strong> ${markerData.points.length} Wegpunkte</p>
                ${markerData.description ? `<p><strong>Beschreibung:</strong><br>${escapeHtml(markerData.description)}</p>` : ''}
                ${markerData.groupId ? `<p style="background-color: ${typeConfig.color}; color: white; padding: 0.3rem; border-radius: 3px; font-size: 0.85rem;">🔗 Tourpaket: ${escapeHtml(markerData.groupName)}</p>` : ''}
            </div>
        `;
        polyline.bindPopup(popupContent);
        polyline.markerId = markerData.id;

        // Click-Event für Details in Sidebar
        polyline.on('click', () => {
            showMarkerDetails(markerData.id);
            if (markerData.groupId) {
                highlightTourpaket(markerData.groupId);
            }
        });
    } else {
        // Einzelner Marker - Größe und Sichtbarkeit abhängig vom Zoom
        let iconSize, fontSize;

        if (zoom < 10) {
            // Sehr weit raus: Kleine Cluster-Punkte
            fontSize = '0.8rem';
            iconSize = [12, 12];
        } else if (zoom < 13) {
            // Mittlerer Zoom: Mittelgroße Icons
            fontSize = '1.5rem';
            iconSize = [25, 25];
        } else {
            // Nah dran: Volle Größe
            fontSize = '2rem';
            iconSize = [30, 30];
        }

        const customIcon = L.divIcon({
            html: `<div style="font-size: ${fontSize};">${typeConfig.icon}</div>`,
            className: 'custom-marker',
            iconSize: iconSize,
            iconAnchor: [iconSize[0]/2, iconSize[1]]
        });

        const marker = L.marker([markerData.lat, markerData.lng], { icon: customIcon }).addTo(legacyLayer);
        const popupContent = `
            <div style="min-width: 200px;">
                <h3 style="color: ${typeConfig.color}; margin: 0 0 10px 0;">${typeConfig.icon} ${escapeHtml(markerData.name)}</h3>
                <p><strong>Typ:</strong> ${typeConfig.name}</p>
                <p><strong>Schwierigkeit:</strong> ${getDifficultyLabel(markerData.difficulty)}</p>
                ${markerData.description ? `<p><strong>Beschreibung:</strong><br>${escapeHtml(markerData.description)}</p>` : ''}
                <p style="font-size: 0.85rem; color: #666;">📍 ${markerData.lat.toFixed(5)}, ${markerData.lng.toFixed(5)}</p>
                ${markerData.groupId ? `<p style="background-color: ${typeConfig.color}; color: white; padding: 0.3rem; border-radius: 3px; font-size: 0.85rem;">🔗 Tourpaket: ${escapeHtml(markerData.groupName)}</p>` : ''}
            </div>
        `;
        marker.bindPopup(popupContent);
        marker.markerId = markerData.id;

        // Click-Event für Details in Sidebar
        marker.on('click', () => {
            showMarkerDetails(markerData.id);
            if (markerData.groupId) {
                highlightTourpaket(markerData.groupId);
            }
        });
    }
}

function updateMarkerSizes() {
    // Alle Marker neu zeichnen mit angepasster Größe
    reloadMap();
}

function highlightTourpaket(groupId) {
    // Alte Hervorhebungen entfernen
    clearTourpaketHighlight();

    // Alle Marker mit dieser groupId finden
    const groupMarkers = markers.filter(m => m.groupId === groupId);

    if (groupMarkers.length === 0) return;

    const positions = [];

    groupMarkers.forEach(markerData => {
        if (markerData.isRoute && markerData.points) {
            // Für Strecken: Mittelpunkt nehmen
            const midIndex = Math.floor(markerData.points.length / 2);
            positions.push(markerData.points[midIndex]);
        } else {
            // Für Punkte: Position direkt
            positions.push([markerData.lat, markerData.lng]);

            // Puls-Ring um jeden Punkt
            const circle = L.circle([markerData.lat, markerData.lng], {
                color: '#d97316',
                fillColor: '#d97316',
                fillOpacity: 0.1,
                weight: 3,
                radius: 50, // 50 Meter Radius
                className: 'tourpaket-highlight-pulse'
            }).addTo(map);

            tourpaketHighlightLayers.push(circle);
        }
    });

    // Verbindungslinien zwischen den Punkten zeichnen
    if (positions.length > 1) {
        const connectionLine = L.polyline(positions, {
            color: '#d97316',
            weight: 2,
            opacity: 0.6,
            dashArray: '8, 8'
        }).addTo(map);

        tourpaketHighlightLayers.push(connectionLine);
    }

    // Nach 5 Sekunden Hervorhebung entfernen
    setTimeout(() => {
        clearTourpaketHighlight();
    }, 5000);
}

function clearTourpaketHighlight() {
    tourpaketHighlightLayers.forEach(layer => {
        map.removeLayer(layer);
    });
    tourpaketHighlightLayers = [];
}

function focusMarker(lat, lng, isRoute, id) {
    if (isRoute) {
        const marker = markers.find(m => m.id === id);
        if (marker && marker.points) {
            const bounds = L.latLngBounds(marker.points);
            map.fitBounds(bounds, { padding: [50, 50] });
        }
    } else {
        map.setView([lat, lng], 15);
    }
}

function reloadMap() {
    // Nur die ALTEN Marker neu zeichnen (die neuen Objekte verwaltet map-layers.js)
    legacyLayer.clearLayers();
    markers.filter(m => !migratedLegacyIds.has(m.firebaseId)).forEach(m => addMarkerToMap(m));
}
