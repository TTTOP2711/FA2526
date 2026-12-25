// ==================== HILFSFUNKTIONEN ====================

function autoExpandTextarea(e) {
    const textarea = e.target;
    textarea.style.height = 'auto';
    textarea.style.height = Math.min(textarea.scrollHeight, 300) + 'px';
}

// Sicherer Zugriff auf Nachschlage-Tabellen (verhindert Treffer wie "constructor")
function lookup(table, key, fallback) {
    return Object.prototype.hasOwnProperty.call(table, key) ? table[key] : fallback;
}

const DIFFICULTY_NAMES = { easy: 'Leicht', medium: 'Mittel', hard: 'Schwer', extreme: 'Extrem' };
const DIFFICULTY_EMOJI = { easy: '🟢', medium: '🔵', hard: '🔴', extreme: '⚫' };

function difficultyName(d) { return lookup(DIFFICULTY_NAMES, d, ''); }              // "Leicht"
function difficultyText(d) { return difficultyName(d) ? `${DIFFICULTY_EMOJI[d]} ${DIFFICULTY_NAMES[d]}` : ''; }   // "🟢 Leicht" (reiner Text)

// HTML-sichere Variante; unbekannte Werte werden maskiert ausgegeben
function getDifficultyLabel(d) {
    return difficultyText(d) || escapeHtml(d);
}

function getDifficultyColor(d) {
    const colors = { 
        easy: '#22c55e',    // Grün
        medium: '#3b82f6',  // Blau
        hard: '#dc2626',    // Rot
        extreme: '#1f2937'  // Schwarz
    };
    return colors[d] || '#6b7280'; // Grau als Standard
}

function getTimeAgo(dateString) {
    if (!dateString) return 'Unbekannt';

    const now = new Date();
    const past = new Date(dateString);
    const diffMs = now - past;
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return 'Gerade eben';
    if (diffMins < 60) return `vor ${diffMins} Min`;
    if (diffHours < 24) return `vor ${diffHours} Std`;
    if (diffDays < 7) return `vor ${diffDays} Tag${diffDays > 1 ? 'en' : ''}`;
    return past.toLocaleDateString('de-DE');
}

// Schützt vor HTML-Injection: Nutzertexte immer hiermit in innerHTML/Popups einsetzen
function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// 850 → "850 m", 1250 → "1,3 km"
function formatLength(meters) {
    if (!meters) return '0 m';
    return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1).replace('.', ',')} km`;
}

// localStorage kann fehlen oder gesperrt sein (z.B. im privaten Modus)
function lsGet(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
function lsSet(key, value) { try { localStorage.setItem(key, value); } catch (e) { /* ignorieren */ } }
function lsRemove(key) { try { localStorage.removeItem(key); } catch (e) { /* ignorieren */ } }
