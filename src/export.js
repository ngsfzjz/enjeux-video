// The film is the selected take. A separate text file keeps its credits editable.
(() => {
  const panel = $('export');
  const video = $('export-video');
  const seek = $('export-seek');
  const format = $('export-format');
  const contribution = $('credit-text');
  const draftKey = 'la-berge.contribution.v1:' + location.pathname;
  const example = 'J’ai choisi un cadrage à hauteur du chat. J’ai réécrit les prompts pour qu’il lève la tête vers Yuki, puis j’ai retenu cette prise au montage.';
  let draft = example;
  let statusTimer;
  let replayFrame;
  let resumePlayback = false;
  try { draft = localStorage.getItem(draftKey) ?? example; } catch {}
  contribution.value = draft;
  $('credit-character').src = still.girl;
  $('credit-scene').src = still.film04;
  video.poster = still.river;

  function showStatus(text) {
    clearTimeout(statusTimer);
    $('export-status').textContent = text;
    statusTimer = setTimeout(() => { $('export-status').textContent = ''; }, 3000);
  }

  function displayCount() {
    $('credit-count').textContent = contribution.value.length + ' / ' + contribution.maxLength;
  }

  function refresh() {
    const empty = !draft.trim();
    const showError = empty && format.value !== 'mp4';
    $('credit-error').hidden = !showError;
    $('credit-save').hidden = showError;
    contribution.setAttribute('aria-invalid', String(showError));
    $('export-download').disabled = showError;
    $('credit-copy').disabled = empty;
    $('credit-replay').disabled = empty;
    $('export-filename').textContent = format.value === 'txt' ? 'La_berge_credits.txt' : 'La_berge.' + format.value;
    $('export-info').textContent = format.value === 'txt' ? 'Texte · UTF-8' : '1920 × 1080 · 10 s';
    displayCount();
  }

  function stopReplay() {
    if (!replayFrame) return;
    cancelAnimationFrame(replayFrame);
    replayFrame = 0;
    contribution.value = draft;
    contribution.readOnly = false;
    contribution.scrollTop = 0;
    displayCount();
  }

  function replay() {
    stopReplay();
    if (!draft.trim()) return;
    const letters = Array.from(draft);
    const start = performance.now();
    contribution.readOnly = true;
    function type(now) {
      const progress = clamp((now - start) / 1900, 0, 1);
      contribution.value = letters.slice(0, Math.ceil(letters.length * progress)).join('');
      contribution.scrollTop = contribution.scrollHeight;
      displayCount();
      if (progress < 1) replayFrame = requestAnimationFrame(type);
      else stopReplay();
    }
    replayFrame = requestAnimationFrame(type);
  }

  $('credit-replay').onclick = replay;
  contribution.addEventListener('focus', stopReplay);
  contribution.oninput = () => {
    draft = contribution.value;
    try {
      localStorage.setItem(draftKey, draft);
      $('credit-save').replaceChildren(icon('check'), 'Enregistré sur cet appareil');
    } catch {
      $('credit-save').textContent = 'Brouillon disponible jusqu’à la fermeture de la page';
    }
    refresh();
  };
  $('credit-save').replaceChildren(icon('edit'), 'Texte modifiable');
  format.onchange = refresh;
  refresh();

  function credits() {
    return [
      'La berge', '',
      'Ma contribution — Lucas', draft.trim(), '',
      'Personnage original — Yuki, créée par Sophie.',
      'IA — Updream a généré le décor et animé la scène à partir de l’image de référence.', ''
    ].join('\r\n');
  }

  $('credit-copy').onclick = async () => {
    stopReplay();
    try {
      await navigator.clipboard.writeText(credits());
      showStatus('Crédits copiés');
    } catch {
      format.value = 'txt';
      refresh();
      showStatus('Copie indisponible. Exporte les crédits en fichier texte.');
    }
  };

  // Store the two files without recompressing the MP4. ZIP headers use little-endian fields.
  const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
    for (let bit = 0; bit < 8; bit++) {
      value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
    }
    return value;
  });
  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
    return (crc ^ 0xffffffff) >>> 0;
  }
  const encoder = new TextEncoder();
  function zipFiles(files) {
    const parts = [];
    const directory = [];
    let offset = 0;
    let directorySize = 0;
    const now = new Date();
    const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    for (const [name, bytes] of files) {
      const filename = encoder.encode(name);
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(10, time, true);
      local.setUint16(12, date, true);
      local.setUint32(14, crc32(bytes), true);
      local.setUint32(18, bytes.length, true);
      local.setUint32(22, bytes.length, true);
      local.setUint16(26, filename.length, true);
      const entry = new DataView(new ArrayBuffer(46));
      entry.setUint32(0, 0x02014b50, true);
      entry.setUint16(4, 20, true);
      new Uint8Array(entry.buffer).set(new Uint8Array(local.buffer, 4), 6);
      entry.setUint32(42, offset, true);
      parts.push(local, filename, bytes);
      directory.push(entry, filename);
      offset += local.byteLength + filename.length + bytes.length;
      directorySize += entry.byteLength + filename.length;
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, directorySize, true);
    end.setUint32(16, offset, true);
    return new Blob([...parts, ...directory, end], {type: 'application/zip'});
  }

  $('export-download').onclick = async () => {
    stopReplay();
    const kind = format.value;
    const filename = $('export-filename').textContent;
    const text = encoder.encode('\uFEFF' + credits());
    const url = videoSource();
    $('export-download').disabled = true;
    try {
      let href = url;
      if (kind === 'txt') {
        href = URL.createObjectURL(new Blob([text], {type: 'text/plain;charset=utf-8'}));
      } else if (kind === 'zip') {
        const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
        href = URL.createObjectURL(zipFiles([['La_berge.mp4', bytes], ['La_berge_credits.txt', text]]));
      }
      const link = document.createElement('a');
      link.href = href;
      link.download = filename;
      document.body.append(link);
      link.click();
      link.remove();
      if (href !== url) setTimeout(() => URL.revokeObjectURL(href), 60000);
      showStatus('Téléchargement lancé · ' + filename);
    } catch {
      showStatus('Échec de l’export. Réessaie ou télécharge les fichiers séparément.');
    } finally {
      refresh();
    }
  };

  function timecode(seconds) {
    return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
  }
  function updatePlayButton() {
    const play = $('export-play');
    play.replaceChildren(icon(video.paused ? 'play' : 'pause'));
    play.setAttribute('aria-label', video.paused ? 'Lire l’aperçu' : 'Mettre en pause');
  }
  function togglePlay() {
    if (!video.paused) video.pause();
    else video.play().catch(() => showStatus('Lecture indisponible dans ce navigateur.'));
  }
  video.onloadedmetadata = () => {
    seek.max = video.duration;
    $('export-end').textContent = timecode(video.duration);
  };
  video.onerror = () => {
    panel.querySelector('.export-transport').hidden = true;
    $('export-fallback').hidden = false;
    video.onclick = null;
  };
  video.ontimeupdate = () => {
    seek.value = video.currentTime;
    $('export-time').textContent = timecode(video.currentTime);
  };
  video.onplay = video.onpause = updatePlayButton;
  video.onclick = $('export-play').onclick = togglePlay;
  seek.oninput = () => { if (video.readyState) video.currentTime = Number(seek.value); };
  $('export-sound').onclick = () => {
    video.muted = !video.muted;
    const sound = $('export-sound');
    sound.classList.toggle('on', !video.muted);
    sound.title = video.muted ? 'Activer le son' : 'Couper le son';
    sound.setAttribute('aria-label', sound.title);
  };

  function openExport() {
    if (panel.open) return;
    stopTour();
    cancelWire();
    resumePlayback = movie && !movie.paused;
    movie?.pause();
    if (!video.hasAttribute('src')) video.src = videoSource();
    panel.showModal();
    panel.scrollTop = 0;
  }
  $('export-open').onclick = () => {
    if (location.hash !== '#export') window.history.pushState(null, '', '#export');
    openExport();
  };
  $('export-full').onclick = fullscreen;
  panel.addEventListener('close', () => {
    stopReplay();
    video.pause();
    if (resumePlayback) movie?.play().catch(() => {});
    if (location.hash === '#export') window.history.replaceState(null, '', location.pathname + location.search);
  });
  panel.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.target.matches('textarea,select,input')) return;
    if (event.key.toLowerCase() === 'r') replay();
    if (event.key.toLowerCase() === 'f') fullscreen();
  });
  window.addEventListener('hashchange', () => {
    if (location.hash === '#export') openExport();
    else if (panel.open) panel.close();
  });
  if (location.hash === '#export') openExport();
})();
