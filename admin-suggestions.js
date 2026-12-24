// ==================== ADMIN: VORSCHLÄGE PRÜFEN (VORSCHAU, ANNEHMEN, ABLEHNEN) ====================

function approveSuggestion(id) {
    const suggestion = markerSuggestions.find(s => s.id === id);
    if (!suggestion) return;

    // Confirm-Dialog: Genehmigen oder Löschen
    const choice = confirm(`"${suggestion.name}" genehmigen?\n\nOK = Genehmigen\nAbbrechen = Löschen`);

    if (choice === null) {
        return; // Abgebrochen
    }

    if (!choice) {
        // Benutzer hat "Abbrechen" geklickt = Löschen
        deleteSuggestion(id);
        return;
    }

    // Als Marker hinzufügen
    const newMarker = {
        id: Date.now(),
        name: suggestion.name,
        type: suggestion.type,
        difficulty: suggestion.difficulty,
        description: suggestion.description,
        createdAt: new Date().toISOString(),
        approvedAt: new Date().toISOString()
    };

    if (suggestion.address) {
        newMarker.address = suggestion.address;
    }

    if (suggestion.isRoute) {
        newMarker.isRoute = true;
        // Konvertiere pointsString zurück zu Array
        if (suggestion.pointsString) {
            newMarker.points = suggestion.pointsString.split('|').map(p => {
                const [lat, lng] = p.split(',').map(parseFloat);
                return [lat, lng];
            });
        } else if (suggestion.points) {
            // Fallback für alte Daten
            newMarker.points = suggestion.points;
        }
    } else {
        newMarker.lat = suggestion.lat;
        newMarker.lng = suggestion.lng;
    }

    markers.push(newMarker);
    saveMarkersToStorage(); // Lokal speichern
    addMarkerToMap(newMarker);
    updateMarkerList();

    // AUCH zu Firebase hochladen für andere User!
    if (db) {
        // Erstelle Firebase-kompatible Version
        const firebaseMarker = { ...newMarker };
        if (firebaseMarker.points) {
            // Konvertiere Points zu String
            firebaseMarker.pointsString = firebaseMarker.points.map(p => `${p[0]},${p[1]}`).join('|');
            delete firebaseMarker.points; // Entferne verschachteltes Array
        }

        db.collection('markers').add(firebaseMarker)
            .then(() => console.log('✅ Marker zu Firebase hochgeladen'))
            .catch(error => console.error('❌ Firebase Marker-Upload Fehler:', error));
    }

    // SOFORT aus lokaler Liste entfernen (nicht auf Firebase warten)
    markerSuggestions = markerSuggestions.filter(s => s.id !== id);
    updateAdminDashboard(); // UI sofort aktualisieren

    // In Firebase als "approved" markieren (im Hintergrund)
    if (db && suggestion.firebaseId) {
        db.collection('suggestions').doc(suggestion.firebaseId).update({
            status: 'approved'
        }).catch(error => {
            console.error('Firebase Fehler (ignoriert):', error);
        });
    } else {
        // Offline-Fallback
        suggestion.status = 'approved';
        saveSuggestionsToStorage();
    }
}

function approveTourpaket(id) {
    const suggestion = markerSuggestions.find(s => s.id === id);
    if (!suggestion || suggestion.type !== 'tourpaket') return;

    // Confirm-Dialog
    const choice = confirm(`Tourpaket "${suggestion.name}" mit ${suggestion.items.length} Elementen genehmigen?\n\nOK = Genehmigen\nAbbrechen = Löschen`);

    if (!choice) {
        deleteSuggestion(id);
        return;
    }

    // Alle Elemente des Tourpakets als Marker hinzufügen
    const groupId = Date.now();
    const groupName = suggestion.name;
    const groupDescription = suggestion.description || '';

    suggestion.items.forEach((item, index) => {
        const newMarker = {
            id: Date.now() + index,
            name: item.name,
            type: item.type,
            difficulty: item.difficulty,
            description: item.description,
            groupId: groupId,
            groupName: groupName,
            groupDescription: groupDescription,
            createdAt: new Date().toISOString(),
            approvedAt: new Date().toISOString()
        };

        if (item.address) {
            newMarker.address = item.address;
        }

        if (item.isRoute) {
            newMarker.isRoute = true;
            // Konvertiere pointsString zurück zu Array
            if (item.pointsString) {
                newMarker.points = item.pointsString.split('|').map(p => {
                    const [lat, lng] = p.split(',').map(parseFloat);
                    return [lat, lng];
                });
            } else if (item.points) {
                newMarker.points = item.points;
            }
        } else {
            newMarker.lat = item.lat;
            newMarker.lng = item.lng;
        }

        markers.push(newMarker);
        addMarkerToMap(newMarker);

        // AUCH zu Firebase hochladen!
        if (db) {
            const firebaseMarker = { ...newMarker };
            if (firebaseMarker.points) {
                firebaseMarker.pointsString = firebaseMarker.points.map(p => `${p[0]},${p[1]}`).join('|');
                delete firebaseMarker.points;
            }

            db.collection('markers').add(firebaseMarker)
                .then(() => console.log('✅ Tourpaket-Marker zu Firebase hochgeladen'))
                .catch(error => console.error('❌ Firebase Fehler:', error));
        }
    });

    saveMarkersToStorage();
    updateMarkerList();

    // SOFORT aus lokaler Liste entfernen
    markerSuggestions = markerSuggestions.filter(s => s.id !== id);
    updateAdminDashboard(); // UI sofort aktualisieren

    // In Firebase als "approved" markieren (im Hintergrund)
    if (db && suggestion.firebaseId) {
        db.collection('suggestions').doc(suggestion.firebaseId).update({
            status: 'approved'
        }).catch(error => {
            console.error('Firebase Fehler (ignoriert):', error);
        });
    } else {
        // Offline-Fallback
        suggestion.status = 'approved';
        saveSuggestionsToStorage();
    }
}

function previewTourpaket(id) {
    const suggestion = markerSuggestions.find(s => s.id === id);
    if (!suggestion || suggestion.type !== 'tourpaket') return;

    // Verhindere doppelte Ausführung
    if (previewTourpaketRunning) {
        console.log('⚠️ previewTourpaket läuft bereits - ignoriere');
        return;
    }

    previewTourpaketRunning = true;
    console.log('🔍 Tourpaket-Vorschau:', suggestion.name, suggestion.items.length, 'Elemente - GESPERRT');

    currentPreviewId = id;

    // Dashboard ZUERST schließen
    closeAdminDashboard();

    // Verzögerung damit Dashboard geschlossen ist
    setTimeout(() => {
        // Entferne alte Vorschau
        clearPreviewMarkers();

        const allCoords = [];

        suggestion.items.forEach((item, idx) => {
            const typeConfig = markerTypes[item.type];

            if (item.isRoute) {
                let points;
                if (item.pointsString) {
                    points = item.pointsString.split('|').map(p => {
                        const [lat, lng] = p.split(',').map(parseFloat);
                        return [lat, lng];
                    });
                } else if (item.points) {
                    points = item.points;
                }
                if (points) {
                    allCoords.push(...points);

                    const color = getDifficultyColor(item.difficulty);
                    const line = L.polyline(points, {
                        color: color,
                        weight: 5,
                        opacity: 0.7,
                        dashArray: '5, 5'
                    }).addTo(map);

                    line.bindPopup(`
                        <strong>${escapeHtml(item.name)}</strong><br>
                        ${typeConfig.icon} ${typeConfig.name}<br>
                        Element ${idx + 1} von ${suggestion.items.length}
                    `);

                    previewMarkers.push(line);
                }
            } else {
                allCoords.push([item.lat, item.lng]);

                const markerColor = typeConfig.color || '#22c55e';

                // CircleMarker für garantierte Sichtbarkeit
                const circleMarker = L.circleMarker([item.lat, item.lng], {
                    radius: 12,
                    fillColor: markerColor,
                    color: '#ffffff',
                    weight: 2,
                    opacity: 1,
                    fillOpacity: 0.7
                }).addTo(map);

                // Emoji als separater Marker ÜBER dem Circle
                const iconMarker = L.marker([item.lat, item.lng], {
                    icon: L.divIcon({
                        html: `<div style="font-size: 1.5rem; text-shadow: 1px 1px 2px white, -1px -1px 2px white;">${typeConfig.icon}</div>`,
                        className: '',
                        iconSize: [25, 25],
                        iconAnchor: [12, 25]
                    }),
                    interactive: false,
                    zIndexOffset: 1000
                }).addTo(map);

                circleMarker.bindPopup(`
                    <strong>${escapeHtml(item.name)}</strong><br>
                    ${typeConfig.icon} ${typeConfig.name}<br>
                    Element ${idx + 1} von ${suggestion.items.length}
                `);

                previewMarkers.push(circleMarker);
                previewMarkers.push(iconMarker);
            }
        });

        console.log('✅', previewMarkers.length, 'Marker/Linien hinzugefügt');

        if (allCoords.length > 0) {
            const bounds = L.latLngBounds(allCoords);
            map.fitBounds(bounds, { padding: [50, 50] });
        }

        // Banner
        let banner = document.getElementById('previewBanner');
        if (!banner) {
            banner = document.createElement('div');
            banner.id = 'previewBanner';
            banner.style.cssText = `
                position: fixed;
                top: 20px;
                left: 50%;
                transform: translateX(-50%);
                background: var(--accent-orange);
                color: white;
                padding: 1rem 2rem;
                border-radius: 8px;
                box-shadow: 0 4px 6px rgba(0,0,0,0.3);
                z-index: 9999;
                font-weight: bold;
                animation: slideDown 0.3s ease;
                display: flex;
                gap: 1rem;
                align-items: center;
            `;
            document.body.appendChild(banner);
        }

        banner.innerHTML = `
            <span>👁️ VORSCHAU TOURPAKET: ${escapeHtml(suggestion.name)} (${suggestion.items.length} Elemente)</span>
            <button onclick="returnToAdmin()" style="padding: 0.5rem 1rem; background: white; color: var(--accent-orange); border: none; border-radius: 4px; cursor: pointer; font-weight: bold;">
                ← Zurück zum Admin
            </button>
        `;

        // Nach 500ms entsperren
        setTimeout(() => {
            previewTourpaketRunning = false;
            console.log('🔓 previewTourpaket ENTSPERRT');
        }, 500);
    }, 100);
}

function previewTourpaketItem(tourpaketId, itemIdx) {
    const suggestion = markerSuggestions.find(s => s.id === tourpaketId);
    if (!suggestion || !suggestion.items[itemIdx]) return;

    const item = suggestion.items[itemIdx];

    currentPreviewId = tourpaketId;

    // Dashboard ZUERST schließen
    closeAdminDashboard();

    // Verzögerung
    setTimeout(() => {
        // Entferne alte Vorschau
        clearPreviewMarkers();

        if (item.isRoute) {
            let points;
            if (item.pointsString) {
                points = item.pointsString.split('|').map(p => {
                    const [lat, lng] = p.split(',').map(parseFloat);
                    return [lat, lng];
                });
            } else if (item.points) {
                points = item.points;
            }

            if (points && points.length > 0) {
                const typeConfig = markerTypes[item.type];
                const color = getDifficultyColor(item.difficulty);

                previewPolyline = L.polyline(points, {
                    color: color,
                    weight: 6,
                    opacity: 0.8,
                    dashArray: '10, 10'
                }).addTo(map);

                previewPolyline.bindPopup(`
                    <strong>VORSCHAU: ${escapeHtml(item.name)}</strong><br>
                    Aus Tourpaket: ${escapeHtml(suggestion.name)}<br>
                    ${typeConfig.icon} ${typeConfig.name}<br>
                    ${points.length} Wegpunkte
                `).openPopup();

                map.fitBounds(points, { padding: [50, 50] });
            }
        } else {
            const typeConfig = markerTypes[item.type];
            const icon = L.divIcon({
                html: `<div style="font-size: 30px; text-shadow: 2px 2px 4px rgba(0,0,0,0.5); animation: pulse 1s infinite;">${typeConfig.icon}</div>`,
                className: 'custom-icon',
                iconSize: [30, 30],
                iconAnchor: [15, 15]
            });

            previewMarker = L.marker([item.lat, item.lng], { icon: icon }).addTo(map);

            previewMarker.bindPopup(`
                <strong>VORSCHAU: ${escapeHtml(item.name)}</strong><br>
                Aus Tourpaket: ${escapeHtml(suggestion.name)}<br>
                ${typeConfig.icon} ${typeConfig.name}<br>
                ${item.difficulty ? getDifficultyLabel(item.difficulty) : ''}
            `).openPopup();

            map.setView([item.lat, item.lng], 15);
        }

        // Banner
        let banner = document.getElementById('previewBanner');
        if (!banner) {
            banner = document.createElement('div');
            banner.id = 'previewBanner';
            banner.style.cssText = `
                position: fixed;
                top: 20px;
                left: 50%;
                transform: translateX(-50%);
                background: var(--accent-orange);
                color: white;
                padding: 1rem 2rem;
                border-radius: 8px;
                box-shadow: 0 4px 6px rgba(0,0,0,0.3);
                z-index: 9999;
                font-weight: bold;
                animation: slideDown 0.3s ease;
                display: flex;
                gap: 1rem;
                align-items: center;
            `;
            document.body.appendChild(banner);
        }

        banner.innerHTML = `
            <span>👁️ VORSCHAU: ${escapeHtml(item.name)}</span>
            <button onclick="returnToAdmin()" style="padding: 0.5rem 1rem; background: white; color: var(--accent-orange); border: none; border-radius: 4px; cursor: pointer; font-weight: bold;">
                ← Zurück
            </button>
            <button onclick="approveTourpaketItem(${tourpaketId}, ${itemIdx})" style="padding: 0.5rem 1rem; background: var(--primary-green); color: white; border: none; border-radius: 4px; cursor: pointer; font-weight: bold;">
                ✅ Annehmen
            </button>
            <button onclick="rejectTourpaketItem(${tourpaketId}, ${itemIdx})" style="padding: 0.5rem 1rem; background: #dc2626; color: white; border: none; border-radius: 4px; cursor: pointer; font-weight: bold;">
                ❌ Ablehnen
            </button>
        `;
    }, 100);
}

function approveTourpaketItem(tourpaketId, itemIdx) {
    const suggestion = markerSuggestions.find(s => s.id === tourpaketId);
    if (!suggestion || !suggestion.items[itemIdx]) return;

    const item = suggestion.items[itemIdx];

    // Confirm-Dialog
    const choice = confirm(`"${item.name}" genehmigen?\n\nOK = Genehmigen\nAbbrechen = Löschen`);

    if (!choice) {
        // Element löschen
        suggestion.items.splice(itemIdx, 1);

        // Wenn Tourpaket leer, komplett entfernen
        if (suggestion.items.length === 0) {
            markerSuggestions = markerSuggestions.filter(s => s.id !== tourpaketId);
        }

        clearPreviewMarkers();
        reopenAdminDashboard();
        return;
    }

    const groupId = Date.now();
    const groupName = suggestion.name;
    const groupDescription = suggestion.description || '';

    const newMarker = {
        id: Date.now(),
        name: item.name,
        type: item.type,
        difficulty: item.difficulty,
        description: item.description,
        groupId: groupId,
        groupName: groupName,
        groupDescription: groupDescription,
        createdAt: new Date().toISOString(),
        approvedAt: new Date().toISOString()
    };

    if (item.address) {
        newMarker.address = item.address;
    }

    if (item.isRoute) {
        newMarker.isRoute = true;
        if (item.pointsString) {
            newMarker.points = item.pointsString.split('|').map(p => {
                const [lat, lng] = p.split(',').map(parseFloat);
                return [lat, lng];
            });
        } else if (item.points) {
            newMarker.points = item.points;
        }
    } else {
        newMarker.lat = item.lat;
        newMarker.lng = item.lng;
    }

    markers.push(newMarker);
    addMarkerToMap(newMarker);
    saveMarkersToStorage();
    updateMarkerList();

    // Zu Firebase hochladen
    if (db) {
        const firebaseMarker = { ...newMarker };
        if (firebaseMarker.points) {
            firebaseMarker.pointsString = firebaseMarker.points.map(p => `${p[0]},${p[1]}`).join('|');
            delete firebaseMarker.points;
        }

        db.collection('markers').add(firebaseMarker)
            .then(() => console.log('✅ Tourpaket-Element zu Firebase hochgeladen'))
            .catch(error => console.error('❌ Firebase Fehler:', error));
    }

    // Element aus Tourpaket entfernen
    suggestion.items.splice(itemIdx, 1);

    // Wenn Tourpaket leer, komplett entfernen
    if (suggestion.items.length === 0) {
        markerSuggestions = markerSuggestions.filter(s => s.id !== tourpaketId);

        if (db && suggestion.firebaseId) {
            db.collection('suggestions').doc(suggestion.firebaseId).update({
                status: 'approved'
            }).catch(error => console.error('Firebase Fehler:', error));
        }
    }

    clearPreviewMarkers();
    reopenAdminDashboard();
}

function rejectTourpaketItem(tourpaketId, itemIdx) {
    if (!confirm('Dieses Element wirklich ablehnen?')) return;

    const suggestion = markerSuggestions.find(s => s.id === tourpaketId);
    if (!suggestion || !suggestion.items[itemIdx]) return;

    const itemName = suggestion.items[itemIdx].name;

    // Element aus Tourpaket entfernen
    suggestion.items.splice(itemIdx, 1);

    // Wenn Tourpaket leer, komplett entfernen
    if (suggestion.items.length === 0) {
        markerSuggestions = markerSuggestions.filter(s => s.id !== tourpaketId);

        if (db && suggestion.firebaseId) {
            db.collection('suggestions').doc(suggestion.firebaseId).update({
                status: 'rejected'
            }).catch(error => console.error('Firebase Fehler:', error));
        }
    }

    clearPreviewMarkers();
    reopenAdminDashboard();

    alert(`❌ "${itemName}" wurde abgelehnt.\n\nVerbleibende Elemente im Tourpaket: ${suggestion.items.length}`);
}

function rejectSuggestion(id) {
    if (!confirm('Vorschlag wirklich ablehnen?')) return;

    const suggestion = markerSuggestions.find(s => s.id === id);
    if (!suggestion) return;

    // SOFORT aus lokaler Liste entfernen (nicht auf Firebase warten)
    markerSuggestions = markerSuggestions.filter(s => s.id !== id);
    updateAdminDashboard(); // UI sofort aktualisieren

    // In Firebase als "rejected" markieren (im Hintergrund)
    if (db && suggestion.firebaseId) {
        db.collection('suggestions').doc(suggestion.firebaseId).update({
            status: 'rejected'
        }).catch(error => {
            console.error('Firebase Fehler (ignoriert):', error);
        });
    } else {
        // Offline-Fallback
        suggestion.status = 'rejected';
        saveSuggestionsToStorage();
    }
}

function previewSuggestion(id) {
    const suggestion = markerSuggestions.find(s => s.id === id);
    if (!suggestion) return;

    console.log('🔍 Vorschau für:', suggestion.name, 'isRoute:', suggestion.isRoute);

    // Speichere ID SOFORT
    currentPreviewId = id;

    // Dashboard ZUERST schließen
    closeAdminDashboard();

    // Kleine Verzögerung damit Dashboard geschlossen ist
    setTimeout(() => {
        // Entferne alte Vorschau
        clearPreviewMarkers();

        if (suggestion.isRoute) {
            let points;
            if (suggestion.pointsString) {
                points = suggestion.pointsString.split('|').map(p => {
                    const [lat, lng] = p.split(',').map(parseFloat);
                    return [lat, lng];
                });
            } else if (suggestion.points) {
                points = suggestion.points;
            }

            console.log('📍 Strecken-Punkte:', points);

            if (points && points.length > 0) {
                const typeConfig = markerTypes[suggestion.type];
                const color = getDifficultyColor(suggestion.difficulty);

                previewPolyline = L.polyline(points, {
                    color: color,
                    weight: 6,
                    opacity: 0.9,
                    dashArray: '10, 10'
                }).addTo(map);

                console.log('✅ Polyline hinzugefügt');

                // Start-Marker
                const startIcon = L.divIcon({
                    html: '<div style="background: #22c55e; color: white; width: 30px; height: 30px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: bold; border: 3px solid white; box-shadow: 0 2px 4px rgba(0,0,0,0.3);">S</div>',
                    className: '',
                    iconSize: [30, 30],
                    iconAnchor: [15, 15]
                });

                // Ziel-Marker
                const endIcon = L.divIcon({
                    html: '<div style="background: #dc2626; color: white; width: 30px; height: 30px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: bold; border: 3px solid white; box-shadow: 0 2px 4px rgba(0,0,0,0.3);">Z</div>',
                    className: '',
                    iconSize: [30, 30],
                    iconAnchor: [15, 15]
                });

                const startMarker = L.marker(points[0], { icon: startIcon }).addTo(map);
                const endMarker = L.marker(points[points.length - 1], { icon: endIcon }).addTo(map);

                previewMarkers.push(startMarker, endMarker);

                // Popup an Mittelpunkt
                const midPoint = Math.floor(points.length / 2);
                const popupMarker = L.marker(points[midPoint], {
                    opacity: 0
                }).addTo(map);

                popupMarker.bindPopup(`
                    <strong>VORSCHAU: ${escapeHtml(suggestion.name)}</strong><br>
                    ${typeConfig.icon} ${typeConfig.name}<br>
                    ${points.length} Wegpunkte<br>
                    <span style="color: ${color};">■</span> ${suggestion.difficulty ? getDifficultyLabel(suggestion.difficulty) : ''}
                `).openPopup();

                previewMarkers.push(popupMarker);

                map.fitBounds(points, { padding: [50, 50] });
            }
        } else {
            // Einzelner Marker - CircleMarker + Icon
            const typeConfig = markerTypes[suggestion.type];
            const markerColor = typeConfig.color || '#22c55e';

            const circleMarker = L.circleMarker([suggestion.lat, suggestion.lng], {
                radius: 15,
                fillColor: markerColor,
                color: '#ffffff',
                weight: 3,
                opacity: 1,
                fillOpacity: 0.8
            }).addTo(map);

            const iconMarker = L.marker([suggestion.lat, suggestion.lng], {
                icon: L.divIcon({
                    html: `<div style="font-size: 1.8rem; text-shadow: 1px 1px 2px white, -1px -1px 2px white; animation: pulse 1s infinite;">${typeConfig.icon}</div>`,
                    className: '',
                    iconSize: [30, 30],
                    iconAnchor: [15, 30]
                }),
                interactive: false,
                zIndexOffset: 1000
            }).addTo(map);

            circleMarker.bindPopup(`
                <strong>VORSCHAU: ${escapeHtml(suggestion.name)}</strong><br>
                ${typeConfig.icon} ${typeConfig.name}<br>
                ${suggestion.difficulty ? getDifficultyLabel(suggestion.difficulty) : ''}
            `).openPopup();

            previewMarker = circleMarker;
            previewMarkers.push(iconMarker);

            map.setView([suggestion.lat, suggestion.lng], 15);
        }

        // Banner zeigen
        showPreviewBanner(id);
    }, 100); // 100ms Verzögerung
}

function clearPreviewMarkers() {
    if (previewMarker) {
        map.removeLayer(previewMarker);
        previewMarker = null;
    }
    if (previewPolyline) {
        map.removeLayer(previewPolyline);
        previewPolyline = null;
    }

    // Alle zusätzlichen Marker entfernen
    previewMarkers.forEach(marker => {
        map.removeLayer(marker);
    });
    previewMarkers = [];

    hidePreviewBanner();
    currentPreviewId = null;
}

function returnToAdmin() {
    clearPreviewMarkers();
    // Admin-Dashboard wieder öffnen
    reopenAdminDashboard();
}

function showPreviewBanner(suggestionId) {
    const suggestion = markerSuggestions.find(s => s.id === suggestionId);
    if (!suggestion) return;

    let banner = document.getElementById('previewBanner');
    if (!banner) {
        banner = document.createElement('div');
        banner.id = 'previewBanner';
        banner.style.cssText = `
            position: fixed;
            top: 20px;
            left: 50%;
            transform: translateX(-50%);
            background: var(--accent-orange);
            color: white;
            padding: 1rem 2rem;
            border-radius: 8px;
            box-shadow: 0 4px 6px rgba(0,0,0,0.3);
            z-index: 9999;
            font-weight: bold;
            animation: slideDown 0.3s ease;
            display: flex;
            gap: 1rem;
            align-items: center;
        `;
        document.body.appendChild(banner);
    }

    banner.innerHTML = `
        <span>👁️ VORSCHAU: ${escapeHtml(suggestion.name)}</span>
        <button onclick="returnToAdmin()" style="padding: 0.5rem 1rem; background: white; color: var(--accent-orange); border: none; border-radius: 4px; cursor: pointer; font-weight: bold;">
            ← Zurück zum Admin
        </button>
        <button onclick="approveSuggestion(${suggestionId})" style="padding: 0.5rem 1rem; background: var(--primary-green); color: white; border: none; border-radius: 4px; cursor: pointer; font-weight: bold;">
            ✅ Annehmen
        </button>
        <button onclick="rejectSuggestion(${suggestionId})" style="padding: 0.5rem 1rem; background: #dc2626; color: white; border: none; border-radius: 4px; cursor: pointer; font-weight: bold;">
            ❌ Ablehnen
        </button>
    `;
}

function hidePreviewBanner() {
    const banner = document.getElementById('previewBanner');
    if (banner) {
        banner.remove();
    }
}
