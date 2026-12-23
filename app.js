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
  recent: { name: 'Recently played', icon: 'play', get: () => pick(saved.recent) },
};
const releases = Map.groupBy ? Map.groupBy(SONGS.mink, s => s.r) : SONGS.mink.reduce((m, s) => m.set(s.r, [...m.get(s.r) || [], s]), new Map());
const albums = [];
for (const [name, songs] of releases) if (name && songs.length > 3) {
  const id = `album${albums.push(`album${albums.length + 1}`)}`;
  lists[id] = { name, album: true, get: () => songs };
}
const library = ['mine', 'liked', 'mink', 'repeat', 'recent', ...albums];

// ---- Drawing
const art = l => l.icon ? `<span class="art">${icon(l.icon)}</span>` : `<img class="art" src="${l.face || l.get()[0].art}" alt="">`;
const about = l => `${l.album ? 'Album' : 'Playlist'} · ${l.get().length} ${l.get().length === 1 ? 'song' : 'songs'}`;
const heart = s => `<button class="like" data-like="${esc(s.key)}" aria-pressed="${saved.liked.includes(s.key)}" aria-label="Like ${esc(s.t)}">${icon('heart')}</button>`;

let shown = {};   // group name -> songs on screen, so a tap knows which list to queue
function row(s, i, group) {
  const inner = `<img src="${s.art}" alt="" loading="lazy"><span><b>${esc(s.t)}</b><small>${esc(s.a)}</small></span>`;
  if (s.yt) return `<div class="row" data-key="${s.yt}"><button class="pick" data-play="${group}:${i}">${inner}</button>${heart(s)}<small>${s.l}</small></div>`;
  const find = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${s.a} ${s.t}`)}`;
  return `<div class="row off"><a class="pick" href="${find}" target="_blank" rel="noopener">${inner}</a>${heart(s)}<small>Find</small></div>`;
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
      ${shelf('Recently played', songCards(recent.slice(0, 12), 'recent'))}
      ${shelf('On repeat', songCards(lists.repeat.get().slice(0, 12), 'repeat'))}
      ${shelf('Newest from fakemink', songCards(SONGS.mink.filter(s => s.yt).slice(0, 12), 'new'))}
      ${shelf('fakemink albums', listCards(albums))}`;
    deal(SONGS.mine, 6);
  },
  search() {
    $('view').innerHTML = `<h1>Search</h1><input id="find" type="search" placeholder="Songs, artists or albums" aria-label="Search" autocomplete="off"><div id="found"></div>`;
    const all = [...byKey.values()];
    const run = () => {
      const q = $('find').value.trim().toLowerCase();
      const hits = q && all.filter(s => `${s.t} ${s.a} ${s.r}`.toLowerCase().includes(q));
      $('found').innerHTML = !q ? shelf('Browse', listCards(library.filter(id => lists[id].get().length)))
        : hits.length ? rows(hits, 'found') : '<p class="quiet">No song matches that. Try fewer letters.</p>';
      mark();
    };
    $('find').oninput = run;
    run();
  },
  library() {
    $('view').innerHTML = `<h1>Your library</h1><div class="rows">${library.map(id => `<a class="row" href="#${id}" style="grid-template-columns:minmax(0,1fr)"><span class="pick">${art(lists[id]).replace('class="art"', 'class="art" style="width:46px;border-radius:7px"')}<span><b>${esc(lists[id].name)}</b><small>${about(lists[id])}</small></span></span></a>`).join('')}</div>
      <p class="quiet">Likes and history stay on this device. Songs play through YouTube: <a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener">YouTube terms</a>, <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">Google privacy policy</a>.</p>`;
  },
  list(id) {
    const l = lists[id], songs = l.get(), can = songs.filter(s => s.yt).length;
    if (!songs.length) {
      $('view').innerHTML = `<h1>${esc(l.name)}</h1><p class="quiet">${id === 'liked' ? 'Tap the heart on a song and it shows up here.' : 'Play a few songs and they show up here.'}</p><div class="actions"><a class="btn hot" href="#mine">Open My songs</a></div>`;
      return;
    }
    $('view').innerHTML = `<div><h1>${esc(l.name)}</h1><p class="quiet">${about(l)}${can < songs.length ? `, ${can} play here` : ''}</p></div>
      ${deckHtml()}
      <div class="actions"><button class="btn hot" data-all="${id}">${icon('play')}Play</button><button class="btn" data-mix="${id}">${icon('shuffle')}Shuffle</button></div>
      ${rows(songs, 'list', l.years)}`;
    deal(songs, 0);
  },
};
function open() {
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
    li.firstChild.style.transform = `perspective(1000px) translateX(${near * w * .42}px) translateZ(${50 - far * 75}px) rotateY(${near * -50}deg)`;
    li.style.zIndex = 100 - Math.round(far * 10);
  }
  document.documentElement.style.setProperty('--slide', `${-deck.scrollLeft * .5}px`);
  if (mid === front) return;
  front = mid;
  $('front').innerHTML = `<b>${esc(dealt[mid].t)}</b><br><small>${esc(dealt[mid].a)}</small>`;
}

// ---- Queue
let queue = [], pos = 0, yt, ready = false, wanted = false, misses = 0, nudge;
const current = () => queue[pos];
const mix = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function start(songs, first) {
  const can = songs.filter(s => s.yt);
  if (!can.length) return;
  queue = saved.shuffle ? [first, ...mix(can.filter(s => s !== first))] : can;
  pos = queue.indexOf(first);
  load();
}
function load(play = true) {
  const s = current();
  wanted = play;
  $('cover').src = s.art;
  $('title').textContent = s.t;
  $('artist').textContent = s.a;
  $('like').dataset.like = s.key;
  if (ready) play ? yt.loadVideoById(s.yt) : yt.cueVideoById(s.yt);
  if (play) {
    saved.recent = [s.key, ...saved.recent.filter(k => k !== s.key)].slice(0, 50);
    saved.plays[s.key] = (saved.plays[s.key] || 0) + 1;
    save();
    drawLists();
    // iPhones can refuse the very first start unless the video itself is tapped.
    clearTimeout(nudge);
    nudge = setTimeout(() => { if (wanted && ready && !moving && ![1, 3].includes(yt.getPlayerState())) toast('Tap the video once to start'); }, 2500);
  }
  if (deck?.isConnected && dealt.includes(s)) spin(dealt.indexOf(s));
  mark();
}
function skip(by, ended) {
  if (ended && saved.repeat === 'one') { yt.seekTo(0); yt.playVideo(); return; }
  if (by < 0 && ready && yt.getCurrentTime() > 4) { yt.seekTo(0); return; }
  if (pos + by >= queue.length && saved.repeat === 'off' && ended) return;
  pos = (pos + by + queue.length) % queue.length;
  load();
}
function toggle() {
  if (!ready) return;
  if (yt.getPlayerState() === 1 || moving) { wanted = false; yt.pauseVideo(); } else if (wanted) yt.playVideo(); else if (yt.getCurrentTime() > 0) { wanted = true; yt.playVideo(); } else load();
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
  document.querySelectorAll('[data-key]').forEach(r => r.classList.toggle('on', r.dataset.key === current()?.yt));
  document.querySelectorAll('[data-like]').forEach(b => b.setAttribute('aria-pressed', saved.liked.includes(b.dataset.like)));
  $('shuffle').setAttribute('aria-pressed', saved.shuffle);
  $('repeat').setAttribute('aria-pressed', saved.repeat !== 'off');
  $('repeat').lastChild.textContent = saved.repeat === 'one' ? '1' : '';
}

// ---- YouTube player
function onYouTubeIframeAPIReady() {
  yt = new YT.Player('yt', { width: '100%', height: '100%', videoId: current().yt, playerVars: { playsinline: 1, rel: 0 }, events: {
    onReady() { ready = true; yt.setVolume(saved.vol); if (wanted) yt.loadVideoById(current().yt); },
    onStateChange({ data }) {
      drawPlay(data === 1 || data === 3);
      if (data === 1) { misses = 0; wanted = true; $('toast').classList.remove('show'); }
      if (data === 0) skip(1, true);
    },
    onError() {
      toast(`YouTube won't play "${current().t}" here. Skipping it.`);
      if (++misses < 5) setTimeout(() => skip(1), 1500);
    },
  } });
}
function drawPlay(playing) {
  $('play').innerHTML = icon(playing ? 'pause' : 'play');
  $('play').setAttribute('aria-label', playing ? 'Pause' : 'Play');
}
// While an ad runs YouTube reports "not started", but the time still moves.
let dragging = false, moving = false, last = 0, ad = false;
setInterval(() => {
  if (!ready || dragging) return;
  const at = yt.getCurrentTime() || 0, end = yt.getDuration() || 0, was = ad;
  moving = at > last;
  last = at;
  ad = moving && yt.getPlayerState() === -1;
  $('seek').disabled = ad;
  if (ad !== was) drawPlay(ad || [1, 3].includes(yt.getPlayerState()));
  $('seek').max = end || 1;
  $('seek').value = at;
  $('at').textContent = ad ? 'Ad' : clock(at);
  $('end').textContent = clock(end);
}, 500);
$('seek').oninput = () => { dragging = true; $('at').textContent = clock($('seek').value); };
$('seek').onchange = () => { dragging = false; if (ready) yt.seekTo(+$('seek').value, true); };
$('vol').value = saved.vol;
$('vol').oninput = () => { saved.vol = +$('vol').value; save(); if (ready) yt.setVolume(saved.vol); };

// ---- Taps and keys
$('play').onclick = toggle;
$('next').onclick = () => skip(1);
$('prev').onclick = () => skip(-1);
$('repeat').onclick = () => { saved.repeat = { off: 'all', all: 'one', one: 'off' }[saved.repeat]; save(); mark(); toast({ off: 'Repeat off', all: 'Repeating the list', one: 'Repeating this song' }[saved.repeat]); };
$('shuffle').onclick = () => {
  saved.shuffle = !saved.shuffle;
  if (saved.shuffle) queue = [...queue.slice(0, pos + 1), ...mix(queue.slice(pos + 1))];
  save(); mark(); toast(saved.shuffle ? 'Shuffle on' : 'Shuffle off');
};
document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.like) like(d.like);
  else if (d.play) { const [g, i] = d.play.split(':'); start(shown[g], shown[g][i]); }
  else if (d.jump) { pos = +d.jump; load(); }
  else if (d.all) { const s = lists[d.all].get(); saved.shuffle = false; start(s, s.find(x => x.yt)); }
  else if (d.mix) { const s = lists[d.mix].get().filter(x => x.yt); saved.shuffle = true; start(s, s[Math.floor(Math.random() * s.length)]); }
  else if (d.card) { const s = dealt[d.card]; +d.card !== front ? spin(+d.card) : s.yt ? start(dealt, s) : toast('This one is not on YouTube here'); }
});
addEventListener('keydown', e => {
  if (e.target.matches('input, button, a')) return;
  if (e.key === ' ') { e.preventDefault(); toggle(); }
  if (e.key === 'ArrowRight') skip(1);
  if (e.key === 'ArrowLeft') skip(-1);
});
addEventListener('hashchange', open);
addEventListener('resize', () => { if (deck?.isConnected) { deck.scrollLeft = front * step(); pose(); } });

queue = SONGS.mine.filter(s => s.yt);
pos = Math.max(0, queue.findIndex(s => s.key === saved.recent[0]));
drawLists();
load(false);
open();
