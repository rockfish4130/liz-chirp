import { REPO } from './config.js?v=dev';

const $ = (id) => document.getElementById(id);
const API = `https://api.github.com/repos/${REPO.owner}/${REPO.name}`;
const TOKEN_KEY = 'lc.adminToken';

let token = localStorage.getItem(TOKEN_KEY) || '';
let config = null; // working copy
let original = ''; // JSON of last saved version
let sha = null;
let recData = { species: {}, recordings: [] };

$('repoName').textContent = `${REPO.owner}/${REPO.name}`;

// Which deck is being edited: ?deck=<id>, else the default deck.
let deckId = new URLSearchParams(location.search).get('deck') || 'central-texas';
const deckPath = (file) => `data/decks/${deckId}/${file}`;

async function loadDecks() {
  try {
    const res = await fetch(`data/decks.json?v=${Date.now()}`);
    const idx = await res.json();
    if (!idx.decks.some((d) => d.id === deckId)) deckId = idx.default;
    $('deckSelect').innerHTML = idx.decks.map((d) => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join('');
    $('deckSelect').value = deckId;
  } catch {}
}
$('deckSelect').addEventListener('change', (e) => {
  if (config && JSON.stringify(config) !== original && !window.confirm('Discard unsaved changes to this deck?')) {
    e.target.value = deckId;
    return;
  }
  original = JSON.stringify(config); // suppress the unload prompt
  const url = new URL(location.href);
  url.searchParams.set('deck', e.target.value);
  location.href = url.toString();
});

/* ---------- GitHub helpers ---------- */

async function gh(path, opts = {}) {
  const res = await fetch(`${API}${path}`, {
    ...opts,
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  if (!res.ok) {
    let msg = `${res.status}`;
    try {
      msg += ` ${(await res.json()).message}`;
    } catch {}
    throw new Error(msg);
  }
  return res.status === 204 ? null : res.json();
}

function b64encode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin);
}
function b64decode(b64) {
  const bin = atob(b64.replace(/\n/g, ''));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/* ---------- Loading ---------- */

async function loadConfig() {
  if (token) {
    try {
      const file = await gh(`/contents/${deckPath('species.json')}?ref=${REPO.branch}`);
      sha = file.sha;
      setConfig(JSON.parse(b64decode(file.content)));
      $('authStatus').textContent = 'Signed in. Edits save to GitHub.';
      $('signOut').hidden = false;
      $('refreshBtn').disabled = false;
      loadRunStatus();
      return;
    } catch (err) {
      $('authStatus').textContent = `Token didn't work (${err.message}). Showing read-only data.`;
    }
  } else {
    $('authStatus').textContent = 'Read-only until you sign in.';
  }
  const res = await fetch(`${deckPath('species.json')}?v=${Date.now()}`);
  setConfig(await res.json());
}

async function loadRecordings() {
  try {
    const res = await fetch(`${deckPath('recordings.json')}?v=${Date.now()}`);
    if (res.ok) recData = await res.json();
  } catch {}
  const n = recData.recordings?.length || 0;
  $('recStatus').textContent = recData.generated
    ? `${n} clips downloaded, last updated ${new Date(recData.generated).toLocaleString()}.`
    : 'No recordings downloaded yet.';
  renderSpecies();
}

async function loadRunStatus() {
  try {
    const data = await gh(`/actions/workflows/${REPO.workflow}/runs?per_page=1`);
    const run = data.workflow_runs?.[0];
    if (!run) {
      $('runStatus').textContent = '';
      return;
    }
    const state = run.status === 'completed' ? run.conclusion : run.status.replace('_', ' ');
    $('runStatus').innerHTML = `Latest update job: <b>${esc(state)}</b> (${new Date(run.created_at).toLocaleString()}) · <a href="${esc(run.html_url)}" target="_blank" rel="noopener">details</a>`;
    if (run.status !== 'completed') setTimeout(loadRunStatus, 15000);
    else if (run.conclusion === 'success') loadRecordings();
  } catch (err) {
    $('runStatus').textContent = `Couldn't read job status (${err.message}).`;
  }
}

function setConfig(c) {
  config = c;
  config.species ||= [];
  config.confusionGroups ||= [];
  config.region ||= { name: 'Home', lat: 30.27, lon: -97.74 };
  config.fetch ||= {};
  original = JSON.stringify(config);
  renderAll();
}

/* ---------- Rendering ---------- */

function markDirty() {
  const dirty = JSON.stringify(config) !== original;
  $('saveBar').hidden = !dirty;
}

function renderAll() {
  $('regionName').value = config.region.name || '';
  $('regionLat').value = config.region.lat ?? '';
  $('regionLon').value = config.region.lon ?? '';
  $('callsPer').value = config.fetch.callsPerSpecies ?? 12;
  $('songsPer').value = config.fetch.songsPerSpecies ?? 6;
  $('maxLen').value = config.fetch.maxLengthSec ?? 45;
  $('perBucket').value = config.fetch.clipsPerBucket ?? 2;
  renderSpecies();
  renderConfusion();
  renderDatalists();
  markDirty();
}

function renderDatalists() {
  const groups = [...new Set(config.species.map((s) => s.group).filter(Boolean))];
  const fams = [...new Set(config.species.map((s) => s.family).filter(Boolean))];
  $('groupOptions').innerHTML = groups.map((g) => `<option value="${esc(g)}">`).join('');
  $('familyOptions').innerHTML = fams.map((g) => `<option value="${esc(g)}">`).join('');
}

function renderSpecies() {
  if (!config) return;
  const q = $('filter').value.trim().toLowerCase();
  const active = config.species.filter((s) => s.active !== false).length;
  $('speciesCount').textContent = `${active} on · ${config.species.length} total`;
  const rows = config.species
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => !q || `${s.en} ${s.sci} ${s.group} ${s.family}`.toLowerCase().includes(q));
  $('speciesTable').innerHTML =
    `<tr><th>On</th><th>Bird</th><th>Group</th><th>Family</th><th>What it sounds like</th><th title="Calls / songs downloaded">Clips</th><th></th></tr>` +
    rows
      .map(({ s, i }) => {
        const r = recData.species?.[s.sci];
        let clips = '<span class="muted">—</span>';
        if (r) {
          const cls = r.error ? 'bad' : r.calls === 0 ? 'warn' : '';
          clips = `<span class="${cls}" title="${esc(r.error || r.note || '')}">${r.calls} / ${r.songs}${r.error ? ' ⚠' : ''}</span>`;
        }
        return `<tr data-i="${i}" class="${s.active === false ? 'off' : ''}">
          <td><input type="checkbox" data-f="active" ${s.active !== false ? 'checked' : ''}></td>
          <td><input data-f="en" value="${esc(s.en)}"><input data-f="sci" class="sci" value="${esc(s.sci)}"></td>
          <td><input data-f="group" list="groupOptions" value="${esc(s.group || '')}"></td>
          <td><input data-f="family" list="familyOptions" value="${esc(s.family || '')}"></td>
          <td class="desc"><textarea data-f="callDesc" rows="2" placeholder="Call description">${esc(s.callDesc || '')}</textarea><textarea data-f="songDesc" rows="2" placeholder="Song description">${esc(s.songDesc || '')}</textarea></td>
          <td class="clips">${clips}</td>
          <td><button class="link" data-del>Remove</button></td>
        </tr>`;
      })
      .join('');
}

$('speciesTable').addEventListener('input', (e) => {
  const tr = e.target.closest('tr[data-i]');
  if (!tr) return;
  const s = config.species[Number(tr.dataset.i)];
  const f = e.target.dataset.f;
  if (f === 'active') {
    s.active = e.target.checked;
    tr.classList.toggle('off', !s.active);
  } else if (f) s[f] = e.target.value.trim();
  if (f === 'callDesc' || f === 'songDesc') if (!s[f]) delete s[f];
  markDirty();
});
$('speciesTable').addEventListener('click', (e) => {
  if (!e.target.matches('[data-del]')) return;
  const i = Number(e.target.closest('tr').dataset.i);
  const sp = config.species[i];
  config.species.splice(i, 1);
  config.confusionGroups.forEach((g) => (g.species = g.species.filter((x) => x !== sp.sci)));
  renderSpecies();
  renderConfusion();
  markDirty();
});
$('filter').addEventListener('input', renderSpecies);

function upsertSpecies({ en, sci, group, family }) {
  sci = sci.replace(/\s+/g, ' ').trim();
  sci = sci.charAt(0).toUpperCase() + sci.slice(1).toLowerCase();
  const existing = config.species.find((s) => s.sci.toLowerCase() === sci.toLowerCase());
  if (existing) {
    existing.active = true;
    if (en) existing.en = en;
    if (group) existing.group = group;
    if (family) existing.family = family;
    return existing;
  }
  const sp = { en, sci, family: family || '', group: group || 'Other', active: true };
  config.species.push(sp);
  return sp;
}

$('addBtn').addEventListener('click', () => {
  const en = $('addEn').value.trim();
  const sci = $('addSci').value.trim();
  if (!en || !/^\S+\s+\S+/.test(sci)) {
    alertMsg('Need an English name and a two-part scientific name.');
    return;
  }
  upsertSpecies({ en, sci, group: $('addGroup').value.trim(), family: $('addFamily').value.trim() });
  ['addEn', 'addSci', 'addFamily'].forEach((id) => ($(id).value = ''));
  renderAll();
});

$('bulkBtn').addEventListener('click', () => {
  const lines = $('bulkText').value.split('\n').map((l) => l.trim()).filter(Boolean);
  const seen = new Set();
  const bad = [];
  for (const line of lines) {
    const [en, sci, group, family] = line.split(/\t|,/).map((x) => (x || '').trim());
    if (!en || !sci || !/^\S+\s+\S+/.test(sci)) {
      bad.push(line);
      continue;
    }
    seen.add(upsertSpecies({ en, sci, group, family }).sci);
  }
  if ($('bulkReplace').checked && seen.size) {
    config.species.forEach((s) => {
      if (!seen.has(s.sci)) s.active = false;
    });
  }
  renderAll();
  alertMsg(`Added or updated ${seen.size} birds.${bad.length ? ` Skipped ${bad.length} lines I couldn't read: ${bad.slice(0, 3).join(' | ')}` : ''}`);
  if (!bad.length) $('bulkText').value = '';
});

function renderConfusion() {
  const byName = new Map(config.species.map((s) => [s.sci, s.en]));
  const options = config.species
    .slice()
    .sort((a, b) => a.en.localeCompare(b.en))
    .map((s) => `<option value="${esc(s.sci)}">${esc(s.en)}</option>`)
    .join('');
  $('confusionList').innerHTML = config.confusionGroups
    .map(
      (g, gi) => `<div class="cgroup" data-g="${gi}">
        <div class="cgroup-head">
          <input data-gname value="${esc(g.name)}">
          <button class="link" data-gdel>Delete group</button>
        </div>
        <div class="groups">
          ${g.species
            .map((sci) => `<span class="chip">${esc(byName.get(sci) || sci)}<button class="x" data-rm="${esc(sci)}" aria-label="Remove">×</button></span>`)
            .join('')}
          <select data-add><option value="">+ add bird</option>${options}</select>
        </div>
      </div>`
    )
    .join('');
}

$('confusionList').addEventListener('input', (e) => {
  const box = e.target.closest('[data-g]');
  if (!box) return;
  const g = config.confusionGroups[Number(box.dataset.g)];
  if (e.target.matches('[data-gname]')) {
    g.name = e.target.value;
    markDirty();
  }
});
$('confusionList').addEventListener('change', (e) => {
  const box = e.target.closest('[data-g]');
  if (!box || !e.target.matches('[data-add]') || !e.target.value) return;
  const g = config.confusionGroups[Number(box.dataset.g)];
  if (!g.species.includes(e.target.value)) g.species.push(e.target.value);
  renderConfusion();
  markDirty();
});
$('confusionList').addEventListener('click', (e) => {
  const box = e.target.closest('[data-g]');
  if (!box) return;
  const gi = Number(box.dataset.g);
  if (e.target.matches('[data-rm]')) {
    const g = config.confusionGroups[gi];
    g.species = g.species.filter((x) => x !== e.target.dataset.rm);
  } else if (e.target.matches('[data-gdel]')) {
    config.confusionGroups.splice(gi, 1);
  } else return;
  renderConfusion();
  markDirty();
});
$('addGroupBtn').addEventListener('click', () => {
  config.confusionGroups.push({ name: 'New group', species: [] });
  renderConfusion();
  markDirty();
});

[
  ['regionName', (v) => (config.region.name = v)],
  ['regionLat', (v) => (config.region.lat = Number(v))],
  ['regionLon', (v) => (config.region.lon = Number(v))],
  ['callsPer', (v) => (config.fetch.callsPerSpecies = Number(v))],
  ['songsPer', (v) => (config.fetch.songsPerSpecies = Number(v))],
  ['maxLen', (v) => (config.fetch.maxLengthSec = Number(v))],
  ['perBucket', (v) => (config.fetch.clipsPerBucket = Number(v))],
].forEach(([id, set]) =>
  $(id).addEventListener('input', (e) => {
    set(e.target.value);
    markDirty();
  })
);

/* ---------- Saving ---------- */

$('saveBtn').addEventListener('click', async () => {
  if (!token) {
    alertMsg('Sign in with a GitHub token first.');
    return;
  }
  $('saveBtn').disabled = true;
  $('dirtyLabel').textContent = 'Saving…';
  try {
    const body = {
      message: `Update ${deckId} species (admin panel)`,
      content: b64encode(JSON.stringify(config, null, 2) + '\n'),
      sha,
      branch: REPO.branch,
    };
    const res = await gh(`/contents/${deckPath('species.json')}`, { method: 'PUT', body: JSON.stringify(body) });
    sha = res.content.sha;
    original = JSON.stringify(config);
    markDirty();
    $('runStatus').textContent = 'Saved. Recordings will refresh automatically in a few minutes.';
    setTimeout(loadRunStatus, 8000);
  } catch (err) {
    alertMsg(`Save failed: ${err.message}. If someone else edited the list, reload the page first.`);
  } finally {
    $('saveBtn').disabled = false;
    $('dirtyLabel').textContent = 'Unsaved changes';
  }
});

$('discardBtn').addEventListener('click', () => setConfig(JSON.parse(original)));

$('refreshBtn').addEventListener('click', async () => {
  $('refreshBtn').disabled = true;
  try {
    await gh(`/actions/workflows/${REPO.workflow}/dispatches`, {
      method: 'POST',
      body: JSON.stringify({ ref: REPO.branch, inputs: { refetch: 'true', deck: deckId } }),
    });
    $('runStatus').textContent = 'Started. This usually takes 3–6 minutes.';
    setTimeout(loadRunStatus, 6000);
  } catch (err) {
    alertMsg(`Couldn't start the job: ${err.message}`);
  } finally {
    setTimeout(() => ($('refreshBtn').disabled = false), 5000);
  }
});

/* ---------- Auth ---------- */

$('tokenInput').value = token ? '••••••••' : '';
$('saveToken').addEventListener('click', async () => {
  const v = $('tokenInput').value.trim();
  if (!v || v.startsWith('•')) return;
  token = v;
  localStorage.setItem(TOKEN_KEY, token);
  $('tokenInput').value = '••••••••';
  await loadConfig();
});
$('signOut').addEventListener('click', () => {
  localStorage.removeItem(TOKEN_KEY);
  location.reload();
});

window.addEventListener('beforeunload', (e) => {
  if (config && JSON.stringify(config) !== original) e.preventDefault();
});

function alertMsg(msg) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 6000);
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

loadDecks().then(loadConfig).then(loadRecordings);
