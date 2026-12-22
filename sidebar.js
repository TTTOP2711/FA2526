// ==================== SEITENLEISTE: MARKER-LISTE UND DETAILANSICHT ====================

function showMarkerDetails(markerId) {
    const marker = markers.find(m => m.id === markerId);
    if (!marker) return;

    const typeConfig = markerTypes[marker.type];

    // Sammle alle Marker der gleichen Gruppe
    // NOTIZ: .filter() = Array-Methode die nur Elemente behält die Bedingung erfüllen
    // Hier: Alle Marker MIT gleicher groupId ABER OHNE den aktuellen Marker (m.id !== markerId)
    // Arrow Function: m => ... ist Kurzform für function(m) { return ... }
    let groupMarkers = [];
    if (marker.groupId) {
        groupMarkers = markers.filter(m => m.groupId === marker.groupId && m.id !== markerId);
    }

    let detailsHTML = `
        <div style="background-color: var(--light-beige); padding: 1.5rem; border-radius: 8px; border-left: 4px solid ${typeConfig.color};">
            <h2 style="margin: 0 0 1rem 0; color: var(--primary-green);">
                ${typeConfig.icon} ${escapeHtml(marker.name)}
            </h2>

            <div style="margin-bottom: 1rem;">
                <p style="margin: 0.5rem 0;"><strong>Typ:</strong> ${typeConfig.name}</p>
                ${marker.difficulty ? `<p style="margin: 0.5rem 0;"><strong>Schwierigkeit:</strong> ${getDifficultyLabel(marker.difficulty)}</p>` : ''}
                ${marker.description ? `<p style="margin: 0.5rem 0;"><strong>Beschreibung:</strong> ${escapeHtml(marker.description)}</p>` : ''}
                ${marker.address && marker.address.full ? `<p style="margin: 0.5rem 0;"><strong>📍 Adresse:</strong> ${escapeHtml(marker.address.full)}</p>` : ''}

                ${marker.isRoute ? 
                    `<p style="margin: 0.5rem 0;"><strong>Wegpunkte:</strong> ${marker.points.length}</p>` :
                    `<p style="margin: 0.5rem 0; font-size: 0.85rem; color: #666;"><strong>Koordinaten:</strong> ${marker.lat.toFixed(5)}, ${marker.lng.toFixed(5)}</p>`
                }

                ${marker.createdAt ? `<p style="margin: 0.5rem 0; font-size: 0.85rem; color: #999;">🕐 Hinzugefügt: ${new Date(marker.createdAt).toLocaleString('de-DE')}</p>` : ''}
            </div>

            ${marker.groupId ? `
                <div style="background: white; padding: 1rem; border-radius: 5px; margin-top: 1rem;">
                    <p style="margin: 0 0 0.5rem 0; font-weight: 600; color: var(--accent-orange);">
                        🔗 Teil von: ${escapeHtml(marker.groupName)}
                    </p>
                    ${marker.groupDescription ? `<p style="margin: 0.5rem 0; font-size: 0.9rem; color: #666;">${escapeHtml(marker.groupDescription)}</p>` : ''}
                    <button class="btn btn-primary" onclick="showGroupView('${marker.groupId}')" style="width: 100%; margin-top: 0.5rem;">
                        📦 Gesamtes Tourpaket anzeigen
                    </button>
                </div>
            ` : ''}
        </div>
    `;

    // Verknüpfte Punkte anzeigen
    if (groupMarkers.length > 0) {
        detailsHTML += `
            <div style="margin-top: 1.5rem;">
                <h3 style="color: var(--primary-green); margin-bottom: 1rem;">🔗 Weitere Punkte im Tourpaket (${groupMarkers.length})</h3>
                ${groupMarkers.map(m => {
                    const mType = markerTypes[m.type];
                    return `
                        <div onclick="showMarkerDetails(${m.id})" style="background: var(--light-beige); padding: 0.8rem; margin-bottom: 0.5rem; border-radius: 5px; border-left: 3px solid ${mType.color}; cursor: pointer; transition: all 0.2s;">
                            <div style="display: flex; justify-content: space-between; align-items: center;">
                                <div>
                                    <strong>${mType.icon} ${escapeHtml(m.name)}</strong>
                                    <div style="font-size: 0.85rem; color: #666; margin-top: 0.2rem;">${mType.name}</div>
                                </div>
                                <span style="color: var(--accent-orange); font-size: 1.2rem;">→</span>
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
        `;
    }

    document.getElementById('markerDetailsContent').innerHTML = detailsHTML;
    document.getElementById('markerDetailsView').style.display = 'block';
    document.getElementById('markerListSection').style.display = 'none';
}

function closeMarkerDetails() {
    document.getElementById('markerDetailsView').style.display = 'none';
    document.getElementById('markerListSection').style.display = 'block';
}

function showGroupView(groupId) {
    const groupMarkers = markers.filter(m => m.groupId == groupId);
    if (groupMarkers.length === 0) return;

    const firstMarker = groupMarkers[0];

    let groupHTML = `
        <div style="background-color: var(--light-beige); padding: 1.5rem; border-radius: 8px; border-left: 4px solid var(--accent-orange);">
            <h2 style="margin: 0 0 1rem 0; color: var(--primary-green);">
                📦 ${escapeHtml(firstMarker.groupName)}
            </h2>

            ${firstMarker.groupDescription ? `<p style="margin-bottom: 1rem; color: #666;">${escapeHtml(firstMarker.groupDescription)}</p>` : ''}

            <p style="font-weight: 600; margin-bottom: 1rem;">
                ${groupMarkers.length} Punkte in diesem Tourpaket
            </p>
        </div>

        <div style="margin-top: 1.5rem;">
            <h3 style="color: var(--primary-green); margin-bottom: 1rem;">📍 Alle Punkte</h3>
            ${groupMarkers.map((m, idx) => {
                const mType = markerTypes[m.type];
                return `
                    <div onclick="showMarkerDetails(${m.id})" style="background: var(--light-beige); padding: 1rem; margin-bottom: 0.8rem; border-radius: 5px; border-left: 3px solid ${mType.color}; cursor: pointer;">
                        <div style="display: flex; justify-content: space-between; align-items: start;">
                            <div style="flex: 1;">
                                <div style="font-weight: 600; margin-bottom: 0.3rem;">
                                    ${idx + 1}. ${mType.icon} ${escapeHtml(m.name)}
                                </div>
                                <div style="font-size: 0.85rem; color: #666;">
                                    ${mType.name}${m.difficulty ? ' • ' + getDifficultyLabel(m.difficulty) : ''}
                                </div>
                                ${m.description ? `<div style="font-size: 0.85rem; color: #888; margin-top: 0.3rem;">${escapeHtml(m.description.substring(0, 60))}${m.description.length > 60 ? '...' : ''}</div>` : ''}
                            </div>
                            <span style="color: var(--accent-orange); font-size: 1.2rem; margin-left: 0.5rem;">→</span>
                        </div>
                    </div>
                `;
            }).join('')}
        </div>
    `;

    document.getElementById('markerDetailsContent').innerHTML = groupHTML;
    document.getElementById('markerDetailsView').style.display = 'block';
    document.getElementById('markerListSection').style.display = 'none';

    // Zeige alle Punkte der Gruppe auf Karte
    const allCoords = [];
    groupMarkers.forEach(m => {
        if (m.isRoute && m.points) {
            allCoords.push(...m.points);
        } else {
            allCoords.push([m.lat, m.lng]);
        }
    });

    if (allCoords.length > 0) {
        const bounds = L.latLngBounds(allCoords);
        map.fitBounds(bounds, { padding: [50, 50] });
    }
}

function updateMarkerList() {
    const container = document.getElementById('markerListContainer');

    if (markers.length === 0) {
        container.innerHTML = '<p style="color: #999; text-align: center; padding: 1rem;">Noch keine Marker</p>';
        return;
    }

    // Sortiere nach Erstellungsdatum (neueste zuerst) und nimm die ersten 5
    const recentMarkers = [...markers]
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .slice(0, 5);

    container.innerHTML = recentMarkers.map(m => {
        const t = markerTypes[m.type];
        const coordDisplay = m.isRoute 
            ? `${m.points.length} Wegpunkte` 
            : `📍 ${m.lat.toFixed(4)}, ${m.lng.toFixed(4)}`;

        const groupBadge = m.groupId ? `<div class="marker-group-badge">🔗 ${escapeHtml(m.groupName)}</div>` : '';

        // Zeitstempel anzeigen
        const timeAgo = getTimeAgo(m.createdAt);

        return `
            <div class="marker-item" onclick="focusMarker(${m.isRoute ? 'null' : m.lat}, ${m.isRoute ? 'null' : m.lng}, ${m.isRoute}, ${m.id})">
                <div class="marker-item-header">
                    <span class="marker-item-title">${escapeHtml(m.name)}</span>
                    <span class="marker-item-type">${t.icon}</span>
                </div>
                <div class="marker-item-coords">${coordDisplay}</div>
                <div style="font-size: 0.75rem; color: #999; margin-top: 0.3rem;">🕐 ${timeAgo}</div>
                ${groupBadge}
            </div>
        `;
    }).join('');

    if (markers.length > 5) {
        container.innerHTML += `<p style="text-align: center; color: #999; font-size: 0.85rem; margin-top: 1rem;">... und ${markers.length - 5} weitere Marker</p>`;
    }
}
