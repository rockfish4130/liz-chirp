import {
  REGIONS,
  deckDefaults,
  deckRegions,
  SEASONS,
  normaliseSettings,
  speciesGroups,
  nextQuestion,
  eligibleRecordings,
  photoFor,
  summary,
} from './quiz-core.js?v=dev';

const $ = (id) => document.getElementById(id);
const store = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v ? JSON.parse(v) : fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {}
  },
};

const DIFFICULTY_HELP = {
  easy: 'Wrong answers are random birds from your list.',
  medium: 'Wrong answers come from the same family or group.',
  hard: 'Wrong answers are sound-alikes, then same genus and family.',
};

let config = null;
let recordings = [];
let photos = null;
let decks = { default: 'central-texas', decks: [{ id: 'central-texas', name: 'Central Texas' }] };
let deckId = null;
let settings = null;
let stats = store.get('lc.stats', {});
const session = { answered: 0, correct: 0 };
const history = { recentSpecies: [], recentRecordings: [] };
let current = null;
let answered = false;

const audio = $('audio');

const settingsKey = () => `lc.settings.${deckId}`;

/** Deck comes from ?deck=, then the last deck used, then the default. */
function chooseDeck() {
  const ids = decks.decks.map((d) => d.id);
  const fromUrl = new URLSearchParams(location.search).get('deck');
  if (ids.includes(fromUrl)) return fromUrl;
  const last = store.get('lc.deck', null);
  return ids.includes(last) ? last : decks.default;
}

async function load() {
  const bust = `?v=${Date.now()}`;
  try {
    const d = await fetch(`data/decks.json${bust}`);
    if (d.ok) decks = await d.json();
  } catch {}
  deckId = chooseDeck();
  store.set('lc.deck', deckId);
  const dir = `data/decks/${deckId}`;
  const [cfgRes, recRes] = await Promise.all([fetch(`${dir}/species.json${bust}`), fetch(`${dir}/recordings.json${bust}`)]);
  config = await cfgRes.json();
  const recData = recRes.ok ? await recRes.json() : { recordings: [] };
  try {
    const ph = await fetch(`${dir}/photos.json${bust}`);
    if (ph.ok) photos = await ph.json();
  } catch {}
  recordings = recData.recordings || [];
  // Settings are per deck. Central Texas inherits the pre-deck 'lc.settings'.
  const saved = store.get(settingsKey(), null) ?? (deckId === 'central-texas' ? store.get('lc.settings', {}) : {});
  settings = normaliseSettings(saved, config);
  const deckName = decks.decks.find((d) => d.id === deckId)?.name || config.region?.name || 'Home';
  $('regionLabel').textContent = `${deckName} · bird call flashcards`;
  document.title = deckId === decks.default ? 'Liz Chirp' : `Liz Chirp · ${deckName}`;
  buildDeckPicker();
  buildRegionSelect();
  buildGroupList();
  syncSettingsUI();
  next();
}

/* ---------- Settings UI ---------- */

function saveSettings() {
  store.set(settingsKey(), settings);
  syncSettingsUI();
}

function syncSettingsUI() {
  document.querySelectorAll('.seg[data-setting]').forEach((seg) => {
    const key = seg.dataset.setting;
    seg.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('on', String(settings[key]) === b.dataset.value);
    });
  });
  document.querySelectorAll('[data-toggle]').forEach((el) => {
    el.checked = !!settings[el.dataset.toggle];
  });
  const groups = speciesGroups(config);
  document.querySelectorAll('#groupList input').forEach((el) => {
    el.checked = !settings.groups || settings.groups.includes(el.value);
  });
  $('regionSelect').value = settings.region;
  $('difficultyHelp').textContent = DIFFICULTY_HELP[settings.difficulty];
  const s = summary(config, recordings, settings);
  const text = `${s.species} of ${s.poolSize} species · ${s.recordings} clips match`;
  $('poolSummary').textContent = text;
  const season = SEASONS[settings.season].label.replace(/ \(.*\)/, '');
  const region = REGIONS[settings.region].label.replace(/ \(.*\)/, '');
  $('filterSummary').textContent = `${cap(settings.difficulty)} · ${cap(settings.soundType)} · ${season} · ${region} · ${text}`;
  void groups;
}

function cap(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function buildGroupList() {
  const wrap = $('groupList');
  wrap.innerHTML = '';
  for (const g of speciesGroups(config)) {
    const label = document.createElement('label');
    label.className = 'chip';
    label.innerHTML = `<input type="checkbox" value="${escapeAttr(g)}"> <span>${escapeHtml(g)}</span>`;
    wrap.appendChild(label);
  }
}

$('groupList').addEventListener('change', () => {
  const all = [...$('groupList').querySelectorAll('input')];
  const on = all.filter((i) => i.checked).map((i) => i.value);
  settings.groups = on.length === all.length ? null : on;
  saveSettings();
  next();
});

function buildDeckPicker() {
  const field = $('deckField');
  field.hidden = decks.decks.length < 2;
  $('deckSelect').innerHTML = decks.decks
    .map((d) => `<option value="${escapeAttr(d.id)}">${escapeHtml(d.name)}</option>`)
    .join('');
  $('deckSelect').value = deckId;
}

$('deckSelect').addEventListener('change', (e) => {
  store.set('lc.deck', e.target.value);
  const url = new URL(location.href);
  if (e.target.value === decks.default) url.searchParams.delete('deck');
  else url.searchParams.set('deck', e.target.value);
  location.href = url.toString();
});

function buildRegionSelect() {
  const def = deckDefaults(config).region;
  $('regionSelect').innerHTML = deckRegions(config)
    .map((k) => `<option value="${k}">${REGIONS[k].label}${k === def ? ' (default)' : ''}</option>`)
    .join('');
}

$('seasonSeg').innerHTML = Object.entries(SEASONS)
  .map(([k, v]) => `<button data-value="${k}">${v.label.replace(/ \(.*\)/, '')}</button>`)
  .join('');
$('regionSelect').addEventListener('change', (e) => {
  settings.region = e.target.value;
  saveSettings();
  next();
});

document.querySelectorAll('.seg[data-setting]').forEach((seg) => {
  seg.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    e.preventDefault();
    const key = seg.dataset.setting;
    settings[key] = key === 'choices' ? Number(btn.dataset.value) : btn.dataset.value;
    saveSettings();
    next();
  });
});

document.querySelectorAll('[data-toggle]').forEach((el) => {
  el.addEventListener('change', () => {
    settings[el.dataset.toggle] = el.checked;
    saveSettings();
  });
});

/* ---------- Theme (device-wide, not per deck) ---------- */

const THEMES = ['dark', 'light', 'system'];
function currentTheme() {
  const t = store.get('lc.theme', 'dark');
  return THEMES.includes(t) ? t : 'dark';
}
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  $('themeSeg').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.value === t));
}
$('themeSeg').addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  e.preventDefault();
  store.set('lc.theme', btn.dataset.value);
  applyTheme(btn.dataset.value);
});
applyTheme(currentTheme());

$('resetSettings').addEventListener('click', () => {
  settings = normaliseSettings({}, config);
  saveSettings();
  next();
});

/* ---------- Drawers ---------- */

function openDrawer(id) {
  closeDrawers();
  $(id).hidden = false;
  $('scrim').hidden = false;
  if (id === 'progressDrawer') renderStats();
}
function closeDrawers() {
  document.querySelectorAll('.drawer').forEach((d) => (d.hidden = true));
  $('scrim').hidden = true;
}
$('settingsBtn').addEventListener('click', () => openDrawer('settingsDrawer'));
$('progressBtn').addEventListener('click', () => openDrawer('progressDrawer'));
$('scrim').addEventListener('click', closeDrawers);
document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeDrawers));

function renderStats() {
  const rows = config.species
    .filter((s) => stats[s.sci]?.seen)
    .map((s) => ({ s, st: stats[s.sci], pct: stats[s.sci].correct / stats[s.sci].seen }))
    .sort((a, b) => a.pct - b.pct || b.st.seen - a.st.seen);
  const table = $('statsTable');
  if (!rows.length) {
    table.innerHTML = '<tr><td class="muted">Nothing yet. Go listen to some birds.</td></tr>';
    return;
  }
  table.innerHTML =
    '<tr><th>Species</th><th>Right</th><th></th></tr>' +
    rows
      .map(
        ({ s, st, pct }) => `<tr>
          <td>${escapeHtml(s.en)}<div class="mixed">${topConfusions(s.sci)}</div></td>
          <td>${st.correct}/${st.seen}</td>
          <td><div class="bar"><span style="width:${Math.round(pct * 100)}%"></span></div></td>
        </tr>`
      )
      .join('');
}

function topConfusions(sci) {
  const conf = stats[sci]?.confusedWith || {};
  const list = Object.entries(conf).sort((a, b) => b[1] - a[1]).slice(0, 2);
  if (!list.length) return '';
  const name = (k) => config.species.find((s) => s.sci === k)?.en || k;
  return 'Mixed up with ' + list.map(([k, n]) => `${escapeHtml(name(k))} (${n})`).join(', ');
}

$('resetStats').addEventListener('click', () => {
  if (!window.confirm('Reset all progress saved in this browser?')) return;
  stats = {};
  store.set('lc.stats', stats);
  renderStats();
});

/* ---------- Quiz flow ---------- */

function next() {
  answered = false;
  $('loadError').hidden = true;
  $('choices').classList.remove('answered');
  audio.pause();
  $('reveal').hidden = true;
  $('sono').hidden = true;
  current = nextQuestion(config, recordings, settings, stats, history);
  const choices = $('choices');
  choices.innerHTML = '';
  if (!current) {
    $('empty').hidden = false;
    $('empty').innerHTML = recordings.length
      ? 'No recordings match these settings. Try a different season, <b>Anywhere in US</b>, or more bird groups.'
      : 'No recordings have been downloaded yet. Open the <a href="admin.html">admin page</a> and run “Refresh recordings”.';
    document.querySelector('.player').classList.add('disabled');
    return;
  }
  $('empty').hidden = true;
  document.querySelector('.player').classList.remove('disabled');

  current.photos = current.options.map((sp) => photoFor(photos, sp.sci, settings.season));
  current.options.forEach((sp, i) => {
    const b = document.createElement('button');
    b.className = 'choice';
    const ph = current.photos[i];
    const img = ph
      ? `<img class="ph" src="${escapeAttr(ph.src)}" data-retry="${escapeAttr(ph.src.replace('-720px', '-480px'))}" alt="${escapeAttr(sp.en + (ph.cap ? ', ' + ph.cap : ''))}" title="${escapeAttr(photoCredit(ph))}">`
      : '<span class="ph none"></span>';
    const listen = recordings.some((r) => r.sci === sp.sci) ? '▶ listen' : 'no audio';
    b.innerHTML = `${img}<span class="key">${i + 1}</span><span class="listen${listen === 'no audio' ? ' none' : ''}" aria-hidden="true">${listen}</span><span class="label"><span class="name">${escapeHtml(sp.en)}</span>${ph?.cap ? `<span class="cap">${escapeHtml(ph.cap)}</span>` : ''}</span>`;
    const im = b.querySelector('img.ph');
    // All About Birds occasionally drops a request; retry once at the smaller size.
    im?.addEventListener('error', () => {
      if (im.dataset.retry && im.src !== im.dataset.retry) im.src = im.dataset.retry;
      else im.replaceWith(Object.assign(document.createElement('span'), { className: 'ph none' }));
    });
    b.addEventListener('click', () => (answered ? sampleOf(sp) : answer(sp, b)));
    choices.appendChild(b);
  });

  history.recentSpecies.push(current.answer.sci);
  history.recentRecordings.push(current.recording.id);
  history.recentSpecies = history.recentSpecies.slice(-6);
  history.recentRecordings = history.recentRecordings.slice(-40);

  audio.src = current.recording.file;
  $('progressFill').style.width = '0%';
  $('timeLabel').textContent = '0:00';
  if (settings.autoplay && hasInteracted) play();
}

let hasInteracted = false;

function play() {
  if (!current) return;
  hasInteracted = true;
  audio.currentTime = 0;
  audio.play().catch(() => {});
}

function togglePlay() {
  if (!current) return;
  if (audio.paused) {
    hasInteracted = true;
    if (audio.ended) audio.currentTime = 0;
    audio.play().catch(() => {});
  } else {
    audio.pause();
  }
}

$('playBtn').addEventListener('click', togglePlay);

/*
 * Button states: idle (▶), loading (spinner, while the clip buffers after a play
 * request), playing (❚❚, only once sound is actually coming out).
 */
function setPlayState(state) {
  const btn = $('playBtn');
  btn.classList.toggle('loading', state === 'loading');
  btn.classList.toggle('playing', state === 'playing');
  btn.setAttribute('aria-busy', state === 'loading' ? 'true' : 'false');
  btn.setAttribute('aria-label', state === 'playing' ? 'Pause' : state === 'loading' ? 'Loading audio' : 'Play');
  document.querySelector('.progress-track').classList.toggle('loading', state === 'loading');
  if (state === 'loading') $('timeLabel').textContent = 'Loading audio…';
}
audio.addEventListener('play', () => setPlayState(audio.readyState >= 3 ? 'playing' : 'loading'));
audio.addEventListener('waiting', () => !audio.paused && setPlayState('loading'));
audio.addEventListener('stalled', () => !audio.paused && audio.readyState < 3 && setPlayState('loading'));
audio.addEventListener('playing', () => setPlayState('playing'));
audio.addEventListener('pause', () => setPlayState('idle'));
audio.addEventListener('ended', () => setPlayState('idle'));
audio.addEventListener('emptied', () => setPlayState('idle'));
audio.addEventListener('timeupdate', () => {
  const d = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : current?.recording.len || 1;
  if ($('playBtn').classList.contains('loading') || !audio.getAttribute('src') || !$('loadError').hidden) return;
  $('progressFill').style.width = `${Math.min(100, (audio.currentTime / d) * 100)}%`;
  $('timeLabel').textContent = `${fmt(audio.currentTime)} / ${fmt(d)}`;
});
/*
 * Clip failed to load. Never auto-skip: when xeno-canto is refusing requests
 * (e.g. temporarily blocking a network), auto-skipping just fires request after
 * request and keeps the block going. Let the person retry or skip.
 */
let failStreak = 0;
audio.addEventListener('error', () => {
  if (!audio.getAttribute('src')) return; // we cleared it on purpose
  setPlayState('idle');
  failStreak++;
  $('timeLabel').textContent = 'Could not load this clip';
  $('loadErrorText').innerHTML =
    failStreak >= 2
      ? `Recordings aren't loading. xeno-canto, where the audio comes from, may be down or blocking your connection. If you're on a VPN, turn it off or switch servers (xeno-canto often blocks VPN addresses); otherwise wait a few minutes and try again. <a href="https://xeno-canto.org/" target="_blank" rel="noopener">Check xeno-canto</a>.`
      : 'This recording didn\'t load. Try again, or skip to another bird.';
  $('loadError').hidden = false;
});
audio.addEventListener('playing', () => {
  failStreak = 0;
  $('loadError').hidden = true;
});
$('retryClip').addEventListener('click', () => {
  $('loadError').hidden = true;
  const src = audio.getAttribute('src');
  if (!src) return;
  audio.load();
  hasInteracted = true;
  audio.play().catch(() => {});
});
$('skipClip').addEventListener('click', () => {
  $('loadError').hidden = true;
  next();
});

document.querySelector('.progress-track').addEventListener('click', (e) => {
  if (!audio.duration) return;
  const r = e.currentTarget.getBoundingClientRect();
  audio.currentTime = ((e.clientX - r.left) / r.width) * audio.duration;
});

function fmt(t) {
  if (!Number.isFinite(t)) return '0:00';
  return `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
}

function answer(sp, btn) {
  if (answered || !current) return;
  answered = true;
  const correct = sp.sci === current.answer.sci;
  session.answered++;
  if (correct) session.correct++;
  $('score').textContent = `${session.correct} / ${session.answered}`;

  const st = (stats[current.answer.sci] ||= { seen: 0, correct: 0 });
  st.seen++;
  if (correct) st.correct++;
  else {
    st.confusedWith ||= {};
    st.confusedWith[sp.sci] = (st.confusedWith[sp.sci] || 0) + 1;
  }
  store.set('lc.stats', stats);

  document.querySelectorAll('.choice').forEach((b, i) => {
    const opt = current.options[i];
    b.classList.add('done');
    if (opt.sci === current.answer.sci) b.classList.add('right');
    else if (b === btn) b.classList.add('wrong');
  });

  $('verdict').innerHTML = correct
    ? `<span class="ok">Yes.</span> ${escapeHtml(current.answer.en)}`
    : `<span class="no">No.</span> That was ${escapeHtml(current.answer.en)}`;
  current.picked = sp;
  showDetail(current.answer, current.recording, false);
  const credits = current.photos
    .map((ph, i) =>
      ph
        ? `${escapeHtml(current.options[i].en)}${ph.cap ? ` (${escapeHtml(ph.cap)})` : ''}: <a href="${escapeAttr(ph.ml || soundsUrl(current.options[i]).replace(/sounds$/, 'photo-gallery'))}" target="_blank" rel="noopener">${escapeHtml(photoCredit(ph))}</a>${ph.where ? `, ${escapeHtml(ph.where)}` : ''}${ph.date ? ` ${escapeHtml(ph.date)}` : ''}`
        : ''
    )
    .filter(Boolean);
  $('photoCredits').innerHTML = credits.length ? `<summary>Photo credits</summary>${credits.join('<br>')}` : '';
  $('photoCredits').hidden = !credits.length;
  $('reveal').hidden = false;
  $('choices').classList.add('answered');
  $('nextBtn').focus({ preventScroll: true });
}

function clipsFor(sp) {
  const eligible = eligibleRecordings(config, recordings, settings).get(sp.sci);
  if (eligible?.length) return eligible;
  // Fall back to any clip of the right sound type, then any clip at all.
  const typed = recordings.filter((r) => r.sci === sp.sci && !(settings.soundType === 'calls' && r.kind === 'song') && !(settings.soundType === 'songs' && r.kind === 'call'));
  return typed.length ? typed : recordings.filter((r) => r.sci === sp.sci);
}

/** Show description, spectrogram and recording details for any of the options. */
function showDetail(sp, rec, play) {
  current.viewing = { sp, rec };
  document.querySelectorAll('.choice').forEach((b, i) => b.classList.toggle('viewing', current.options[i].sci === sp.sci));
  const isAnswer = sp.sci === current.answer.sci;
  const isPick = current.picked && sp.sci === current.picked.sci && !isAnswer;
  const badge = isAnswer ? '<span class="badge ok">mystery bird</span>' : isPick ? '<span class="badge no">your pick</span>' : '';
  $('describe').innerHTML = describe(sp, rec?.kind, isPick ? 'picked' : isAnswer ? 'answer' : 'other', badge);
  if (rec && settings.showSpectrogram && rec.sono) {
    $('sono').src = rec.sono;
    $('sono').hidden = false;
  } else {
    $('sono').hidden = true;
  }
  if (!rec) {
    // Say so plainly, and stop whatever was playing so silence isn't mistaken for loading.
    const why = sp.noAudio || 'None were found on xeno-canto for this deck.';
    $('recInfo').innerHTML = `<div class="notice">🔇 No recordings of ${escapeHtml(sp.en)} are available. ${escapeHtml(why)}</div>`;
    if (play) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      $('progressFill').style.width = '0%';
      $('timeLabel').textContent = `No recording available for ${sp.en}`;
    }
  } else {
    const lic = licenseLabel(rec.lic);
    const isMystery = isAnswer && rec.id === current.recording.id;
    $('recInfo').innerHTML = `
      <span class="tag">${escapeHtml(rec.type || rec.kind)}</span>${isMystery ? '<span class="tag">the clip you heard</span>' : ''}
      ${escapeHtml(rec.loc)}${rec.cnt ? ', ' + escapeHtml(rec.cnt) : ''}${rec.date ? ' · ' + escapeHtml(rec.date) : ''}<br>
      <a href="${escapeAttr(rec.url)}" target="_blank" rel="noopener">XC${escapeHtml(String(rec.id))}</a>
      by ${escapeHtml(rec.rec)}${lic ? ` · <a href="${escapeAttr(rec.lic)}" target="_blank" rel="noopener">${lic}</a>` : ''}
      ${clipsFor(sp).length > 1 ? `<div><button class="secondary" id="anotherClip">↻ Hear a different ${escapeHtml(sp.en)} clip</button></div>` : ''}`;
    $('anotherClip')?.addEventListener('click', () => sampleOf(sp, true));
  }
  if (rec && play) {
    audio.src = rec.file;
    audio.currentTime = 0;
    audio.play().catch(() => {});
  }
}

/**
 * After answering, tapping a bird shows its details and plays its clip.
 * Each bird gets one clip per flashcard (the mystery bird keeps the quiz clip), so
 * repeated taps are consistent. `fresh` (the "hear another" link) plays a different one.
 */
function sampleOf(sp, fresh = false) {
  current.clips ||= { [current.answer.sci]: current.recording };
  const pool = clipsFor(sp);
  let rec = current.clips[sp.sci] || null;
  if (!rec && pool.length) {
    rec = pool[Math.floor(Math.random() * pool.length)];
    current.clips[sp.sci] = rec;
  }
  if (fresh && pool.length > 1) {
    const shown = current.viewing?.sp.sci === sp.sci ? current.viewing.rec : rec;
    const others = pool.filter((r) => r.id !== shown?.id);
    rec = others[Math.floor(Math.random() * others.length)];
  }
  showDetail(sp, rec, true);
}

function photoCredit(ph) {
  if (ph.via) return `© ${ph.credit || 'photographer'} / Macaulay Library, via ${ph.via}`;
  if (ph.id) return `© ${ph.credit || 'photographer'} / Macaulay Library, via All About Birds`;
  return `${ph.credit} (iNaturalist)`;
}

function idUrl(sp) {
  return soundsUrl(sp).replace(/\/sounds$/, '/id');
}

function soundsUrl(sp) {
  return sp.soundsUrl || `https://www.allaboutbirds.org/guide/${sp.en.replace(/'/g, '').replace(/ /g, '_')}/sounds`;
}

function describe(sp, kind, role, badge = '') {
  const useSong = kind === 'song';
  const text = useSong ? sp.songDesc || sp.callDesc : sp.callDesc || sp.songDesc;
  const what = (useSong && sp.songDesc) || (!useSong && !sp.callDesc && sp.songDesc) ? 'song' : 'call';
  const body = text ? escapeHtml(text) : '<span class="src">No description yet.</span>';
  const src = soundsUrl(sp);
  const links = /allaboutbirds\.org/.test(src)
    ? `<a href="${escapeAttr(src)}" target="_blank" rel="noopener">All About Birds, Cornell Lab</a> · <a href="${escapeAttr(idUrl(sp))}" target="_blank" rel="noopener">plumage photos</a>`
    : /ebird\.org/.test(src)
      ? `<a href="${escapeAttr(src)}" target="_blank" rel="noopener">eBird, Cornell Lab</a> (description and photos)`
      : `<a href="${escapeAttr(src)}" target="_blank" rel="noopener">source</a>`;
  return `<div class="d ${role}"><b>${escapeHtml(sp.en)} · ${what} ${badge}</b>${body}
    <div class="src">Source: ${links}</div></div>`;
}

function licenseLabel(url) {
  const m = String(url || '').match(/licenses\/([a-z-]+)\/([\d.]+)/i);
  return m ? `CC ${m[1].toUpperCase()} ${m[2]}` : '';
}

$('nextBtn').addEventListener('click', next);

document.addEventListener('keydown', (e) => {
  if (e.target.matches('input, textarea, select')) return;
  if (!$('settingsDrawer').hidden || !$('progressDrawer').hidden) {
    if (e.key === 'Escape') closeDrawers();
    return;
  }
  if (e.code === 'Space') {
    e.preventDefault();
    if (answered) play();
    else togglePlay();
  } else if (/^[1-6]$/.test(e.key) && current) {
    const i = Number(e.key) - 1;
    const btn = document.querySelectorAll('.choice')[i];
    if (btn) answered ? sampleOf(current.options[i]) : answer(current.options[i], btn);
  } else if (e.key === 'Enter' && answered) {
    e.preventDefault();
    next();
  }
});

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
const escapeAttr = escapeHtml;

load().catch((err) => {
  $('empty').hidden = false;
  $('empty').textContent = `Could not load data: ${err.message}`;
});
