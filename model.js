// ==================== DATENMODELL (NEU, ab Phase 1) ====================
/*
  Collections in Firestore:

  places   Parks und Werkstätten
           { kind: 'park' | 'shop', parkType (nur bei park), name, description, lat, lng,
             address {full, street, postcode, city, country},
             contact {operator, phone, email, website},
             openingHours / fees / other: { text, photo },   // photo = Foto-Objekt oder null
             photos: [ { url, publicId, width, height } ],
             status, createdAt, approvedAt, legacy, isTest }
  trails   Strecken (placeId = Park, oder null für freistehende Strecken)
           { placeId, name, description, difficulty, trailType, pointsString,
             lengthM, ascentM, descentM, minElevationM, maxElevationM,
             sections: [ { name, difficulty, fromIndex, toIndex } ], photos, ... }
  pois     Punkte: Parkplatz, Highlight, Gefahrenstelle, Aussichtspunkt, Startpunkt, Service
           { kind, name, description, lat, lng, parentType: 'place' | 'trail' | null, parentId, photos, ... }
  markers  ALTES Modell – bleibt unverändert, bis Karte und Admin umgebaut sind (Phase 2–5)

  Regeln:
  - Geometrie als String "lat,lng|lat,lng" (Firestore erlaubt keine verschachtelten Arrays)
  - Kennzahlen eines Parks (Trailanzahl, Gesamtstrecke, Höhenunterschied) werden berechnet, nicht gespeichert
  - Fotos liegen bei Cloudinary, in Firestore stehen nur die URLs
*/

const COLLECTIONS = { places: 'places', trails: 'trails', pois: 'pois', legacyMarkers: 'markers' };

const parkTypes = {
    bikepark:  { name: 'Bikepark',  icon: '🚠', color: '#dc2626' },
    trailpark: { name: 'Trailpark', icon: '🌲', color: '#4a7c2c' },
    dirtpark:  { name: 'Dirtpark',  icon: '🤸', color: '#92400e' },
    pumptrack: { name: 'Pumptrack', icon: '🔄', color: '#2563eb' },
    skatepark: { name: 'Skatepark', icon: '🛹', color: '#6366f1' }
};

const shopType = { name: 'Werkstatt', icon: '🔧', color: '#d97316' };

const poiKinds = {
    parking:    { name: 'Parkplatz',      icon: '🅿️', color: '#6366f1' },
    highlight:  { name: 'Highlight',      icon: '⭐', color: '#eab308' },
    danger:     { name: 'Gefahrenstelle', icon: '⚠️', color: '#dc2626' },
    viewpoint:  { name: 'Aussichtspunkt', icon: '🏔️', color: '#2563eb' },
    startpoint: { name: 'Startpunkt',     icon: '🏁', color: '#10b981' },
    service:    { name: 'Service-Punkt',  icon: '🛠️', color: '#d97316' }
};

const trailKinds = {
    flow: 'Flowtrail', downhill: 'Downhill', enduro: 'Enduro', singletrack: 'Singletrail',
    xc: 'Cross-Country', uphill: 'Uphill', jumpline: 'Jumpline', other: 'Sonstiges'
};

// ---------- Geometrie ----------
function encodePoints(points) {
    return points.map(p => `${p[0]},${p[1]}`).join('|');
}

function decodePoints(str) {
    if (!str) return [];
    return str.split('|')
        .map(p => p.split(',').map(parseFloat))
        .filter(p => p.length === 2 && !isNaN(p[0]) && !isNaN(p[1]));
}

function distanceMeters(a, b) {
    const R = 6371000;
    const rad = Math.PI / 180;
    const dLat = (b[0] - a[0]) * rad, dLon = (b[1] - a[1]) * rad;
    const h = Math.sin(dLat / 2) ** 2 +
              Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function pathLengthMeters(points) {
    let sum = 0;
    for (let i = 1; i < points.length; i++) sum += distanceMeters(points[i - 1], points[i]);
    return sum;
}

// Höhen (in Metern) passend zu den Punkten einer Strecke, als "700,698,690,..."
function encodeElevations(values) { return values.map(v => Math.round(v)).join(','); }

function decodeElevations(str) {
    if (!str) return [];
    return str.split(',').map(parseFloat).filter(v => !isNaN(v));
}

function computeElevationStats(values) {
    let ascent = 0, descent = 0;
    for (let i = 1; i < values.length; i++) {
        const d = values[i] - values[i - 1];
        if (d > 0) ascent += d; else descent -= d;
    }
    return { ascentM: Math.round(ascent), descentM: Math.round(descent), minM: Math.min.apply(null, values), maxM: Math.max.apply(null, values) };
}

// ---------- Dokument-Vorlagen (alle Felder mit Standardwerten) ----------
function emptyAddress() {
    return { full: '', street: '', postcode: '', city: '', country: 'Deutschland' };
}

function emptyInfoBlock() {
    return { text: '', photo: null };
}

function buildPlaceDoc(f) {
    const now = new Date().toISOString();
    return Object.assign({
        kind: 'park', parkType: null, name: '', description: '', lat: null, lng: null,
        address: emptyAddress(),
        contact: { operator: '', phone: '', email: '', website: '' },
        openingHours: emptyInfoBlock(), fees: emptyInfoBlock(), other: emptyInfoBlock(),
        photos: [], status: 'published', createdAt: now, approvedAt: now
    }, f);
}

function buildTrailDoc(f) {
    const now = new Date().toISOString();
    return Object.assign({
        placeId: null, name: '', description: '', difficulty: 'medium', trailType: 'other',
        pointsString: '', elevationString: '', lengthM: 0, ascentM: null, descentM: null, minElevationM: null, maxElevationM: null,
        sections: [], photos: [], address: null, status: 'published', createdAt: now, approvedAt: now
    }, f);
}

function buildPoiDoc(f) {
    const now = new Date().toISOString();
    return Object.assign({
        kind: 'highlight', name: '', description: '', lat: null, lng: null,
        parentType: null, parentId: null, photos: [], status: 'published', createdAt: now, approvedAt: now
    }, f);
}

// ---------- Berechnete Kennzahlen eines Parks ----------
function computePlaceStats(placeId, trailList) {
    const list = (trailList || modelData.trails).filter(t => t.placeId === placeId);
    const sum = key => list.reduce((s, t) => s + (t[key] || 0), 0);
    const maxes = list.map(t => t.maxElevationM).filter(v => v != null);
    const mins = list.map(t => t.minElevationM).filter(v => v != null);
    return {
        trailCount: list.length,
        totalLengthM: sum('lengthM'),
        ascentM: sum('ascentM'),
        descentM: sum('descentM'),
        elevationDiffM: (maxes.length && mins.length) ? Math.max(...maxes) - Math.min(...mins) : null
    };
}

// ---------- Firestore-Zugriff ----------
function newId(collection) {
    return db.collection(collection).doc().id;   // Auto-ID, wird lokal erzeugt
}

async function loadModelData() {
    if (!db) throw new Error('Keine Firebase-Verbindung');
    const out = {};
    for (const key of ['places', 'trails', 'pois']) {
        const snap = await db.collection(COLLECTIONS[key]).get();
        out[key] = snap.docs.map(d => Object.assign({ id: d.id }, d.data()));
    }
    modelData = out;
    return out;
}

// Schreibt mehrere Dokumente gebündelt (Firestore erlaubt max. 500 pro Batch)
async function commitOps(ops) {
    for (let i = 0; i < ops.length; i += 400) {
        const batch = db.batch();
        ops.slice(i, i + 400).forEach(op => {
            // JSON-Rundlauf entfernt "undefined"-Werte, die Firestore ablehnt
            batch.set(db.collection(op.collection).doc(op.id), JSON.parse(JSON.stringify(op.data)));
        });
        await batch.commit();
    }
}
