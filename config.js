// ==================== KONFIGURATION: FIREBASE, ADMIN, MARKER-TYPEN, KARTENLAYER ====================

// ==================== FIREBASE BACKEND ====================
// NOTIZ: Firebase ist eine Backend-as-a-Service (BaaS) Plattform von Google
// Vorteil: Kein eigener Server nötig! Firebase übernimmt Datenbank, Hosting, etc.
// firebaseConfig enthält die Zugangsdaten für mein Firebase-Projekt
const firebaseConfig = {
    apiKey: "AIzaSyBmk6-WZp4g-lPfIrZBFMGKUB5SWpEmzdE",
    authDomain: "facharbeit-mtb-und-trails.firebaseapp.com",
    projectId: "facharbeit-mtb-und-trails",
    storageBucket: "facharbeit-mtb-und-trails.firebasestorage.app",
    messagingSenderId: "639798778772",
    appId: "1:639798778772:web:21ebded979a096873f4d81",
    measurementId: "G-C6KBMTZY5W"
};

// Firebase initialisieren und Verbindung herstellen
// NOTIZ: db (database) ist die Firestore-Datenbank
// Firestore = NoSQL Cloud-Datenbank (speichert Daten als "Dokumente" in "Collections")
let db = null;
let auth = null;   // Firebase Authentication (Admin-Login)

try {
    firebase.initializeApp(firebaseConfig);
    db = firebase.firestore();
    console.log('✅ Firebase verbunden!');
} catch (error) {
    // NOTIZ: Fallback auf Offline-Modus wenn Firebase nicht erreichbar ist
    // Die App funktioniert dann nur mit LocalStorage (Browser-Speicher)
    console.error('❌ Firebase Fehler:', error);
    alert('⚠️ Firebase-Verbindung fehlgeschlagen. Offline-Modus aktiv.');
}

// Authentication separat starten, damit ein Fehler hier die Datenbank nicht beeinträchtigt
try {
    auth = firebase.auth();
} catch (error) {
    console.error('❌ Firebase Authentication nicht verfügbar:', error);
}

// Admin-System
// Der Admin-Login läuft über Firebase Authentication (E-Mail + Passwort).
// Wer Admin ist, legen die Firestore-Regeln fest (siehe firebase/firestore.rules) – nicht dieser Code.
const ADMIN_EMAIL = 'Lenardo.krueger@icloud.com';

// ==================== MARKER-TYPEN & KONFIGURATION ====================
// NOTIZ: Object als "Lookup-Table" / "Dictionary"
// Vorteil: Zugriff über Key z.B. markerTypes['trail'] statt if/else-Ketten
// Jeder Typ hat: name (deutsch), icon (Emoji), color (Hex-Code für Styling)
const markerTypes = {
    trail: { name: 'Trail', icon: '🚵', color: '#4a7c2c' },
    danger: { name: 'Gefahrenstelle', icon: '⚠️', color: '#dc2626' },
    viewpoint: { name: 'Aussichtspunkt', icon: '🏔️', color: '#2563eb' },
    service: { name: 'Service', icon: '🔧', color: '#d97316' },
    parking: { name: 'Parkplatz', icon: '🅿️', color: '#6366f1' },
    startpoint: { name: 'Startpunkt', icon: '🏁', color: '#10b981' },
    route: { name: 'Strecke', icon: '📍', color: '#8b5cf6' }
};

// Schwierigkeitsgrade-Farben
const difficultyColors = {
    easy: '#22c55e',      // Grün
    medium: '#3b82f6',    // Blau
    hard: '#ef4444',      // Rot
    extreme: '#000000'    // Schwarz
};

// ==================== KARTEN-LAYER ====================
// NOTIZ: Leaflet Tile Layers = verschiedene Kartenansichten
// Tiles = kleine Bildkacheln die zusammen die Karte ergeben
// {z}/{x}/{y} = Zoom-Level / X-Koordinate / Y-Koordinate (URL-Template)
const mapLayers = {
    standard: L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap',
        maxZoom: 19
    }),
    satellite: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        attribution: '© Esri',
        maxZoom: 19
    }),
    // NOTIZ: L.layerGroup = kombiniert mehrere Layer (Satellit + Straßen-Overlay)
    hybrid: L.layerGroup([
        L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
            maxZoom: 19
        }),
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            opacity: 0.3,
            maxZoom: 19
        })
    ]),
    terrain: L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenTopoMap',
        maxZoom: 17
    })
};

// ==================== FOTO-HOSTING: CLOUDINARY (Phase 1) ====================
// Gratis-Konto ohne Kreditkarte. Beide Werte stehen im Cloudinary-Dashboard (siehe Anleitung).
// Der Upload-Preset muss "Unsigned" sein, damit Uploads direkt aus dem Browser funktionieren.
const CLOUDINARY = {
    cloudName: 'kxkkyk1y',
    uploadPreset: 'mtb_unsigned'
};
