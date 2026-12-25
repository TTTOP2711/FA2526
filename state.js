// ==================== GLOBALER ZUSTAND (ALLE VERÄNDERLICHEN VARIABLEN AN EINER STELLE) ====================

// ==================== VARIABLEN ====================
let map;

let currentLayer;

let markers = [];

let tempMarkerData = null;

let routeMode = false;

let routePoints = [];

let tempPolyline = null;

let tempRouteMarkers = []; // Array für die temporären Punkt-Marker

let waitingForType = false;

let clickedPosition = null;

// Tourpaket-System
let currentGroup = null; // { id, name, items: [], mainRoute: {} }

let groupMode = false;

let tempGroupPreviewMarkers = []; // Temporäre Marker/Linien für Tourpaket-Vorschau

let tourpaketHighlightLayers = []; // Temporäre Hervorhebungs-Layer

let isAdminLoggedIn = false;
let suggestionsUnsubscribe = null;   // beendet den Echtzeit-Listener der Vorschläge

let markerSuggestions = []; // Vorschläge von Nutzern

let editingMarkerId = null; // ID des Markers der gerade bearbeitet wird

// Debounce-Variable für showGroupOnMap
let showGroupOnMapRunning = false;

let searchTimeout;

// Debounce-Variable für previewTourpaket
let previewTourpaketRunning = false;

// Variable für temporäre Vorschau-Marker
let previewMarker = null;

let previewPolyline = null;

let previewMarkers = []; // Array für mehrere Marker bei Strecken

let currentPreviewId = null;

// Neues Datenmodell (Phase 1): wird von loadModelData() in model.js gefüllt
let modelData = { places: [], trails: [], pois: [] };

// Migration: letzter Trockenlauf (wird von "Migration ausführen" verwendet)
let lastMigrationPlan = null;
let lastTestPhoto = null;

// Neue Objekte auf der Karte (Phase 2)
let legacyLayer = null, placesCluster = null, trailsLayer = null, poisLayer = null;
let mapObjects = { place: {}, trail: {}, poi: {}, anchor: {} };   // Karten-Symbole nach Typ und ID
let selectedItem = null;      // { type: 'place' | 'trail' | 'poi', id }
let sheetItem = null;          // { type, id } des Objekts, das im Panel angezeigt wird
let sheetStack = [];           // Verlauf für den Zurück-Knopf (z.B. Park → Strecke)
let sheetMap = null;           // kleine Satellitenkarte in der Strecken-Ansicht
let sheetSignature = '';       // erkennt, ob sich die angezeigten Daten geändert haben
let modelRenderTimer = null;
let migratedLegacyIds = new Set();   // alte Marker, die schon migriert sind (werden nicht mehr gezeichnet)

// Hinzufügen (Phase 5)
let addMenuLatLng = null, addMenuType = null, addPin = null;
let mapTool = null;            // aktives Karten-Werkzeug: { kind: 'draw' | 'pick', ... }
let drawLayer = null;          // Linie und Punkte beim Zeichnen
let draft = null;              // Entwurf des Assistenten
let wizardSub = null;          // offenes Teilformular (Strecke oder Punkt) im Assistenten
let wizardSubmitting = false;
const uploadTokens = {};       // Lösch-Token frisch hochgeladener Fotos (nur im Speicher, nie gespeichert)
