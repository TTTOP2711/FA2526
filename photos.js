// ==================== FOTOS (Cloudinary) ====================
// Ablauf: Foto im Browser verkleinern → direkt zu Cloudinary hochladen → nur die URL in Firestore speichern.
// Durch das Verkleinern (Canvas) werden außerdem EXIF-Daten inkl. GPS-Position aus dem Foto entfernt.

function isCloudinaryConfigured() {
    return CLOUDINARY.cloudName && !CLOUDINARY.cloudName.startsWith('HIER_') &&
           CLOUDINARY.uploadPreset && !CLOUDINARY.uploadPreset.startsWith('HIER_');
}

async function resizeImage(file, maxSide, quality) {
    maxSide = maxSide || 1600;
    quality = quality || 0.82;
    if (!file.type.startsWith('image/')) throw new Error('Bitte eine Bilddatei auswählen.');
    if (file.size > 30 * 1024 * 1024) throw new Error('Das Foto ist zu groß (max. 30 MB).');

    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const w = Math.round(bitmap.width * scale), h = Math.round(bitmap.height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(bitmap, 0, 0, w, h);
    if (bitmap.close) bitmap.close();

    return new Promise((resolve, reject) => {
        canvas.toBlob(b => b ? resolve(b) : reject(new Error('Foto konnte nicht verkleinert werden.')), 'image/jpeg', quality);
    });
}

async function uploadPhoto(file) {
    if (!isCloudinaryConfigured()) throw new Error('Cloudinary ist noch nicht eingerichtet (js/config.js).');
    const blob = await resizeImage(file);

    const form = new FormData();
    form.append('file', blob, 'photo.jpg');
    form.append('upload_preset', CLOUDINARY.uploadPreset);

    const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY.cloudName}/image/upload`, { method: 'POST', body: form });
    const data = await res.json();
    if (!res.ok) throw new Error((data.error && data.error.message) || 'Upload fehlgeschlagen');

    return {
        url: data.secure_url,
        publicId: data.public_id,
        width: data.width,
        height: data.height,
        deleteToken: data.delete_token || null   // nur vorhanden, wenn der Preset "Return delete token" aktiviert hat
    };
}

// Foto-URL in gewünschter Breite (Cloudinary verkleinert und wählt das beste Format automatisch)
function photoUrl(photoOrUrl, width) {
    const url = typeof photoOrUrl === 'string' ? photoOrUrl : (photoOrUrl && photoOrUrl.url);
    if (!url) return '';
    if (!url.includes('res.cloudinary.com')) return url;
    return url.replace('/upload/', `/upload/w_${width || 800},c_limit,f_auto,q_auto/`);
}

// Löschen vom Browser aus geht nur kurz nach dem Upload (Token ist 10 Minuten gültig)
async function deletePhotoByToken(token) {
    const form = new FormData();
    form.append('token', token);
    const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY.cloudName}/delete_by_token`, { method: 'POST', body: form });
    if (!res.ok) throw new Error('Löschen fehlgeschlagen (Token älter als 10 Minuten?)');
}
