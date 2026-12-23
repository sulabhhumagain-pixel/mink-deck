const $ = id => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const icon = n => `<svg><use href="#i-${n}"/></svg>`;
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ---- Saved on this device only
const saved = { liked: [], recent: [], plays: {}, shuffle: false, repeat: 'off', vol: 100 };
try { Object.assign(saved, JSON.parse(localStorage.mink || '{}')); } catch { }
const save = () => { try { localStorage.mink = JSON.stringify(saved); } catch { } };

// ---- Songs and lists
const byKey = new Map();
for (const tab of ['mine', 'mink']) SONGS[tab] = SONGS[tab].map(s => {
  s.key = s.yt || `${s.t}|${s.a}`;
  if (!byKey.has(s.key)) byKey.set(s.key, s);
  return s;
});
const pick = keys => keys.map(k => byKey.get(k)).filter(Boolean);
const lists = {
  mine: { name: 'My songs', get: () => SONGS.mine },
  liked: { name: 'Liked songs', icon: 'heart', get: () => pick(saved.liked) },
  mink: { name: 'All fakemink', years: true, face: SONGS.mink.find(s => s.t === 'Easter Pink').art, get: () => SONGS.mink },
  repeat: { name: 'On repeat', icon: 'repeat', get: () => pick(Object.keys(saved.plays).sort((a, b) => saved.plays[b] - saved.plays[a]).slice(0, 30)) },
  files: { name: 'My files', icon: 'library', get: () => pick([...files.keys()]) },
  recent: { name: 'Recently played', icon: 'play', get: () => pick(saved.recent) },
};
const releases = Map.groupBy ? Map.groupBy(SONGS.mink, s => s.r) : SONGS.mink.reduce((m, s) => m.set(s.r, [...m.get(s.r) || [], s]), new Map());
const albums = [];
for (const [name, songs] of releases) if (name && songs.length > 3) {
  const id = `album${albums.push(`album${albums.length + 1}`)}`;
  lists[id] = { name, album: true, get: () => songs };
}
const library = ['mine', 'liked', 'mink', 'files', 'repeat', 'recent', ...albums];

// ---- Your own files: kept in this browser's storage, always played instead of SoundCloud
const files = new Map();
const canPlay = s => files.has(s.key) || s.sc;
const db = new Promise((ok, no) => {
  const r = indexedDB.open('mink', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('files', { keyPath: 'key' });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
async function store(mode, run) {
  const t = (await db).transaction('files', mode), r = run(t.objectStore('files'));
  await new Promise((ok, no) => { t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error); });
  return r.result;
}
const plain = s => s.toLowerCase().replace(/’/g, "'").replace(/\s*[([](feat|ft|with|prod|official|audio|explicit|lyrics?)\b.*$/, '').replace(/[^\p{L}\p{N}#$&]/gu, '');
// "01 - Artist - Title.mp3" -> the matching song, or a new one if it isn't in the lists
function matchFile(name) {
  const parts = name.replace(/\.\w+$/, '').replace(/^\d+\s*[-.]\s*/, '').split(/\s+[-–]\s+/);
  const t = parts.pop().trim(), a = parts.join(' - ').trim(), words = a.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2);
  return [...byKey.values()].find(s => plain(s.t) === plain(t) && (!words.length || words.some(w => s.a.toLowerCase().includes(w))))
    || { t, a: a || 'My file', r: '', y: '', l: '', art: 'icon.png', key: `file|${name}` };
}
function keep({ key, blob, song }) {
  if (song && !byKey.has(key)) byKey.set(key, song);
  files.set(key, blob);
}
let addTo = '';
$('add').onchange = async () => {
  let n = 0;
  try {
    for (const f of $('add').files) {
      const s = byKey.get(addTo) || matchFile(f.name);
      const rec = { key: s.key, blob: f, song: s.art === 'icon.png' ? s : undefined };
      await store('readwrite', o => o.put(rec));
      keep(rec); n++;
    }
    navigator.storage?.persist?.();
    toast(n === 1 ? 'Song added to this device' : `${n} songs added to this device`);
  } catch { toast(n ? `Added ${n}, then ran out of space` : 'Could not save that file on this device'); }
  $('add').value = '';
  drawLists(); redraw();
};
const askFile = key => { addTo = key; $('add').multiple = !key; $('add').click(); };

// ---- Drawing
const art = l => l.icon ? `<span class="art">${icon(l.icon)}</span>` : `<img class="art" src="${l.face || l.get()[0].art}" alt="">`;
const about = l => `${l.album ? 'Album' : 'Playlist'} · ${l.get().length} ${l.get().length === 1 ? 'song' : 'songs'}`;
const heart = s => `<button class="like" data-like="${esc(s.key)}" aria-pressed="${saved.liked.includes(s.key)}" aria-label="Like ${esc(s.t)}">${icon('heart')}</button>`;

const loose = s => s.normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '');   // "SHOTTAS" finds "Shotta's."
let typed = '';
let shown = {};   // group name -> songs on screen, so a tap knows which list to queue
function row(s, i, group) {
  const inner = `<img src="${s.art}" alt="" loading="lazy"><span><b>${esc(s.t)}</b><small>${esc(s.a)}</small></span>`;
  if (!canPlay(s)) return `<div class="row off"><button class="pick" data-add="${esc(s.key)}">${inner}</button>${heart(s)}<small>Add</small></div>`;
  const end = location.hash === '#files' ? `<button class="drop" data-drop="${esc(s.key)}" aria-label="Remove ${esc(s.t)} from this device">&times;</button>` : `<small>${s.l}</small>`;
  return `<div class="row" data-key="${esc(s.key)}" data-id="${s.s || ''}"><button class="pick" data-play="${group}:${i}">${inner}</button>${heart(s)}${end}</div>`;
}
function rows(songs, group, years) {
  shown[group] = songs;
  let y;
  return `<div class="rows">${songs.map((s, i) => (years && s.y !== y ? `<h3>${(y = s.y) || 'No date'}</h3>` : '') + row(s, i, group)).join('')}</div>`;
}
const listCards = ids => ids.map(id => `<a class="card" href="#${id}">${art(lists[id])}<b>${esc(lists[id].name)}</b><small>${about(lists[id])}</small></a>`).join('');
function songCards(songs, group) {
  shown[group] = songs;
  return songs.map((s, i) => `<button class="card" data-play="${group}:${i}"><img class="art" src="${s.art}" alt="" loading="lazy"><b>${esc(s.t)}</b><small>${esc(s.a)}</small></button>`).join('');
}
const shelf = (name, cards) => cards && `<section class="shelf"><h2>${name}</h2><div class="scroll">${cards}</div></section>`;
const deckHtml = () => '<div><div class="hover"><ul class="deck" id="deck"></ul></div><div class="front" id="front"></div></div>';

const pages = {
  home() {
    const h = new Date().getHours(), recent = lists.recent.get();
    $('view').innerHTML = `<h1>Good ${h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'}</h1>
      <div class="tiles">${['mine', 'liked', 'mink', ...albums.slice(0, 3)].map(id => `<a class="tile" href="#${id}">${art(lists[id])}${esc(lists[id].name)}</a>`).join('')}</div>
      ${deckHtml()}
      <div class="actions" id="tilt"${askTilt ? '' : ' hidden'}><button class="btn" data-tilt>Turn on tilt</button></div>
      ${shelf('Recently played', songCards(recent.slice(0, 12), 'recent'))}
      ${shelf('On repeat', songCards(lists.repeat.get().slice(0, 12), 'repeat'))}
      ${shelf('Newest from fakemink', songCards(SONGS.mink.filter(canPlay).slice(0, 12), 'new'))}
      ${shelf('fakemink albums', listCards(albums))}`;
    deal(SONGS.mine, 6);
  },
  search() {
    $('view').innerHTML = `<h1>Search</h1><input id="find" type="search" placeholder="Songs, artists or albums" aria-label="Search" autocomplete="off"><div id="found"></div>`;
    const all = [...byKey.values()].map(s => [loose(`${s.t} ${s.a} ${s.r}`), s]);
    $('find').value = typed;
    const run = () => {
      typed = $('find').value;
      const q = typed.trim(), words = loose(q).split(/\s+/).filter(Boolean);
      const hits = words.length ? all.filter(([text]) => words.every(w => text.includes(w))).map(([, s]) => s) : [];
      $('found').innerHTML = !q ? shelf('Browse', listCards(library.filter(id => lists[id].get().length)))
        : hits.length ? rows(hits, 'found') : '<p class="quiet">No song matches that. Try fewer letters.</p>';
      mark();
    };
    $('find').oninput = run;
    run();
  },
  library() {
    $('view').innerHTML = `<h1>Your library</h1><div class="rows">${library.map(id => `<a class="row" href="#${id}" style="grid-template-columns:minmax(0,1fr)"><span class="pick">${art(lists[id]).replace('class="art"', 'class="art" style="width:46px;border-radius:7px"')}<span><b>${esc(lists[id].name)}</b><small>${about(lists[id])}</small></span></span></a>`).join('')}</div>
      <p class="quiet">Likes and history stay on this device. Songs stream from <a href="https://soundcloud.com" target="_blank" rel="noopener">SoundCloud</a> unless you add your own file.</p><div class="actions"><button class="btn hot" data-add="">Add my files</button></div>`;
  },
  list(id) {
    const l = lists[id], songs = l.get(), can = songs.filter(canPlay).length;
    if (!songs.length) {
      $('view').innerHTML = `<h1>${esc(l.name)}</h1><p class="quiet">${id === 'liked' ? 'Tap the heart on a song and it shows up here.' : id === 'files' ? 'Add MP3 or M4A files you own. They play with no ads. Name them "Artist - Title" and they replace the matching song.' : 'Play a few songs and they show up here.'}</p><div class="actions">${id === 'files' ? '<button class="btn hot" data-add="">Add my files</button>' : '<a class="btn hot" href="#mine">Open My songs</a>'}</div>`;
      return;
    }
    $('view').innerHTML = `<div><h1>${esc(l.name)}</h1><p class="quiet">${about(l)}${can < songs.length ? `, ${can} ready to play. Tap a grey one to add your own file.` : ''}</p></div>
      ${deckHtml()}
      <div class="actions"><button class="btn hot" data-all="${id}">${icon('play')}Play</button><button class="btn" data-mix="${id}">${icon('shuffle')}Shuffle</button>${id === 'files' ? '<button class="btn" data-add="">Add my files</button>' : ''}</div>
      ${rows(songs, 'list', l.years)}`;
    deal(songs, 0);
  },
};
const redraw = () => { const top = [$('view').scrollTop, scrollY]; open(); $('view').scrollTop = top[0]; scrollTo(0, top[1]); };
function open() {
  const asked = location.hash.startsWith('#song-') && byKey.get(decodeURIComponent(location.hash.slice(6)));   // a link from the Home Screen widget
  if (asked) {
    const id = SONGS.mine.includes(asked) ? 'mine' : 'mink';
    history.replaceState(null, '', `#${id}`);
    open();
    return start(lists[id].get(), asked);
  }
  const id = location.hash.slice(1) || 'home';
  shown = {}; deck = null;
  lists[id] ? pages.list(id) : (Object.hasOwn(pages, id) && id !== 'list' ? pages[id] : pages.home)();
  document.querySelectorAll('.tabs a, .lib > a').forEach(a => a.classList.toggle('here', a.hash.slice(1) === (lists[id] && a.closest('.tabs') ? 'library' : id)));
  $('view').scrollTop = 0;
  scrollTo(0, 0);
  mark();
}
const drawLists = () => { $('lists').innerHTML = library.map(id => `<a href="#${id}">${art(lists[id])}<span><b>${esc(lists[id].name)}</b><small>${about(lists[id])}</small></span></a>`).join(''); };

// ---- 3D deck: covers turn by their distance from the middle
let deck, dealt = [], front = -1, frame;
function deal(songs, start) {
  deck = $('deck'); dealt = songs; front = -1;
  deck.innerHTML = songs.map((s, i) => `<li><button data-card="${i}" tabindex="-1" aria-label="${esc(s.t)}"><img src="${s.art}" alt="" loading="lazy"></button></li>`).join('');
  deck.onscroll = () => { frame ??= requestAnimationFrame(() => { frame = null; pose(); }); };
  const at = wanted ? songs.indexOf(current()) : -1;
  deck.scrollLeft = (at < 0 ? start : at) * step();
  pose();
}
const step = () => deck.firstChild.offsetWidth;
const spin = i => deck.scrollTo({ left: i * step(), behavior: calm ? 'auto' : 'smooth' });
function pose() {
  if (!deck?.isConnected) return;
  const w = step(), at = deck.scrollLeft / w, mid = Math.max(0, Math.min(dealt.length - 1, Math.round(at)));
  for (let i = Math.max(0, mid - 7); i <= Math.min(dealt.length - 1, mid + 7); i++) {
    const d = i - at, near = Math.max(-1, Math.min(1, d)), far = Math.min(5, Math.abs(d)), li = deck.children[i];
    li.firstChild.style.transform = `perspective(900px) translateX(${near * w * .42}px) translateZ(${70 - far * 95}px) rotateY(calc(${near * -52}deg + var(--x, 0) * 16deg)) rotateX(calc(var(--y, 0) * -12deg))`;
    li.style.setProperty('--turn', d);
    li.style.zIndex = 100 - Math.round(far * 10);
  }
  document.documentElement.style.setProperty('--slide', `${-deck.scrollLeft * .5}px`);
  if (mid === front) return;
  front = mid;
  $('front').innerHTML = `<b>${esc(dealt[mid].t)}</b><br><small>${esc(dealt[mid].a)}</small>`;
}

// ---- Light: --x and --y run from -1 to 1 and move the foil, the panels and the covers.
// They follow the mouse, the phone's tilt, or the scrolling when neither is there
const lit = { x: 0, y: 0, toX: 0, toY: 0 };
const unit = v => Math.max(-1, Math.min(1, v));
function shine(x, y) {
  if (calm || Math.abs(x - lit.toX) + Math.abs(y - lit.toY) < .02) return;   // a hand is never quite still
  lit.toX = unit(x); lit.toY = unit(y);
  lit.frame ??= requestAnimationFrame(glide);
}
function glide() {
  lit.x += (lit.toX - lit.x) * .14; lit.y += (lit.toY - lit.y) * .14;
  document.querySelectorAll('.floor, .slab, .hover, h1').forEach(e => { e.style.setProperty('--x', lit.x.toFixed(3)); e.style.setProperty('--y', lit.y.toFixed(3)); });
  lit.frame = Math.abs(lit.toX - lit.x) + Math.abs(lit.toY - lit.y) > .004 ? requestAnimationFrame(glide) : null;
}
let level, askTilt = !calm && matchMedia('(pointer: coarse)').matches && !!window.DeviceOrientationEvent?.requestPermission;   // only an iPhone asks first
function onTilt(e) {
  if (e.gamma == null) return;
  level ??= { x: e.gamma, y: e.beta };
  level.x += (e.gamma - level.x) * .01; level.y += (e.beta - level.y) * .01;   // however it is held slowly becomes the middle
  shine((e.gamma - level.x) / 22, (e.beta - level.y) / 22);
}
async function tilt() {
  try {
    if (askTilt && await DeviceOrientationEvent.requestPermission() !== 'granted') return toast('Tilt is off. Close and reopen Safari to be asked again');
  } catch { return; }   // needs a tap first: the button stays
  askTilt = false; saved.tilt = true; save();
  addEventListener('deviceorientation', onTilt);
  $('tilt')?.setAttribute('hidden', '');
}
if (!askTilt || saved.tilt) tilt();
addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse') return;
  shine(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1);
  const card = e.target.closest?.('.card, .tile');
  if (!card || calm) return;
  const r = card.getBoundingClientRect();
  card.style.setProperty('--x', unit((e.clientX - r.left) / r.width * 2 - 1).toFixed(2));
  card.style.setProperty('--y', unit((e.clientY - r.top) / r.height * 2 - 1).toFixed(2));
});
addEventListener('scroll', () => { if (!level) shine(Math.sin(scrollY / 260), Math.cos(scrollY / 340) - 1); }, { passive: true });

// ---- Queue
let queue = [], order = [], pos = 0,   // order: the list before shuffling
   wanted = false, misses = 0, nudge;
const current = () => queue[pos];
const mix = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function line(songs, first) {
  order = songs;
  queue = saved.shuffle ? [first, ...mix(songs.filter(s => s !== first))] : songs;
  pos = queue.indexOf(first);
}
function start(songs, first) {
  if (!first) return;
  if (!canPlay(first)) return askFile(first.key);
  line(songs.filter(canPlay), first);
  load();
}
function load(play = true) {
  const s = current();
  if (!canPlay(s)) return toast('That file was removed from this device');
  wanted = play;
  $('cover').src = $('big').src = s.art;
  $('title').textContent = $('name').textContent = s.t;
  $('artist').textContent = $('by').textContent = s.a;
  $('like').dataset.like = s.key;
  cue(s, play);
  counted = false;
  if (play) count();
  if (play && !calm) $('face').animate([{ clipPath: 'inset(100% -60px -60px)', filter: 'brightness(4)' }, { clipPath: 'inset(-60px)', filter: 'none' }], { duration: 600, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  if (play && deck?.isConnected && dealt.includes(s)) spin(dealt.indexOf(s));
  mark();
}
// Remember a song once per play, and help if the browser blocks the start
let counted = false;
function count() {
  const { key } = current();
  counted = true;
  saved.recent = [key, ...saved.recent.filter(k => k !== key)].slice(0, 50);
  saved.plays[key] = (saved.plays[key] || 0) + 1;
  save();
  drawLists();
}
// No sound after 6 s: try once more, then show SoundCloud's own play button (a phone may insist on a tap there)
function help(again) {
  clearTimeout(nudge);
  nudge = setTimeout(() => {
    if (!wanted || at > 0) return;
    if (source === 'file' || !active.open) return;   // the iPhone is still waiting for a tap: our own play button does it
    if (again) return ask(true);
    active.w.play();
    help(true);
  }, 6000 / (again ? 2 : 1));
}
const ask = on => { players.forEach(p => p.frame.classList.toggle('front', p === active)); $('engine').classList.toggle('ask', on); $('engine').inert = !on; };
function skip(by, ended) {
  if (ended && saved.repeat === 'one') return load();
  if (by < 0 && at > 4) { seek(0); return; }
  if (pos + by >= queue.length && saved.repeat === 'off' && ended) { wanted = false; return; }
  pos = (pos + by + queue.length) % queue.length;
  load();
}
function toggle() {
  wanted = !playing;
  if (playing) return pause();
  if (!counted) count();
  resume();
}
function like(key) {
  saved.liked = saved.liked.includes(key) ? saved.liked.filter(k => k !== key) : [key, ...saved.liked];
  save(); drawLists(); mark();
}
function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => $('toast').classList.remove('show'), 3500);
}
// Refresh everything that depends on the current song, likes or modes
function mark() {
  shown.queue = queue.slice(pos + 1, pos + 31);
  $('queue').innerHTML = shown.queue.map((s, i) => `<div class="row"><button class="pick" data-jump="${pos + 1 + i}"><img src="${s.art}" alt="" loading="lazy"><span><b>${esc(s.t)}</b><small>${esc(s.a)}</small></span></button></div>`).join('') || '<p class="quiet" style="padding:0 8px">Nothing queued. Play a list to fill this.</p>';
  const same = [...document.querySelectorAll('#view [data-key]')].filter(r => r.dataset.key === current()?.key), exact = same.find(r => r.dataset.id === current().s);
  document.querySelectorAll('.row.on').forEach(r => r.classList.remove('on'));
  (exact || same[0])?.classList.add('on');
  document.querySelectorAll('[data-like]').forEach(b => b.setAttribute('aria-pressed', saved.liked.includes(b.dataset.like)));
  $('shuffle').setAttribute('aria-pressed', saved.shuffle);
  $('repeat').setAttribute('aria-pressed', saved.repeat !== 'off');
  $('repeat').lastChild.textContent = saved.repeat === 'one' ? '1' : '';
}

// ---- Two players behind one set of controls: SoundCloud's own player, and a plain one for your files
const audio = new Audio();
let source = 'sc', playing = false, at = 0, len = 0, fileUrl;
const scUrl = path => `https://soundcloud.com/${path}`;
const seconds = l => l ? l.split(':').reduce((m, s) => m * 60 + +s, 0) : 0;
function cue(s, play) {
  const file = files.get(s.key);
  at = 0; len = seconds(s.l);
  drawPlay(false);
  ask(false);
  $('wave').hidden = true;
  $('credit').textContent = file ? 'Playing your own file' : 'Song from SoundCloud';
  file ? $('credit').removeAttribute('href') : $('credit').href = scUrl(s.sc);
  const next = file ? null : page(pageOf(s));
  if (active && active !== next) active.w.pause();
  source = file ? 'file' : 'sc';
  active = next; soundId = null; fresh = true; from = 0; held = false;
  if (file) {
    document.body.classList.remove('waiting');
    URL.revokeObjectURL(fileUrl);
    audio.src = fileUrl = URL.createObjectURL(file);
    if (navigator.mediaSession) navigator.mediaSession.metadata = new MediaMetadata({ title: s.t, artist: s.a, artwork: [{ src: new URL(s.art, location).href }] });
    if (play) resume();
  } else {
    audio.pause();
    go();
  }
}
// The song's real loudness, cut out of a bar that fills up as it plays
async function drawWave(url) {
  const s = current(), n = 60;
  try {
    const { samples } = await (await fetch(url)).json();
    if (s !== current() || source !== 'sc') return;
    const size = samples.length / n, loud = Array.from({ length: n }, (_, i) => samples.slice(i * size, (i + 1) * size).reduce((m, v) => m + v, 0) / size);
    const low = Math.min(...loud), range = Math.max(...loud) - low || 1;   // loud songs are nearly flat, so stretch the difference
    const bars = loud.map((v, i) => {
      const h = 14 + (v - low) / range * 86;
      return `<rect x='${i * 5}' y='${(100 - h) / 2}' width='3' height='${h}' rx='1.5'/>`;
    }).join('');
    const w = $('wave');
    w.style.mask = w.style.webkitMask = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 298 100' preserveAspectRatio='none'>${bars}</svg>`)}") 0 0 / 100% 100%`;
    w.hidden = false;
  } catch { }
}
const resume = () => source === 'file' ? audio.play().catch(() => { }) : go();
const pause = () => { held = true; source === 'file' ? audio.pause() : active.w.pause(); };
const seek = s => { at = s; if (source === 'file') audio.currentTime = s; else if (fresh) from = s; else active?.w.seekTo(s * 1000); };
function drawPlay(on) {
  playing = on;
  document.body.classList.toggle('playing', on);
  $('play').innerHTML = icon(on ? 'pause' : 'play');
  $('play').setAttribute('aria-label', on ? 'Pause' : 'Play');
}
function began() { drawPlay(true); misses = 0; $('toast').classList.remove('show'); ask(false); }
function failed() {
  const s = current(), stop = ++misses >= 5 || queue.length < 2;
  toast(`"${s.t}" won't play right now.${stop ? '' : ' Skipping it.'}`);
  if (stop) { wanted = false; misses = 0; document.body.classList.remove('waiting'); return; }
  setTimeout(() => { if (current() === s && wanted) skip(1); }, 1500);   // unless another song was picked meanwhile
}
audio.onplay = began;
audio.onpause = () => { if (source === 'file') drawPlay(false); };
audio.onended = () => skip(1, true);
audio.onerror = () => { if (source === 'file') failed(); };
audio.ontimeupdate = () => { if (source === 'file') { at = audio.currentTime; len = audio.duration || len; } };
navigator.mediaSession?.setActionHandler('nexttrack', () => skip(1));
navigator.mediaSession?.setActionHandler('previoustrack', () => skip(-1));

// ---- SoundCloud players. They stay open and are never reloaded: an iPhone only allows sound in a page that got a tap,
// and a reload loses that. One page holds all of fakemink's own songs; every other song has a page of its own.
const iphone = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const players = new Map();
let from = 0, held = false;   // where to start the next song, and whether the app paused this one
let active, soundId, fresh;   // page in use, the song expected from it, and whether that song starts from 0:00
const idle = p => p !== active || !wanted;
const pageOf = s => s.sc.startsWith('fakemink/') ? 'fakemink' : s.sc;
function page(name) {
  if (players.has(name)) return players.get(name);
  if (!window.SC) { toast('SoundCloud can\'t be reached. Check your internet or ad blocker'); return null; }
  const p = { songs: new Map(), used: new Set(), on: 0, ready: false, primed: !iphone, open: !iphone, frame: document.createElement('iframe') };
  players.set(name, p);
  p.frame.title = 'SoundCloud player';
  p.frame.allow = 'autoplay; encrypted-media';
  p.frame.src = `https://w.soundcloud.com/player/?${new URLSearchParams({ url: scUrl(name), single_active: false, show_artwork: false, hide_related: true, show_comments: false, show_teaser: false, show_reposts: false })}`;
  $('frames').append(p.frame);
  p.w = SC.Widget(p.frame);
  const E = SC.Widget.Events, mine = d => p === active && d.soundId === soundId;
  p.usable = new Promise(done => { p.done = done; });
  p.w.bind(E.READY, () => {
    if (p.ready) return;
    p.ready = true;
    p.w.setVolume(saved.vol);
    if (iphone) { p.w.play(); setTimeout(primed, 6000, p); } else primed(p);   // blocked without a tap, but it fetches the song so the tap works at once
    if (name !== 'fakemink') list(p);
  });
  p.w.bind(E.PLAY, d => { if (held && mine(d)) { held = false; wanted = true; }   // play pressed on the lock screen
    if (idle(p)) { if (p.primed) p.w.pause(); } else if (mine(d)) began(); });
  p.w.bind(E.PAUSE, d => { primed(p); if (mine(d)) { drawPlay(false); if (iphone && wanted && !at) p.open = false; } });   // refused: unlock again on the next tap
  p.w.bind(E.PLAY_PROGRESS, d => {
    if (mine(d) && !fresh && from) { p.w.seekTo(from * 1000); from = 0; }
    else if (mine(d) && !fresh) at = d.currentPosition / 1000;
    if (idle(p)) p.w.pause(); });
  p.w.bind(E.FINISH, d => { p.on = -1; if (mine(d)) { drawPlay(false); p.w.pause(); skip(1, true); } });
  p.w.bind(E.ERROR, () => { if (p === active && wanted) failed(); });
  return p;
}
function primed(p) {
  if (p.usable === true) return;
  p.usable = p.primed = true;
  p.done();
  if (p === players.get('fakemink')) { p.frame.classList.add('long'); list(p); }   // the list only loads as far as it can be seen, so make it tall
  if (p === active) { go(); if (iphone && wanted) toast('Ready. Tap play'); }
}
// Read which songs a page holds. The long list grows for a while but can stop once a song plays. Choosing its last song
// (and stopping it at once, so nothing is heard) makes it load the next part
const own = [...byKey.values()].filter(s => s.sc && pageOf(s) === 'fakemink');
function list(p, tries = 0) {
  p.busy = true;
  p.w.getSounds(all => {
    all.forEach((x, i) => x.permalink_url && p.songs.set(x.permalink_url.replace('https://soundcloud.com/', ''), { i, id: x.id, wave: x.waveform_url, len: x.duration / 1000 }));
    const waiting = p === active && !soundId;
    if (waiting) go();
    if (p.frame.classList.contains('long') && tries < 60 && !own.every(s => p.songs.has(s.sc))) {
      if (p.open && p.size === all.length && (idle(p) || !soundId)) { p.w.skip(all.length - 1); p.w.pause(); p.on = all.length - 1; }
      p.size = all.length;
      setTimeout(list, 600, p, tries + 1);
      return;
    }
    p.busy = false;
    if (waiting && !soundId && wanted) failed();
  });
}
// Play the current song on its page, if the page has it yet
function go() {
  const p = active;
  if (!p) return;
  const x = p.songs.get(current().sc);
  document.body.classList.toggle('waiting', !p.primed || (!x && wanted));
  if (!x) { if (p.usable === true && !p.busy) list(p); return; }
  if (soundId !== x.id) { soundId = x.id; len = x.len; drawWave(x.wave); }
  if (!wanted || !p.primed) return;
  p.on === x.i ? p.w.play() : p.w.skip(x.i);
  if (fresh && p.used.has(x.i)) p.w.seekTo(0);
  p.on = x.i; p.used.add(x.i); fresh = false;
  help();
}
// Any tap unlocks every page that is ready, so later songs can start by themselves
document.addEventListener('click', () => {
  if (iphone && !audio.src) audio.load();
  const locked = [...players.values()].filter(p => p.primed && !p.open);
  locked.forEach(p => { p.open = true; p.w.play(); });
  setTimeout(() => locked.forEach(p => { if (idle(p)) p.w.pause(); }));   // all but the one this tap started
}, true);
async function connect() {
  if (!window.SC) return;
  if (active) await active.usable;   // the current song goes first, so the first tap works as early as possible
  await page('fakemink').usable;
  if (iphone) for (const s of SONGS.mine) if (s.sc) page(pageOf(s));
}
let dragging = false;
setInterval(() => {
  if (dragging) return;
  $('seek').max = len || 1;
  $('seek').value = at;
  $('at').textContent = clock(at);
  $('end').textContent = clock(len);
  $('wave').style.setProperty('--done', `${len ? at / len * 100 : 0}%`);
}, 400);
$('seek').oninput = () => { dragging = true; $('at').textContent = clock($('seek').value); };
$('seek').onchange = () => { dragging = false; seek(+$('seek').value); };
$('wave').onclick = e => seek(e.offsetX / $('wave').offsetWidth * len);
$('vol').value = saved.vol;
audio.volume = saved.vol / 100;
$('vol').oninput = () => { saved.vol = +$('vol').value; save(); audio.volume = saved.vol / 100; players.forEach(p => p.w.setVolume(saved.vol)); };

// ---- Taps and keys
$('play').onclick = toggle;
$('next').onclick = () => skip(1);
$('prev').onclick = () => skip(-1);
$('repeat').onclick = () => { saved.repeat = { off: 'all', all: 'one', one: 'off' }[saved.repeat]; save(); mark(); toast({ off: 'Repeat off', all: 'Repeating the list', one: 'Repeating this song' }[saved.repeat]); };
$('shuffle').onclick = () => {
  saved.shuffle = !saved.shuffle;
  line(order, current());
  save(); mark(); toast(saved.shuffle ? 'Shuffle on' : 'Shuffle off');
};
document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (e.detail) e.target.closest('button, a')?.blur();   // after a click, space means pause again, not "press that button again"
  if (!b) return;
  const d = b.dataset;
  if (d.like) like(d.like);
  else if (d.play) { const [g, i] = d.play.split(':'); start(shown[g], shown[g][i]); }
  else if (d.jump) { pos = +d.jump; load(); }
  else if (d.all) { const s = lists[d.all].get(); saved.shuffle = false; start(s, s.find(canPlay)); }
  else if (d.mix) { const s = lists[d.mix].get().filter(canPlay); saved.shuffle = true; start(s, s[Math.floor(Math.random() * s.length)]); }
  else if (d.card) { const s = dealt[d.card]; +d.card !== front ? spin(+d.card) : canPlay(s) ? start(dealt, s) : askFile(s.key); }
  else if ('add' in d) askFile(d.add);
  else if ('tilt' in d) tilt();
  else if (d.drop) {
    files.delete(d.drop); store('readwrite', o => o.delete(d.drop));
    const now = current(), kept = s => s === now || canPlay(s);
    queue = queue.filter(kept); order = order.filter(kept); pos = queue.indexOf(now);
    drawLists(); redraw();
  }
});
addEventListener('keydown', e => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.target.matches('input, button, a')) return;
  if (e.key === ' ') { e.preventDefault(); toggle(); }
  if (e.key === 'ArrowRight') skip(1);
  if (e.key === 'ArrowLeft') skip(-1);
});
addEventListener('hashchange', open);
addEventListener('resize', () => { if (deck?.isConnected) { deck.scrollLeft = front * step(); pose(); } });

(async () => {
  try { (await store('readonly', o => o.getAll())).forEach(keep); } catch { }
  const songs = SONGS.mine.filter(canPlay);
  line(songs, songs.find(s => s.key === saved.recent[0]) || songs[0]);
  drawLists();
  open();
  if (!wanted) load(false);
  connect();
})();
