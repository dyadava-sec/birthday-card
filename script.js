(function () {
  var C = window.CONTENT || { images: {}, text: {} };
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Lock scrolling until the cover is clicked
  document.documentElement.classList.add('locked');

  // 1. Put the photos and words from content.js into the page
  document.querySelectorAll('[data-img]').forEach(function (img) {
    var src = C.images[img.getAttribute('data-img')];
    if (src) img.setAttribute('src', src);
  });
  document.querySelectorAll('[data-text]').forEach(function (el) {
    var txt = C.text[el.getAttribute('data-text')];
    if (txt !== undefined) el.innerHTML = txt;
  });

  // 2. Scale the whole design to fit narrow windows (keeps the exact layout)
  function fit() {
    var z = Math.min(1, window.innerWidth / 1915);
    document.documentElement.style.setProperty('--z', z.toFixed(4));
    // On phones, push sections apart so scrolling reveals them one by one
    var gap = window.innerWidth < 768 ? Math.round(window.innerHeight * 0.28 / z) : 0;
    document.documentElement.style.setProperty('--mgap', gap + 'px');
  }
  fit();
  window.addEventListener('resize', fit);

  // 3. Scroll reveal: sections and elements animate in as you scroll to them
  var targets = document.querySelectorAll('.reveal, #book, .fl-strip, #letters, #film, #stamp');
  if ('IntersectionObserver' in window && !reduceMotion) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('in');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.25 });
    targets.forEach(function (el) { io.observe(el); });
  } else {
    targets.forEach(function (el) { el.classList.add('in'); });
  }

  // 4. Cover: click it to open the card, then scroll into the story
  var cover = document.getElementById('cover');
  function openCover() {
    if (cover.classList.contains('opened')) return;
    cover.classList.add('opened');
    document.documentElement.classList.remove('locked');
    startHearts();
    setTimeout(function () {
      var book = document.getElementById('book');
      var top = book.getBoundingClientRect().top + window.pageYOffset;
      try {
        window.scrollTo({ top: top, behavior: reduceMotion ? 'auto' : 'smooth' });
      } catch (e) {
        window.scrollTo(0, top);
      }
      // Fallback for viewers that ignore scrollTo: nudge the document element too
      setTimeout(function () {
        if (Math.abs(window.pageYOffset - top) > 40) {
          document.documentElement.scrollTop = top;
          document.body.scrollTop = top;
        }
      }, 1400);
    }, reduceMotion ? 0 : 1100);
  }
  if (cover) {
    cover.addEventListener('click', openCover);
    cover.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openCover(); }
    });
  }

  // 5. Floating hearts
  var layer = document.querySelector('.hearts-layer');
  var symbols = ['♥', '♡', '❤'];
  function spawnHeart() {
    if (!layer) return;
    var h = document.createElement('span');
    h.className = 'heart-particle';
    h.textContent = symbols[Math.floor(Math.random() * symbols.length)];
    h.style.left = (Math.random() * 100) + 'vw';
    h.style.setProperty('--drift', ((Math.random() - 0.5) * 120) + 'px');
    h.style.setProperty('--spin', ((Math.random() - 0.5) * 90) + 'deg');
    var dur = 7 + Math.random() * 5;
    h.style.animationDuration = dur + 's';
    layer.appendChild(h);
    setTimeout(function () { h.remove(); }, dur * 1000);
  }
  // Hearts start only after the cover is opened
  var heartsStarted = false;
  function startHearts() {
    if (reduceMotion || heartsStarted) return;
    heartsStarted = true;
    setInterval(spawnHeart, 900);
  }

  // 6. Cassette: click to play the song, click again to pause
  // The cassette looks for this file next to the site files.
  // Put your song there with this exact name and it will play; if the
  // file is missing, clicking the cassette just does nothing.
  var MUSIC_URL = 'music.mp3';
  var cassette = document.getElementById('cassette');
  var music = document.getElementById('music');
  if (cassette && music) {
    if (MUSIC_URL) music.src = MUSIC_URL;
    cassette.addEventListener('click', function () {
      var on = !cassette.classList.contains('playing');
      try {
        if (on) {
          var p = music.play();
          if (p && p.catch) p.catch(function () {
            cassette.classList.remove('playing');
            cassette.setAttribute('aria-pressed', 'false');
          });
        } else {
          music.pause();
        }
      } catch (e) { /* playback blocked in this viewer */ }
      cassette.classList.toggle('playing', on);
      cassette.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (on) for (var i = 0; i < 6; i++) setTimeout(spawnHeart, i * 150);
    });
    music.addEventListener('ended', function () {
      cassette.classList.remove('playing');
      cassette.setAttribute('aria-pressed', 'false');
    });
  }

  // 7. Photo changer: choose your own photo for each frame. Saved in this browser.
  var PHOTOS = [
    { key: 'bookPhoto', label: 'Book page photo', src: 'photo-polaroid.jpg' },
    { key: 'fireplace', label: 'Letter photo (fireplace)', src: 'photo-fireplace.jpg' },
    { key: 'hug', label: 'Letter photo (hug)', src: 'photo-hug.jpg' },
    { key: 'film1', label: 'Film strip photo 1', src: 'film-1.jpg' },
    { key: 'film2', label: 'Film strip photo 2', src: 'film-2.jpg' },
    { key: 'film3', label: 'Film strip photo 3', src: 'film-3.jpg' },
    { key: 'film4', label: 'Film strip photo 4', src: 'film-4.jpg' },
    { key: 'film5', label: 'Film strip photo 5', src: 'film-5.jpg' },
    { key: 'elevator', label: 'Stamp card photo', src: 'photo-elevator.jpg' }
  ];
  var STORE_KEY = 'birthday-photos-v1';

  function imgFor(key) { return document.querySelector('[data-img="' + key + '"]'); }
  function savePhoto(key, url, done) { kv('set', 'photo:' + key, url, done || function () {}); }

  // Apply saved photos on load, and move any old localStorage photos
  // into IndexedDB (frees the small store so wordings save again)
  (function loadPhotos() {
    var legacy = {};
    try { legacy = JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) {}
    PHOTOS.forEach(function (p) {
      kv('get', 'photo:' + p.key, null, function (url) {
        if (!url && legacy[p.key]) {
          url = legacy[p.key];
          savePhoto(p.key, url);
        }
        if (url) { var el = imgFor(p.key); if (el) el.src = url; }
      });
    });
    try { localStorage.removeItem(STORE_KEY); } catch (e) {}
  })();

  // Read a picked file, shrink it to 1400px and return a JPEG data URL
  function shrinkPhoto(file, done) {
    var reader = new FileReader();
    reader.onload = function () {
      var im = new Image();
      im.onload = function () {
        var s = Math.min(1, 1400 / Math.max(im.width, im.height));
        var c = document.createElement('canvas');
        c.width = Math.round(im.width * s);
        c.height = Math.round(im.height * s);
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(im, 0, 0, c.width, c.height);
        done(c.toDataURL('image/jpeg', 0.88));
      };
      im.onerror = function () { done(null); };
      im.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  // Editable words: label shown in the editor + where the text lives on the page
  var TEXTS = [
    { key: 'age', label: 'Big number on the book page', rows: 1 },
    { key: 'bookGreeting', label: 'Book page message', rows: 3 },
    { key: 'favorite', label: 'Tag on the photo', rows: 1 },
    { key: 'loveYou', label: 'Under the book photo', rows: 1 },
    { key: 'letter1', label: 'First letter', rows: 4 },
    { key: 'letter2', label: 'Second letter', rows: 4 },
    { key: 'stampLetter', label: 'Stamp card letter', rows: 4 }
  ];
  var TEXT_KEY = 'birthday-texts-v1';
  var PASS = 'Vansh@9089';

  // Wordings live in IndexedDB too; a small in-memory copy keeps reads instant
  var textCache = {};
  function readTexts() { return textCache; }
  function writeTexts(obj) {
    textCache = obj;
    kv('set', 'texts', obj, function () {});
  }
  function textEl(key) { return document.querySelector('[data-text="' + key + '"]'); }

  // Apply saved words on load (merging any old localStorage words in)
  kv('get', 'texts', null, function (stored) {
    var legacy = {};
    try { legacy = JSON.parse(localStorage.getItem(TEXT_KEY)) || {}; } catch (e) {}
    textCache = stored || {};
    var moved = false;
    Object.keys(legacy).forEach(function (k) {
      if (textCache[k] == null) { textCache[k] = legacy[k]; moved = true; }
    });
    if (moved) kv('set', 'texts', textCache, function () {});
    try { localStorage.removeItem(TEXT_KEY); } catch (e) {}
    TEXTS.forEach(function (t) {
      if (textCache[t.key] != null) { var el = textEl(t.key); if (el) el.innerHTML = textCache[t.key]; }
    });
  });

  // All editor changes live in IndexedDB: it holds far more than localStorage,
  // so photos and wordings never stop saving.
  function kv(mode, key, val, done) {
    try {
      var open = indexedDB.open('birthday-db', 1);
      open.onupgradeneeded = function () { open.result.createObjectStore('kv'); };
      open.onerror = function () { done(null); };
      open.onsuccess = function () {
        var db = open.result;
        var tx = db.transaction('kv', mode === 'get' ? 'readonly' : 'readwrite');
        var st = tx.objectStore('kv');
        var rq = mode === 'get' ? st.get(key) : (mode === 'set' ? st.put(val, key) : st.delete(key));
        rq.onsuccess = function () { done(mode === 'get' ? rq.result : true); };
        rq.onerror = function () { done(null); };
      };
    } catch (e) { done(null); }
  }
  function musicDb(mode, blob, done) { kv(mode, 'music', blob, done); }

  // If the owner uploaded a song in this browser, play that one
  musicDb('get', null, function (blob) {
    var music = document.getElementById('music');
    if (blob && music) { try { music.src = URL.createObjectURL(blob); } catch (e) {} }
  });

  var modal = document.getElementById('peModal');
  var list = document.getElementById('peList');
  var openBtn = document.getElementById('photoEditBtn');
  if (modal && list && openBtn) {
    var fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/*';
    fileInput.hidden = true;
    document.body.appendChild(fileInput);
    var target = null, targetThumb = null;

    function buildList() {
      list.innerHTML = '';
      PHOTOS.forEach(function (p) {
        var row = document.createElement('div');
        row.className = 'pe-row';
        var thumb = document.createElement('img');
        thumb.className = 'pe-thumb';
        thumb.alt = '';
        var el = imgFor(p.key);
        thumb.src = el ? el.src : p.src;
        var label = document.createElement('span');
        label.className = 'pe-label';
        label.textContent = p.label;
        var pick = document.createElement('button');
        pick.type = 'button';
        pick.className = 'pe-pick';
        pick.textContent = 'Choose photo';
        pick.addEventListener('click', function () {
          target = p.key; targetThumb = thumb;
          fileInput.value = '';
          fileInput.click();
        });
        row.appendChild(thumb);
        row.appendChild(label);
        row.appendChild(pick);
        list.appendChild(row);
      });
    }

    var texts = document.getElementById('peTexts');
    function buildTexts() {
      texts.innerHTML = '';
      var cur = readTexts();
      TEXTS.forEach(function (t) {
        var row = document.createElement('div');
        row.className = 'pe-row pe-text-row';
        var label = document.createElement('label');
        label.textContent = t.label;
        var field = document.createElement(t.rows > 1 ? 'textarea' : 'input');
        if (t.rows > 1) field.rows = t.rows;
        var el = textEl(t.key);
        field.value = cur[t.key] != null ? cur[t.key] : (el ? el.innerHTML : '');
        field.addEventListener('input', function () {
          var el2 = textEl(t.key);
          if (el2) el2.innerHTML = field.value;
          var s = readTexts();
          s[t.key] = field.value;
          writeTexts(s);
        });
        row.appendChild(label);
        row.appendChild(field);
        texts.appendChild(row);
      });
    }

    var musicBox = document.getElementById('peMusic');
    var hasCustomMusic = false;
    musicDb('get', null, function (blob) { hasCustomMusic = !!blob; });

    function buildMusic() {
      musicBox.innerHTML = '';
      var row = document.createElement('div');
      row.className = 'pe-row';
      var thumb = document.createElement('span');
      thumb.className = 'pe-thumb';
      thumb.style.cssText = 'display:flex;align-items:center;justify-content:center;font-size:26px;background:#f3e8d6;';
      thumb.textContent = '♫';
      var label = document.createElement('span');
      label.className = 'pe-label';
      label.textContent = hasCustomMusic ? 'Your uploaded song' : 'Default song (music.mp3)';
      var pick = document.createElement('button');
      pick.type = 'button';
      pick.className = 'pe-pick';
      pick.textContent = 'Choose music';
      pick.addEventListener('click', function () { musicInput.value = ''; musicInput.click(); });
      row.appendChild(thumb); row.appendChild(label); row.appendChild(pick);
      musicBox.appendChild(row);
    }

    var musicInput = document.createElement('input');
    musicInput.type = 'file';
    musicInput.accept = 'audio/*';
    musicInput.hidden = true;
    document.body.appendChild(musicInput);
    musicInput.addEventListener('change', function () {
      var f = musicInput.files && musicInput.files[0];
      if (!f) return;
      musicDb('set', f, function (ok) {
        hasCustomMusic = !!ok;
        if (music) {
          try { music.src = URL.createObjectURL(f); } catch (e) {}
          music.pause();
          cassette && cassette.classList.remove('playing');
        }
        buildMusic();
      });
    });

    function openModal() { buildList(); buildTexts(); buildMusic(); modal.hidden = false; }
    function closeModal() { modal.hidden = true; }

    // Password gate: the editor opens only after the owner's password
    var pwModal = document.getElementById('pwModal');
    var pwForm = document.getElementById('pwForm');
    var pwInput = document.getElementById('pwInput');
    var pwErr = document.getElementById('pwErr');
    var unlocked = false;
    try { unlocked = sessionStorage.getItem('pe-unlocked') === '1'; } catch (e) {}

    openBtn.addEventListener('click', function () {
      if (unlocked) { openModal(); return; }
      pwErr.hidden = true; pwInput.value = '';
      pwModal.hidden = false;
      pwInput.focus();
    });
    pwForm.addEventListener('submit', function (e) {
      e.preventDefault();
      if (pwInput.value === PASS) {
        unlocked = true;
        try { sessionStorage.setItem('pe-unlocked', '1'); } catch (err) {}
        pwModal.hidden = true;
        openModal();
      } else {
        pwErr.hidden = false;
        pwInput.select();
      }
    });
    document.getElementById('pwClose').addEventListener('click', function () { pwModal.hidden = true; });
    pwModal.addEventListener('click', function (e) { if (e.target === pwModal) pwModal.hidden = true; });

    document.getElementById('peClose').addEventListener('click', closeModal);
    document.getElementById('peDone').addEventListener('click', closeModal);
    modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closeModal(); pwModal.hidden = true; }
    });

    fileInput.addEventListener('change', function () {
      var f = fileInput.files && fileInput.files[0];
      if (!f || !target) return;
      var key = target, thumb = targetThumb;
      shrinkPhoto(f, function (url) {
        if (!url) return;
        var el = imgFor(key);
        if (el) el.src = url;
        if (thumb) thumb.src = url;
        savePhoto(key, url);
      });
    });

    document.getElementById('peReset').addEventListener('click', function () {
      try { localStorage.removeItem(STORE_KEY); localStorage.removeItem(TEXT_KEY); } catch (e) { /* ignore */ }
      textCache = {};
      kv('del', 'texts', null, function () {});
      PHOTOS.forEach(function (p) { kv('del', 'photo:' + p.key, null, function () {}); });
      PHOTOS.forEach(function (p) { var el = imgFor(p.key); if (el) el.src = p.src; });
      TEXTS.forEach(function (t) {
        var el = textEl(t.key);
        if (el && window.CONTENT && window.CONTENT.text && window.CONTENT.text[t.key] != null) {
          el.innerHTML = window.CONTENT.text[t.key];
        }
      });
      musicDb('del', null, function () {
        hasCustomMusic = false;
        if (music) { music.pause(); music.src = MUSIC_URL; }
        if (cassette) cassette.classList.remove('playing');
        buildMusic();
      });
      buildList(); buildTexts();
    });
  }
})();
