const $ = i => document.getElementById(i), el = (t, txt, cls) => { const e = document.createElement(t); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; };
const mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const TZ = { timeZone: 'Africa/Maputo' }, quando = d => new Date(d).toLocaleString('pt-PT', { ...TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }), dia = d => new Date(d).toLocaleDateString('pt-PT', TZ);
let cod = sessionStorage.getItem('equipa') || '', lista = [], atual = null;
const empresa = c => c.empresa || 'Embondeiro, versão simples', resultado = c => c.aberta ? 'A decorrer' : c.resumo.resultado || 'Interrompida', quem = c => c.resumo.quem || c.dados.find(d => /^nome/i.test(d.campo))?.valor || 'Sem nome';
function texto(c) {
  const q = c.resumo;
  return [`Chamada para ${empresa(c)}, ${quando(c.inicio)}, duração ${mmss(c.duracao)}`, `Cliente: ${quem(c)}${q.tel ? ', ' + q.tel : ''}`, `Resultado: ${resultado(c)}`, ...(q.texto ? [`Resumo: ${q.texto}`] : []), ...c.registos.map(r => `Registo ${r.numero || ''}: ${r.dados.resumo || r.tipo}`), ...c.dados.map(d => `${d.campo}: ${d.valor}`), '', ...c.linhas.map(l => `[${mmss(l.t)}] ${l.quem}: ${l.texto}`)].join('\r\n');
}
function ficha(c) {
  atual = c?.id; for (const b of $('calls').querySelectorAll('button')) b.setAttribute('aria-current', b.dataset.id === atual);
  if (!c) return $('ficha').replaceChildren(el('p', 'Ainda não há chamadas. Faça uma na página de chamada.'));
  const q = c.resumo, topo = el('div'), h = el('h2', quem(c)); h.style.fontSize = '30px'; topo.append(h, el('p', `${empresa(c)}, ${quando(c.inicio)}, ${mmss(c.duracao)}`));
  const dl = el('dl'); for (const [a, b] of [['Resultado', resultado(c)], ...(q.tel ? [['Telefone', q.tel]] : []), ...c.registos.map(r => [r.numero ? 'Registo ' + r.numero : 'Registo', r.dados.resumo || r.tipo]), ...c.dados.map(d => [d.campo, d.valor])]) dl.append(el('dt', a), el('dd', b));
  const tr = el('div', null, 'tr'); for (const l of c.linhas) { const p = el('p'); p.append(el('i', mmss(l.t)), el('b', l.quem + ': '), l.texto); tr.append(p); }
  const d = el('button', 'Descarregar', 'bt nu'), x = el('button', 'Apagar', 'bt nu'), bt = el('div', null, 'linha'); let certeza = false;
  d.onclick = () => { const a = el('a'), u = URL.createObjectURL(new Blob(['\ufeff' + texto(c)], { type: 'text/plain' })); a.href = u; a.download = `chamada-${c.inicio.slice(0, 16).replace(/\D/g, '')}.txt`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); };
  x.onclick = async () => { if (!certeza) { certeza = true; x.textContent = 'Apagar mesmo?'; setTimeout(() => { certeza = false; x.textContent = 'Apagar'; }, 3000); return; } try { await pede('equipaApaga', { codigo: cod, id: c.id }); atual = null; carrega(); } catch (f) { $('msg').textContent = f.message; } };
  bt.append(d, x); $('ficha').replaceChildren(topo, ...(q.texto ? [el('p', q.texto)] : []), dl, el('h3', 'Transcrição'), tr, bt);
}
async function carrega() {
  $('msg').textContent = '';
  try { lista = await pede('equipaLista', { codigo: cod }); } catch (e) { if (e.estado === 401) sair(); $('msg').textContent = e.message; return; }
  sessionStorage.setItem('equipa', cod); $('entrar').hidden = true; $('dentro').hidden = false;
  const hoje = lista.filter(c => dia(c.inicio) === dia(Date.now())), com = lista.filter(c => c.registos.length), med = lista.length ? lista.reduce((a, c) => a + c.duracao, 0) / lista.length : 0;
  $('nums').replaceChildren(...[[hoje.length, 'chamadas hoje'], [com.length, 'com pedido registado'], [lista.filter(c => c.resumo.resultado === 'Passada a uma pessoa').length, 'passadas a uma pessoa'], [mmss(med), 'duração média']].map(([a, b]) => { const e = el('div'); e.append(el('b', a), el('span', b)); return e; }));
  $('calls').replaceChildren(...lista.map(c => { const li = el('li'), b = el('button'), l = el('span', null, 'l1'); b.dataset.id = c.id; l.append(el('span', quem(c)), el('span', quando(c.inicio))); b.append(l, el('span', `${empresa(c)}. ${resultado(c)}.`, 'l2')); b.onclick = () => { ficha(c); if (innerWidth < 900) $('ficha').scrollIntoView(); }; li.append(b); return li; }));
  ficha(lista.find(c => c.id === atual) || lista[0]);
}
function sair() { cod = ''; sessionStorage.removeItem('equipa'); $('entrar').hidden = false; $('dentro').hidden = true; $('cod').value = ''; }
$('entrar').onsubmit = e => { e.preventDefault(); cod = $('cod').value.trim(); carrega(); };
$('atualiza').onclick = carrega; $('sair').onclick = sair;
if (cod) carrega();
