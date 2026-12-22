/* comum às áreas com entrada: equipa, SuperAdmin e empresa. Cada uma define sair() e limpa() */
const $ = i => document.getElementById(i), el = (t, txt, cls) => { const e = document.createElement(t); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; };
const mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const TZ = { timeZone: 'Africa/Maputo' }, quando = d => new Date(d).toLocaleString('pt-PT', { ...TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }), dia = d => new Date(d).toLocaleDateString('pt-PT', TZ);
function mostra(dentro) { $('porta').hidden = dentro; $('dentro').hidden = $('abas').hidden = !dentro; for (const e of document.querySelectorAll('.so')) e.hidden = !dentro; }
/* corre um pedido; se a sessão já não servir, volta à entrada */
async function tenta(f) { $('msg').textContent = ''; try { return await f(); } catch (e) { if ([401, 403].includes(e.estado)) sair(); $('msg').textContent = e.message; } }
const vistas = (nomes, muda) => { const ve = v => { for (const b of $('abas').children) b.setAttribute('aria-current', b.dataset.v === v); for (const n of nomes) $('v-' + n).hidden = n !== v; muda(v); }; for (const b of $('abas').children) b.onclick = () => ve(b.dataset.v); return ve; };
const cartoes = l => $('nums').replaceChildren(...l.map(([a, b, c, cor]) => { const e = el('div', null, 'cx'), n = el('b', a, cor); e.append(n, el('span', b)); if (c) e.append(el('small', c)); return e; }));
const icone = n => { const i = el('span', n, 'ic'); i.setAttribute('aria-hidden', 'true'); return i; };
const tabela = (cab, linhas) => { const t = el('table'), h = el('tr'), b = el('tbody'), th = el('thead'); h.append(...cab.map(c => el('th', c))); th.append(h); for (const l of linhas) { const r = el('tr'); r.append(...l.map(x => { const d = el('td'); d.append(x); return d; })); b.append(r); } t.append(th, b); return t; };
