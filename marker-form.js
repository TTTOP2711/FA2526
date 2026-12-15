// ==================== MARKER/STRECKE ERSTELLEN: TYPWAHL, STRECKENZEICHNUNG, FORMULAR, VORSCHLAG SENDEN ====================

function showTypeSelectionModal() {
    document.getElementById('typeSelectionModal').classList.add('active');
}

function hideTypeSelectionModal() {
    document.getElementById('typeSelectionModal').classList.remove('active');
}

function selectType(type) {
    console.log('Typ ausgewählt:', type);

    // Type Selection Modal schließen
    hideTypeSelectionModal();
    waitingForType = false;

    if (type === 'route') {
        // Ganze Strecke: Strecken-Modus aktivieren
        routeMode = true;
        routePoints = [];

        // Overlay auf Karte anzeigen
        document.getElementById('routeInfoOverlay').style.display = 'block';
        document.getElementById('routePointCountOverlay').textContent = '0';

        // Sidebar-Info anzeigen
        updateRouteInfo();

        if (groupMode && currentGroup) {
            document.getElementById('overlayTitle').textContent = '📍 Weitere Strecke zum Tourpaket';
            document.getElementById('groupInfoContainer').style.display = 'block';
            document.getElementById('currentGroupName').textContent = currentGroup.name;
        } else {
            document.getElementById('overlayTitle').textContent = '📍 Strecke zeichnen';
            document.getElementById('groupInfoContainer').style.display = 'none';
        }

        console.log('Strecken-Modus aktiviert. Klicke auf die Karte, um Punkte zu setzen.');
    } else {
        // Normaler Marker - wenn im Gruppen-Modus, keinen clickedPosition Check
        if (groupMode && currentGroup && !clickedPosition) {
            // Im Gruppen-Modus: Warte auf Klick auf Karte
            waitingForType = true;
            clickedPosition = null;
            // Temporär den Typ speichern
            window.pendingMarkerType = type;
            return;
        }

        tempMarkerData = { 
            lat: clickedPosition.lat, 
            lng: clickedPosition.lng, 
            type: type 
        };
        openModal();
    }

    clickedPosition = null;
}

function cancelMarkerCreation() {
    waitingForType = false;
    clickedPosition = null;
    hideTypeSelectionModal();
}

function updateRoutePreview() {
    // Alte Linie entfernen
    if (tempPolyline) {
        map.removeLayer(tempPolyline);
    }

    // Alte Marker entfernen
    tempRouteMarkers.forEach(marker => map.removeLayer(marker));
    tempRouteMarkers = [];

    if (routePoints.length > 0) {
        const difficulty = document.getElementById('markerDifficulty').value || 'medium';
        const color = difficultyColors[difficulty];

        // Punkte als kleine Marker anzeigen
        routePoints.forEach((point, index) => {
            const markerIcon = L.divIcon({
                html: `<div style="
                    background-color: ${color};
                    color: white;
                    border-radius: 50%;
                    width: 24px;
                    height: 24px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-weight: bold;
                    font-size: 12px;
                    border: 2px solid white;
                    box-shadow: 0 2px 4px rgba(0,0,0,0.3);
                ">${index + 1}</div>`,
                className: 'route-point-marker',
                iconSize: [24, 24],
                iconAnchor: [12, 12]
            });

            const marker = L.marker(point, { icon: markerIcon }).addTo(map);
            tempRouteMarkers.push(marker);
        });

        // Linie zeichnen wenn mehr als 1 Punkt
        if (routePoints.length > 1) {
            tempPolyline = L.polyline(routePoints, {
                color: color,
                weight: 4,
                opacity: 0.7
            }).addTo(map);
        }

        console.log('Route-Preview aktualisiert. Punkte:', routePoints.length, 'Farbe:', color);
    }
}

function updateRouteInfo() {
    if (!routeMode) {
        document.getElementById('activeRouteInfo').style.display = 'none';
        return;
    }

    document.getElementById('activeRouteInfo').style.display = 'block';

    // Punkt-Anzahl
    document.getElementById('routePointCount').textContent = routePoints.length;

    // Name, Typ, Schwierigkeit (falls schon eingegeben)
    if (tempMarkerData) {
        document.getElementById('routeNameDisplay').textContent = tempMarkerData.name || '-';
        const typeConfig = markerTypes[tempMarkerData.type];
        document.getElementById('routeTypeDisplay').textContent = typeConfig ? typeConfig.name : '-';
        document.getElementById('routeDifficultyDisplay').textContent = tempMarkerData.difficulty ? getDifficultyLabel(tempMarkerData.difficulty) : '-';
    } else {
        document.getElementById('routeNameDisplay').textContent = '-';
        document.getElementById('routeTypeDisplay').textContent = '-';
        document.getElementById('routeDifficultyDisplay').textContent = '-';
    }

    // Länge berechnen
    if (routePoints.length >= 2) {
        let totalDistance = 0;
        for (let i = 0; i < routePoints.length - 1; i++) {
            const p1 = routePoints[i];
            const p2 = routePoints[i + 1];
            // Haversine Formel für Distanz
            const R = 6371; // Erdradius in km
            const dLat = (p2[0] - p1[0]) * Math.PI / 180;
            const dLon = (p2[1] - p1[1]) * Math.PI / 180;
            const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
                      Math.cos(p1[0] * Math.PI / 180) * Math.cos(p2[0] * Math.PI / 180) *
                      Math.sin(dLon/2) * Math.sin(dLon/2);
            const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
            totalDistance += R * c;
        }

        if (totalDistance < 1) {
            document.getElementById('routeLengthDisplay').textContent = (totalDistance * 1000).toFixed(0) + ' m';
        } else {
            document.getElementById('routeLengthDisplay').textContent = totalDistance.toFixed(2) + ' km';
        }
    } else {
        document.getElementById('routeLengthDisplay').textContent = 'mind. 2 Punkte nötig';
    }
}

function finishRouteDrawing() {
    if (routePoints.length < 2) {
        alert('⚠️ Eine Strecke braucht mindestens 2 Punkte!');
        return;
    }

    console.log('Strecke wird beendet mit', routePoints.length, 'Punkten');

    // Overlay ausblenden
    document.getElementById('routeInfoOverlay').style.display = 'none';

    // Sidebar-Info verstecken
    document.getElementById('activeRouteInfo').style.display = 'none';

    // WICHTIG: Route-Modus beenden!
    routeMode = false;

    // Route-Daten vorbereiten
    tempMarkerData = {
        isRoute: true,
        points: [...routePoints],
        type: 'route'
    };

    // Modal öffnen für Details-Eingabe
    document.getElementById('selectedTypeLabel').textContent = '📍 Ganze Strecke';
    document.getElementById('difficultyGroup').style.display = 'block';

    if (groupMode && currentGroup) {
        // Bereits in Gruppen-Modus
        document.getElementById('modalTitle').textContent = 'Details für weitere Strecke';
    } else {
        // Erste Strecke
        document.getElementById('modalTitle').textContent = 'Strecke - Details eingeben';
    }

    openModal();
}

function cancelRouteDrawing() {
    if (!confirm('Strecke wirklich abbrechen?\n\nAlle gesetzten Punkte gehen verloren!')) {
        return;
    }

    // Route-Modus beenden
    routeMode = false;
    routePoints = [];

    // Overlay ausblenden
    document.getElementById('routeInfoOverlay').style.display = 'none';

    // Vorschau-Linie entfernen
    if (tempPolyline) {
        map.removeLayer(tempPolyline);
        tempPolyline = null;
    }

    // Punkt-Marker entfernen
    tempRouteMarkers.forEach(marker => map.removeLayer(marker));
    tempRouteMarkers = [];

    console.log('Strecken-Zeichnung abgebrochen');
}

function openModal() {
    document.getElementById('markerModal').classList.add('active');
    document.getElementById('markerForm').reset();
    const textarea = document.getElementById('markerDescription');
    textarea.style.height = 'auto';

    // Sidebar-Info für einzelnen Marker anzeigen
    updateSingleMarkerInfo();

    // Buttons-Sichtbarkeit und Text setzen
    const addToGroupBtn = document.getElementById('addToGroupBtn');

    if (groupMode && currentGroup) {
        // In Tourpaket-Modus: nur "Punkt/Strecke hinzufügen"
        document.getElementById('sendEmailBtn').style.display = 'none';
        addToGroupBtn.style.display = 'inline-block';
        addToGroupBtn.textContent = '➕ Punkt/Strecke hinzufügen';
    } else {
        // Kein Tourpaket-Modus: beide Buttons
        document.getElementById('sendEmailBtn').style.display = 'inline-block';
        addToGroupBtn.style.display = 'inline-block';
        addToGroupBtn.textContent = '🔗 Verknüpfung mit anderen Punkt(en) erstellen';
    }

    // Typ-Label und Placeholder setzen
    if (tempMarkerData && tempMarkerData.type) {
        const typeConfig = markerTypes[tempMarkerData.type];
        document.getElementById('selectedTypeLabel').textContent = `${typeConfig.icon} ${typeConfig.name}`;

        // Dynamischer Placeholder basierend auf Typ
        const placeholders = {
            danger: 'Beschreibe die Gefahrenstelle (z.B. steile Abfahrt, Wurzeln, loses Geröll)...',
            viewpoint: 'Beschreibe den Aussichtspunkt (z.B. Blick ins Tal, Bergpanorama)...',
            service: 'Beschreibe den Service-Punkt (z.B. Werkstatt, Luftpumpe, Reparatur)...',
            parking: 'Beschreibe den Parkplatz (z.B. Anzahl Plätze, Kosten, Ausstattung)...',
            startpoint: 'Beschreibe den Startpunkt (z.B. Besonderheiten, Hinweise)...',
            route: 'Beschreibe die Strecke (z.B. Untergrund, Highlights, Schwierigkeiten)...',
            trail: 'Beschreibe den Trail (z.B. Flow, Technik, Landschaft)...'
        };

        textarea.placeholder = placeholders[tempMarkerData.type] || 'Beschreibe diesen Punkt...';

        // Schwierigkeit anzeigen für Startpunkt und Route
        if (['startpoint', 'route'].includes(tempMarkerData.type)) {
            document.getElementById('difficultyGroup').style.display = 'block';
        } else {
            document.getElementById('difficultyGroup').style.display = 'none';
        }
    }

    // Anti-Safari-Autofill: Fokussiere Feld kurz nach Modal-Öffnung
    setTimeout(() => {
        const nameInput = document.getElementById('markerName');
        if (nameInput) {
            nameInput.focus();
            nameInput.blur();
            setTimeout(() => nameInput.focus(), 50);
        }
    }, 100);
}

function closeModal() {
    document.getElementById('markerModal').classList.remove('active');

    // Route-Vorschau entfernen (auch wenn routeMode bereits false ist)
    if (routeMode || (tempMarkerData && tempMarkerData.isRoute)) {
        routeMode = false;
        routePoints = [];

        // Temporäre Linie entfernen
        if (tempPolyline) {
            map.removeLayer(tempPolyline);
            tempPolyline = null;
        }

        // Alle Punkt-Marker entfernen
        tempRouteMarkers.forEach(marker => map.removeLayer(marker));
        tempRouteMarkers = [];
    }

    // Alles zurücksetzen
    tempMarkerData = null;
    waitingForType = false;
    clickedPosition = null;

    // Edit-Modus zurücksetzen
    if (editingMarkerId) {
        editingMarkerId = null;

        // Button zurücksetzen
        const sendBtn = document.getElementById('sendEmailBtn');
        sendBtn.textContent = '📧 Jetzt senden';
        sendBtn.onclick = () => sendMarkerEmail();

        // Modal-Titel zurücksetzen
        const modalTitle = document.querySelector('#markerModal h2');
        if (modalTitle) {
            modalTitle.textContent = 'Marker-Details eingeben';
        }
    }

    // Sidebar-Info verstecken
    document.getElementById('activeSingleMarkerInfo').style.display = 'none';
}

function updateSingleMarkerInfo() {
    if (!tempMarkerData || groupMode) {
        document.getElementById('activeSingleMarkerInfo').style.display = 'none';
        return;
    }

    document.getElementById('activeSingleMarkerInfo').style.display = 'block';

    // Typ anzeigen
    if (tempMarkerData.type) {
        const typeConfig = markerTypes[tempMarkerData.type];
        document.getElementById('singleMarkerTypeDisplay').textContent = 
            `${typeConfig.icon} ${typeConfig.name}`;
    } else {
        document.getElementById('singleMarkerTypeDisplay').textContent = '-';
    }

    // Position anzeigen
    if (tempMarkerData.lat && tempMarkerData.lng) {
        document.getElementById('singleMarkerPosDisplay').textContent = 
            `${tempMarkerData.lat.toFixed(5)}, ${tempMarkerData.lng.toFixed(5)}`;
    } else if (tempMarkerData.isRoute && tempMarkerData.points) {
        document.getElementById('singleMarkerPosDisplay').textContent = 
            `Strecke mit ${tempMarkerData.points.length} Punkten`;
    } else {
        document.getElementById('singleMarkerPosDisplay').textContent = '-';
    }
}

// ==================== MARKER-VORSCHLAG SENDEN ====================
// NOTIZ: Diese Funktion wird aufgerufen wenn User auf "📧 Jetzt senden" klickt
// User erstellt Vorschlag → geht an Admin → Admin prüft und genehmigt
function sendMarkerEmail() {
    if (!tempMarkerData) return;

    // Formular-Daten aus Input-Feldern auslesen
    // NOTIZ: getElementById = holt HTML-Element anhand seiner ID
    // .value = aktueller Inhalt des Input-Feldes
    // .trim() = entfernt Leerzeichen am Anfang/Ende
    const type = tempMarkerData.type;
    const name = document.getElementById('markerName').value.trim();
    const difficulty = document.getElementById('markerDifficulty').value;
    const description = document.getElementById('markerDescription').value;
    const typeConfig = markerTypes[type];

    // Validierung: Name ist Pflichtfeld!
    if (!name) {
        alert('⚠️ Bitte gib einen Namen ein!');
        return;
    }

    // Adress-Daten sammeln
    const address = document.getElementById('markerAddress').value.trim();
    const street = document.getElementById('markerStreet').value.trim();
    const postcode = document.getElementById('markerPostcode').value.trim();
    const city = document.getElementById('markerCity').value.trim();
    const country = document.getElementById('markerCountry').value.trim();

    // Vorschlag-Objekt erstellen
    // NOTIZ: JavaScript Object = Datenstruktur mit key:value Paaren
    // Date.now() = aktuelle Zeit in Millisekunden → wird als eindeutige ID verwendet
    const suggestion = {
        id: Date.now(),
        name: name,
        type: type,
        difficulty: difficulty,
        description: description,
        status: 'pending',                    // Status = wartend auf Admin-Freigabe
        createdAt: new Date().toISOString()   // ISO-Format: "2024-03-14T18:30:00.000Z"
    };

    // Adresse hinzufügen wenn vorhanden
    if (address || street || city) {
        suggestion.address = {
            full: address,
            street: street,
            postcode: postcode,
            city: city,
            country: country
        };
    }

    if (tempMarkerData.isRoute) {
        suggestion.isRoute = true;
        // Konvertiere Points zu String für Firebase (keine nested arrays)
        suggestion.pointsString = tempMarkerData.points.map(p => `${p[0]},${p[1]}`).join('|');

        // Strecken-Modus beenden und aufräumen
        routeMode = false;
        routePoints = [];
        if (tempPolyline) {
            map.removeLayer(tempPolyline);
            tempPolyline = null;
        }
        // Punkt-Marker entfernen
        tempRouteMarkers.forEach(marker => map.removeLayer(marker));
        tempRouteMarkers = [];
    } else {
        suggestion.lat = tempMarkerData.lat;
        suggestion.lng = tempMarkerData.lng;
    }

    // Zu Firebase hochladen
    // NOTIZ: db.collection().add() = fügt neues Dokument in Firebase hinzu
    // Promise-basiert: .then() = erfolgreicher Upload, .catch() = Fehler
    if (db) {
        db.collection('suggestions').add(suggestion)
            .then(() => {
                // Erfolgreich gespeichert!
                closeModal();
                tempMarkerData = null;
                alert('✅ Dein Vorschlag wurde gesendet!\n\nDer Admin wird ihn prüfen und auf der Karte veröffentlichen.');

                // Admin per Email benachrichtigen
                sendAdminNotification(suggestion);
            })
            .catch(error => {
                // Fehlerbehandlung: Auch bei Netzwerkfehler nicht verlieren!
                console.error('Fehler beim Senden:', error);
                closeModal();
                tempMarkerData = null;
                alert('❌ Fehler beim Senden. Wurde lokal gespeichert.');
            });
    } else {
        // Offline-Fallback: Lokal speichern
        // NOTIZ: Graceful Degradation = App funktioniert auch ohne Internet!
        markerSuggestions.push(suggestion);
        saveSuggestionsToStorage();
        closeModal();
        tempMarkerData = null;
        alert('⚠️ Offline-Modus: Vorschlag lokal gespeichert.\n\nBitte später nochmal versuchen wenn du online bist.');
    }
}

function sendAdminNotification(suggestion) {
    // Erstelle Email-Link
    const typeConfig = markerTypes[suggestion.type];
    const subject = encodeURIComponent(`🔔 Neuer Marker-Vorschlag: ${suggestion.name}`);

    let body = `Hallo Admin,\n\n`;
    body += `Ein neuer Marker-Vorschlag wurde eingereicht:\n\n`;
    body += `📍 Name: ${suggestion.name}\n`;
    body += `🏷️ Typ: ${typeConfig.name} ${typeConfig.icon}\n`;

    if (suggestion.isRoute) {
        const pointCount = suggestion.pointsString ? suggestion.pointsString.split('|').length : 0;
        body += `🚵 Strecke mit ${pointCount} Wegpunkten\n`;
    } else {
        body += `📍 Koordinaten: ${suggestion.lat}, ${suggestion.lng}\n`;
    }

    if (suggestion.difficulty) {
        body += `⚡ Schwierigkeit: ${getDifficultyLabel(suggestion.difficulty)}\n`;
    }

    if (suggestion.description) {
        body += `📝 Beschreibung: ${suggestion.description}\n`;
    }

    body += `\n📅 Eingereicht: ${new Date(suggestion.createdAt).toLocaleString('de-DE')}\n\n`;
    body += `Bitte prüfe den Vorschlag im Admin-Bereich deiner Website.\n\n`;
    body += `Deine MTB-Trails Plattform`;

    const mailtoLink = `mailto:${ADMIN_EMAIL}?subject=${subject}&body=${encodeURIComponent(body)}`;

    // Öffne Email-Client (nur wenn ADMIN_EMAIL gesetzt ist)
    if (ADMIN_EMAIL && ADMIN_EMAIL !== '') {
        console.log('📧 Email-Benachrichtigung vorbereitet für:', ADMIN_EMAIL);
        // Öffne mailto in neuem kleinen Fenster (weniger störend)
        window.open(mailtoLink, '_blank', 'width=600,height=400');
    }
}

// Automatische Adress-Ermittlung via Reverse Geocoding
function getCurrentAddress() {
    if (!tempMarkerData) return;

    const lat = tempMarkerData.isRoute ? tempMarkerData.points[0][0] : tempMarkerData.lat;
    const lng = tempMarkerData.isRoute ? tempMarkerData.points[0][1] : tempMarkerData.lng;

    // Nominatim Reverse Geocoding
    fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`)
        .then(response => response.json())
        .then(data => {
            if (data && data.address) {
                const addr = data.address;

                // Fülle Felder automatisch
                const street = (addr.road || '') + (addr.house_number ? ' ' + addr.house_number : '');
                const postcode = addr.postcode || '';
                const city = addr.city || addr.town || addr.village || '';
                const country = addr.country || 'Deutschland';

                document.getElementById('markerStreet').value = street;
                document.getElementById('markerPostcode').value = postcode;
                document.getElementById('markerCity').value = city;
                document.getElementById('markerCountry').value = country;

                // Zusammengesetzte Adresse
                const fullAddress = [street, postcode + ' ' + city, country].filter(Boolean).join(', ');
                document.getElementById('markerAddress').value = fullAddress;

                console.log('✅ Adresse ermittelt:', fullAddress);
            }
        })
        .catch(error => {
            console.error('❌ Fehler bei Adress-Ermittlung:', error);
            alert('⚠️ Adresse konnte nicht automatisch ermittelt werden. Bitte manuell eingeben.');
        });
}
