// ==================== BESUCHER-STATISTIK ====================

// ==================== BESUCHER-TRACKING ====================

function trackPageView() {
    if (!db) {
        console.log('⚠️ Kein Firebase - Besucher-Tracking übersprungen');
        return;
    }

    // Prüfe ob dieser Besuch bereits gezählt wurde (in dieser Session)
    const hasVisited = sessionStorage.getItem('mtb_visited');

    if (hasVisited) {
        console.log('✅ Besucher bereits in dieser Session gezählt');
        return;
    }

    // Markiere als besucht in dieser Session
    sessionStorage.setItem('mtb_visited', 'true');

    const statsRef = db.collection('stats').doc('pageviews');

    // Verwende Firebase increment() um Zähler zu erhöhen
    statsRef.set({
        count: firebase.firestore.FieldValue.increment(1),
        lastVisit: new Date().toISOString()
    }, { merge: true })
        .then(() => {
            console.log('✅ Seitenaufruf gezählt');
        })
        .catch(error => {
            console.error('❌ Besucher-Tracking Fehler:', error);
        });
}

function loadPageViewStats() {
    if (!db) {
        document.getElementById('pageviewCount').textContent = '0';
        return;
    }

    db.collection('stats').doc('pageviews')
        .onSnapshot((doc) => {
            if (doc.exists) {
                const data = doc.data();
                const count = data.count || 0;
                document.getElementById('pageviewCount').textContent = count.toLocaleString('de-DE');

                // Letzter Besuch anzeigen
                if (data.lastVisit) {
                    const lastVisit = new Date(data.lastVisit);
                    document.getElementById('lastVisit').textContent = lastVisit.toLocaleString('de-DE');
                }
            } else {
                document.getElementById('pageviewCount').textContent = '0';
            }
        }, (error) => {
            console.error('❌ Fehler beim Laden der Stats:', error);
            document.getElementById('pageviewCount').textContent = '?';
        });
}
