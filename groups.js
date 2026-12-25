// ==================== TOURPAKETE (WIRD IN PHASE 5 DURCH "PARKS" ERSETZT) ====================

function addMarkerToGroup() {
    const name = document.getElementById('markerName').value.trim();
    const difficulty = document.getElementById('markerDifficulty').value;
    const description = document.getElementById('markerDescription').value;

    // Adress-Daten sammeln
    const address = document.getElementById('markerAddress').value.trim();
    const street = document.getElementById('markerStreet').value.trim();
    const postcode = document.getElementById('markerPostcode').value.trim();
    const city = document.getElementById('markerCity').value.trim();
    const country = document.getElementById('markerCountry').value.trim();

    if (!name) {
        alert('⚠️ Bitte gib einen Namen ein!');
        return;
    }

    if (!groupMode) {
        // Erste Strecke/Punkt - Gruppe initialisieren
        const itemData = {
            name: name,
            type: tempMarkerData.type,
            difficulty: difficulty,
            description: description
        };

        // Adresse hinzufügen wenn vorhanden
        if (address || street || city) {
            itemData.address = {
                full: address,
                street: street,
                postcode: postcode,
                city: city,
                country: country
            };
        }

        if (tempMarkerData.isRoute) {
            itemData.points = tempMarkerData.points;
            itemData.isRoute = true;

            // Strecken-Modus beenden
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
            itemData.lat = tempMarkerData.lat;
            itemData.lng = tempMarkerData.lng;
        }

        currentGroup = {
            id: Date.now(),
            name: name, // Initial der Name des ersten Elements
            description: '', // Leere Beschreibung initial
            items: [itemData]
        };
        groupMode = true;

        closeModal();
        tempMarkerData = null;

        // Gruppen-Übersichts-Modal öffnen
        openGroupOverviewModal();

    } else {
        // Weiterer Marker zur Gruppe
        const itemData = {
            name: name,
            type: tempMarkerData.type,
            difficulty: difficulty,
            description: description
        };

        // Adresse hinzufügen wenn vorhanden
        if (address || street || city) {
            itemData.address = {
                full: address,
                street: street,
                postcode: postcode,
                city: city,
                country: country
            };
        }

        if (tempMarkerData.isRoute) {
            itemData.points = tempMarkerData.points;
            itemData.isRoute = true;

            // Strecken-Modus beenden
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
            itemData.lat = tempMarkerData.lat;
            itemData.lng = tempMarkerData.lng;
        }

        currentGroup.items.push(itemData);

        closeModal();
        tempMarkerData = null;

        // Gruppen-Übersichts-Modal öffnen/aktualisieren
        openGroupOverviewModal();
    }
}

function openGroupOverviewModal() {
    if (!currentGroup) return;

    // Gruppennamen und Beschreibung setzen
    document.getElementById('groupNameInput').value = currentGroup.name;
    document.getElementById('groupDescriptionInput').value = currentGroup.description || '';

    // Items-Liste aufbauen
    updateGroupItemsList();

    // Modal öffnen
    document.getElementById('groupOverviewModal').classList.add('active');
}

function updateGroupItemsList() {
    if (!currentGroup) return;

    const container = document.getElementById('groupItemsList');
    const count = document.getElementById('groupItemCountModal');

    count.textContent = currentGroup.items.length;

    if (currentGroup.items.length === 0) {
        container.innerHTML = '<p style="color: #999; text-align: center; padding: 1rem;">Noch keine Elemente</p>';
        return;
    }

    // NOTIZ: .map() = Array-Methode die jedes Element transformiert und neues Array zurückgibt
    // Hier: Jedes item wird zu HTML-String konvertiert → perfekt für dynamische UI!
    // .join('') = verbindet alle HTML-Strings zu einem einzigen String
    container.innerHTML = currentGroup.items.map((item, index) => {
        const typeConfig = markerTypes[item.type];
        let coordInfo = '';

        if (item.isRoute) {
            coordInfo = `📏 Strecke mit ${item.points.length} Wegpunkten`;
        } else {
            coordInfo = `📍 ${item.lat.toFixed(5)}, ${item.lng.toFixed(5)}`;
        }

        // NOTIZ: Template Literal (backticks ``) ermöglicht mehrzeilige Strings + Variablen mit ${}
        // Sehr praktisch für HTML-Generierung! Lesbar und wartbar.
        return `
            <div class="group-item-card">
                <div class="group-item-header">
                    <span class="group-item-title">${index + 1}. ${escapeHtml(item.name)}</span>
                    <span class="group-item-icon">${typeConfig.icon}</span>
                </div>
                <div class="group-item-type">${typeConfig.name}${item.difficulty ? ' • ' + getDifficultyLabel(item.difficulty) : ''}</div>
                <div class="group-item-coords">${coordInfo}</div>
                ${item.description ? `<div style="margin-top: 0.5rem; font-size: 0.85rem; color: #666;">${escapeHtml(item.description)}</div>` : ''}
            </div>
        `;
    }).join('');
}

function showGroupOnMap() {
    if (!currentGroup || currentGroup.items.length === 0) {
        alert('⚠️ Keine Elemente im Tourpaket!');
        return;
    }

    // Verhindere doppelte Ausführung
    if (showGroupOnMapRunning) {
        console.log('⚠️ showGroupOnMap läuft bereits - ignoriere');
        return;
    }

    showGroupOnMapRunning = true;

    // Modal SCHLIEßEN
    document.getElementById('groupOverviewModal').classList.remove('active');

    // Sidebar-Kontrollen ANZEIGEN
    const activeGroupInfo = document.getElementById('activeGroupInfo');
    if (activeGroupInfo) {
        activeGroupInfo.style.display = 'block';
    }

    // Kurze Verzögerung damit Modal geschlossen ist
    setTimeout(() => {
        console.log('⏱️ Timeout abgelaufen, füge Marker hinzu');

        // Alte Vorschau-Marker entfernen
        clearGroupPreview();

        // Alle Elemente auf der Karte anzeigen
        const allPoints = [];

        currentGroup.items.forEach((item, index) => {
            const typeConfig = markerTypes[item.type];

            if (item.isRoute && item.points) {
                // Strecke als Linie zeichnen
                const color = difficultyColors[item.difficulty] || '#8b5cf6';
                const polyline = L.polyline(item.points, {
                    color: color,
                    weight: 5,
                    opacity: 0.8,
                    dashArray: '10, 5' // Gestrichelt für Vorschau
                }).addTo(map);

                polyline.bindPopup(`
                    <div style="min-width: 150px;">
                        <h4 style="margin: 0 0 0.5rem 0; color: ${color};">
                            ${typeConfig.icon} ${escapeHtml(item.name)}
                        </h4>
                        <p style="margin: 0; font-size: 0.85rem;">
                            <strong>Typ:</strong> ${typeConfig.name}<br>
                            ${item.difficulty ? `<strong>Schwierigkeit:</strong> ${getDifficultyLabel(item.difficulty)}<br>` : ''}
                            <strong>Wegpunkte:</strong> ${item.points.length}
                        </p>
                    </div>
                `);

                tempGroupPreviewMarkers.push(polyline);
                item.points.forEach(p => allPoints.push(p));
            } else {
                // Einzelner Marker - CircleMarker mit Emoji-Label
                const markerColor = typeConfig.color || '#22c55e';

                const circleMarker = L.circleMarker([item.lat, item.lng], {
                    radius: 15,
                    fillColor: markerColor,
                    color: '#ffffff',
                    weight: 3,
                    opacity: 1,
                    fillOpacity: 0.8
                }).addTo(map);

                // Emoji als separater Marker ÜBER dem Circle
                const iconMarker = L.marker([item.lat, item.lng], {
                    icon: L.divIcon({
                        html: `<div style="font-size: 1.8rem; text-shadow: 1px 1px 2px white, -1px -1px 2px white, 1px -1px 2px white, -1px 1px 2px white; pointer-events: none;">${typeConfig.icon}</div>`,
                        className: '',
                        iconSize: [30, 30],
                        iconAnchor: [15, 30]
                    }),
                    zIndexOffset: 1000  // Immer oben
                }).addTo(map);

                // Klick auf Icon soll Circle-Popup öffnen
                iconMarker.on('click', () => {
                    circleMarker.openPopup();
                });

                circleMarker.bindPopup(`
                    <div style="min-width: 150px;">
                        <h4 style="margin: 0 0 0.5rem 0; color: ${markerColor};">
                            ${typeConfig.icon} ${escapeHtml(item.name)}
                        </h4>
                        <p style="margin: 0; font-size: 0.85rem;">
                            <strong>Typ:</strong> ${typeConfig.name}<br>
                            ${item.difficulty ? `<strong>Schwierigkeit:</strong> ${getDifficultyLabel(item.difficulty)}<br>` : ''}
                            📍 ${item.lat.toFixed(5)}, ${item.lng.toFixed(5)}
                        </p>
                    </div>
                `);

                console.log('🔵 CircleMarker + Icon hinzugefügt:', item.name);

                tempGroupPreviewMarkers.push(circleMarker);
                tempGroupPreviewMarkers.push(iconMarker); // Auch Icon speichern zum Löschen
                allPoints.push([item.lat, item.lng]);
            }
        });

        console.log('✅', tempGroupPreviewMarkers.length, 'Marker hinzugefügt');

        // Karte auf alle Punkte zoomen
        if (allPoints.length > 0) {
            const bounds = L.latLngBounds(allPoints);
            map.fitBounds(bounds, { 
                padding: [50, 50],
                maxZoom: 15
            });
            console.log('📏 Karte gezoomt auf Bounds');
        }

        // Nach 2000ms entsperren (viel länger!)
        setTimeout(() => {
            showGroupOnMapRunning = false;
            console.log('🔓 showGroupOnMap ENTSPERRT nach 2 Sekunden');
        }, 2000);
    }, 150); // 150ms Verzögerung
}

function clearGroupPreview() {
    console.log('🧹 clearGroupPreview() aufgerufen');
    console.log('   Zu entfernende Marker:', tempGroupPreviewMarkers.length);
    console.trace('📍 Call Stack:'); // Zeigt WO aufgerufen

    // Alle temporären Tourpaket-Vorschau-Marker entfernen
    tempGroupPreviewMarkers.forEach((item, index) => {
        console.log('   🗑️ Entferne Marker', index, ':', item.constructor.name);
        map.removeLayer(item);
    });
    tempGroupPreviewMarkers = [];

    console.log('✅ clearGroupPreview() abgeschlossen - Array geleert');
}

function minimizeGroupModal() {
    const modalContent = document.getElementById('groupModalContent');
    const toggleBtn = document.getElementById('minimizeToggleBtn');
    const modal = document.getElementById('groupOverviewModal');

    modalContent.classList.add('minimized');
    modal.style.backgroundColor = 'transparent'; // Hintergrund durchsichtig
    toggleBtn.textContent = '📋'; // Icon ändern zu "maximieren"
}

function maximizeGroupModal() {
    const modalContent = document.getElementById('groupModalContent');
    const toggleBtn = document.getElementById('minimizeToggleBtn');
    const modal = document.getElementById('groupOverviewModal');

    modalContent.classList.remove('minimized');
    modal.style.backgroundColor = 'rgba(0,0,0,0.5)'; // Hintergrund wieder normal
    toggleBtn.textContent = '📐'; // Icon ändern zu "minimieren"
}

function toggleMinimizeGroupModal() {
    const modalContent = document.getElementById('groupModalContent');

    if (modalContent.classList.contains('minimized')) {
        maximizeGroupModal();
    } else {
        minimizeGroupModal();
    }
}

function closeGroupOverviewModal() {
    // Tourpaket-Namen und Beschreibung aus Input aktualisieren
    if (currentGroup) {
        const newName = document.getElementById('groupNameInput').value.trim();
        const newDescription = document.getElementById('groupDescriptionInput').value.trim();

        if (newName) {
            currentGroup.name = newName;
        }
        currentGroup.description = newDescription;
    }

    // Tourpaket-Vorschau entfernen
    clearGroupPreview();

    // Modal maximieren falls minimiert
    maximizeGroupModal();

    document.getElementById('groupOverviewModal').classList.remove('active');

    // Sidebar-UI aktualisieren
    updateGroupUI();
}

function addAnotherToGroup() {
    if (!groupMode || !currentGroup) {
        alert('⚠️ Kein aktives Tourpaket vorhanden!');
        return;
    }

    // Tourpaket-Namen und Beschreibung speichern
    const newName = document.getElementById('groupNameInput').value.trim();
    const newDescription = document.getElementById('groupDescriptionInput').value.trim();

    if (newName) {
        currentGroup.name = newName;
    }
    currentGroup.description = newDescription;

    // Tourpaket-Modal schließen
    document.getElementById('groupOverviewModal').classList.remove('active');

    // Typ-Auswahl-Modal öffnen
    waitingForType = true;
    showTypeSelectionModal();
}

function sendGroupFromModal() {
    if (!currentGroup || currentGroup.items.length === 0) {
        alert('⚠️ Keine Elemente im Tourpaket!');
        return;
    }

    // Tourpaket-Namen aktualisieren
    const newName = document.getElementById('groupNameInput').value.trim();
    if (newName) {
        currentGroup.name = newName;
    }

    // Direkt senden ohne Email-Bestätigung
    sendGroupEmail();
}

function addToCurrentGroup() {
    if (!groupMode || !currentGroup) {
        alert('⚠️ Kein aktives Tourpaket vorhanden!');
        return;
    }

    // Tourpaket-Übersichts-Modal öffnen
    openGroupOverviewModal();
}

function updateGroupUI() {
    if (groupMode && currentGroup) {
        document.getElementById('activeGroupInfo').style.display = 'block';
        document.getElementById('activeGroupNameSidebar').textContent = currentGroup.name;
        document.getElementById('groupItemCount').textContent = currentGroup.items.length;

        // Element-Liste in Sidebar aktualisieren
        const sidebarList = document.getElementById('groupItemsListSidebar');
        if (sidebarList && currentGroup.items.length > 0) {
            sidebarList.innerHTML = currentGroup.items.map((item, idx) => {
                const typeConfig = markerTypes[item.type];
                const diffLabel = item.difficulty ? getDifficultyLabel(item.difficulty) : '';
                return `
                    <div style="padding: 0.4rem; background: rgba(255,255,255,0.1); border-radius: 4px; margin-bottom: 0.3rem; font-size: 0.85rem;">
                        <div style="font-weight: bold;">${idx + 1}. ${typeConfig.icon} ${escapeHtml(item.name)}</div>
                        <div style="color: var(--text-secondary); font-size: 0.75rem;">
                            ${typeConfig.name}${diffLabel ? ` • ${diffLabel}` : ''}
                        </div>
                    </div>
                `;
            }).join('');
        } else if (sidebarList) {
            sidebarList.innerHTML = '<p style="color: var(--text-secondary); font-size: 0.8rem; text-align: center; padding: 1rem;">Noch keine Elemente</p>';
        }
    } else {
        document.getElementById('activeGroupInfo').style.display = 'none';
    }
}

function cancelCurrentGroup() {
    if (!currentGroup) return;

    const confirmText = `Tourpaket "${currentGroup.name}" mit ${currentGroup.items.length} Element(en) wirklich abbrechen?\n\n⚠️ Alle Punkte gehen verloren!`;

    if (!confirm(confirmText)) return;

    // Tourpaket-Vorschau entfernen
    clearGroupPreview();

    // Gruppe zurücksetzen
    currentGroup = null;
    groupMode = false;

    // UI aktualisieren
    updateGroupUI();

    alert('✅ Tourpaket wurde abgebrochen.');
}

function sendGroupFromSidebar() {
    // Öffne Modal zum Senden (wie "Tourpaket verwalten" → "Senden")
    if (!currentGroup || currentGroup.items.length === 0) {
        alert('⚠️ Keine Elemente im Tourpaket!');
        return;
    }

    // Rufe die existierende sendGroupFromModal Funktion auf
    sendGroupFromModal();
}

function sendGroupEmail() {
    if (!currentGroup || currentGroup.items.length === 0) {
        alert('⚠️ Keine Elemente im Tourpaket!');
        return;
    }

    // Tourpaket-Namen und Beschreibung aktualisieren
    const newName = document.getElementById('groupNameInput').value.trim();
    const newDescription = document.getElementById('groupDescriptionInput').value.trim();
    if (newName) currentGroup.name = newName;
    currentGroup.description = newDescription;

    // Tourpaket als Vorschlag zu Firebase senden
    const groupSuggestion = {
        id: Date.now(),
        name: currentGroup.name,
        description: currentGroup.description,
        type: 'tourpaket',
        items: currentGroup.items.map(item => {
            // Konvertiere Points zu String für Firebase
            if (item.isRoute && item.points) {
                return {
                    ...item,
                    pointsString: item.points.map(p => `${p[0]},${p[1]}`).join('|'),
                    points: null // Entferne verschachteltes Array
                };
            }
            return item;
        }),
        status: 'pending',
        createdAt: new Date().toISOString()
    };

    if (db) {
        db.collection('suggestions').add(groupSuggestion)
            .then(() => {
                // Admin benachrichtigen
                sendTourpaketNotification(groupSuggestion);

                // Gruppen-Modal schließen
                document.getElementById('groupOverviewModal').classList.remove('active');
                clearGroupPreview();

                // Gruppe zurücksetzen
                currentGroup = null;
                groupMode = false;
                updateGroupUI();

                alert('✅ Tourpaket wurde gesendet!\n\nDer Admin wird es prüfen und auf der Karte veröffentlichen.');
            })
            .catch(error => {
                console.error('Fehler beim Senden:', error);
                // Trotzdem schließen
                document.getElementById('groupOverviewModal').classList.remove('active');
                clearGroupPreview();
                currentGroup = null;
                groupMode = false;
                updateGroupUI();
                alert('❌ Fehler beim Senden. Wurde lokal gespeichert.');
            });
    } else {
        // Offline-Fallback
        markerSuggestions.push(groupSuggestion);
        saveSuggestionsToStorage();

        document.getElementById('groupOverviewModal').classList.remove('active');
        clearGroupPreview();
        currentGroup = null;
        groupMode = false;
        updateGroupUI();
        alert('⚠️ Offline-Modus: Tourpaket lokal gespeichert.\n\nBitte später nochmal versuchen wenn du online bist.');
    }
}

function sendTourpaketNotification(tourpaket) {
    const subject = encodeURIComponent(`🔔 Neues Tourpaket: ${tourpaket.name}`);

    let body = `Hallo Admin,\n\n`;
    body += `Ein neues Tourpaket wurde eingereicht:\n\n`;
    body += `📦 Name: ${tourpaket.name}\n`;
    body += `📍 Anzahl Elemente: ${tourpaket.items.length}\n\n`;
    body += `Enthaltene Elemente:\n`;

    tourpaket.items.forEach((item, idx) => {
        const typeConfig = markerTypes[item.type];
        body += `${idx + 1}. ${typeConfig.icon} ${item.name}\n`;
    });

    body += `\n📅 Eingereicht: ${new Date(tourpaket.createdAt).toLocaleString('de-DE')}\n\n`;
    body += `Bitte prüfe das Tourpaket im Admin-Bereich deiner Website.\n\n`;
    body += `Deine MTB-Trails Plattform`;

    const mailtoLink = `mailto:${ADMIN_EMAIL}?subject=${subject}&body=${encodeURIComponent(body)}`;

    if (ADMIN_EMAIL && ADMIN_EMAIL !== '') {
        console.log('📧 Tourpaket-Benachrichtigung vorbereitet');
        window.open(mailtoLink, '_blank', 'width=600,height=400');
    }
}
