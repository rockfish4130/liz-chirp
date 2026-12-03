// Renders docs/build-log/*.md on the site. A deliberately tiny Markdown subset:
// headings, paragraphs, block quotes, lists, tables, bold/italic, inline code, links.

const $ = (id) => document.getElementById(id);
const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function inline(text) {
  let s = esc(text);
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  s = s.replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>');
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label, href) => {
    const safe = /^(https?:|#)/.test(href) || /^[\w./-]+$/.test(href) ? href : '#';
    const local = /^session-\d+\.md$/.test(safe) ? `?s=${safe.replace('.md', '')}` : safe;
    const ext = /^https?:/.test(local) ? ' target="_blank" rel="noopener"' : '';
    return `<a href="${local}"${ext}>${label}</a>`;
  });
  return s;
}

export function render(md) {
  const lines = md.replace(/\r/g, '').split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    let m;
    if ((m = line.match(/^(#{1,4})\s+(.*)$/))) {
      const n = Math.min(m[1].length + 1, 5);
      out.push(`<h${n}>${inline(m[2])}</h${n}>`);
      i++;
    } else if (line.startsWith('>')) {
      const buf = [];
      while (i < lines.length && lines[i].startsWith('>')) buf.push(lines[i++].replace(/^>\s?/, ''));
      const paras = buf.join('\n').split(/\n\s*\n/).map((p) => `<p>${inline(p).replace(/\n/g, '<br>')}</p>`);
      out.push(`<blockquote>${paras.join('')}</blockquote>`);
    } else if (/^\|/.test(line)) {
      const rows = [];
      while (i < lines.length && /^\|/.test(lines[i])) rows.push(lines[i++]);
      const cells = (r) => r.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const body = rows.filter((r, k) => k !== 1 || !/^\|[\s:|-]+\|$/.test(r));
      out.push('<div class="table"><table>' + body.map((r, k) =>
        `<tr>${cells(r).map((c) => (k === 0 ? `<th>${inline(c)}</th>` : `<td>${inline(c)}</td>`)).join('')}</tr>`).join('') + '</table></div>');
    } else if (/^\s*([-*]|\d+\.)\s/.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items = [];
      while (i < lines.length && lines[i].trim() && !/^(#|>|\|)/.test(lines[i])) {
        if (/^\s*([-*]|\d+\.)\s/.test(lines[i])) items.push(lines[i].replace(/^\s*([-*]|\d+\.)\s/, ''));
        else items[items.length - 1] += ' ' + lines[i].trim();
        i++;
      }
      const tag = ordered ? 'ol' : 'ul';
      out.push(`<${tag}>${items.map((t) => `<li>${inline(t)}</li>`).join('')}</${tag}>`);
    } else {
      const buf = [];
      while (i < lines.length && lines[i].trim() && !/^(#|>|\||\s*([-*]|\d+\.)\s)/.test(lines[i])) buf.push(lines[i++]);
      out.push(`<p>${inline(buf.join(' '))}</p>`);
    }
  }
  return out.join('\n');
}

async function main() {
  const index = await (await fetch(`docs/build-log/README.md?v=${Date.now()}`)).text();
  const sessions = [...index.matchAll(/\]\((session-\d+)\.md\)/g)].map((m) => m[1]);
  const wanted = new URLSearchParams(location.search).get('s');
  const current = sessions.includes(wanted) ? wanted : sessions[sessions.length - 1];
  $('sessionSelect').innerHTML = sessions.map((s) => `<option value="${s}">${s.replace('session-', 'Session ')}</option>`).join('');
  $('sessionSelect').value = current;
  $('sessionSelect').hidden = sessions.length < 2;
  $('sessionSelect').addEventListener('change', (e) => (location.search = `?s=${e.target.value}`));
  const md = await (await fetch(`docs/build-log/${current}.md?v=${Date.now()}`)).text();
  $('log').innerHTML = render(md);
}

if (typeof document !== 'undefined') {
  main().catch((err) => ($('log').textContent = `Could not load the build log: ${err.message}`));
}
