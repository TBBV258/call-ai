const $ = i => document.getElementById(i), el = (t, txt, cls) => { const e = document.createElement(t); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; };
const mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const TZ = { timeZone: 'Africa/Maputo' }, quando = d => new Date(d).toLocaleString('pt-PT', { ...TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }), dia = d => new Date(d).toLocaleDateString('pt-PT', TZ);
let sessao = JSON.parse(sessionStorage.getItem('sessao') || 'null'), lista = [], atual = null;
async function auth(tipo, corpo) {
  let r; try { r = await fetch(`${CALL_AI.auth}/token?grant_type=${tipo}`, { method: 'POST', headers: { apikey: CALL_AI.chave, 'content-type': 'application/json' }, body: JSON.stringify(corpo) }); } catch { throw new Error('Sem ligação ao servidor. Confirme a internet e tente de novo.'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(r.status === 429 ? 'Demasiadas tentativas. Espere um pouco.' : tipo === 'password' ? 'Email ou palavra-passe errados.' : 'A sessão expirou. Entre de novo.'), { estado: 401 });
  sessao = { t: d.access_token, r: d.refresh_token, ate: Date.now() + (d.expires_in - 60) * 1000, email: d.user?.email }; sessionStorage.setItem('sessao', JSON.stringify(sessao));
}
async function equipa(acao, x) { if (Date.now() > sessao.ate) await auth('refresh_token', { refresh_token: sessao.r }); return pede(acao, { sessao: sessao.t, ...x }); }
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
  x.onclick = async () => { if (!certeza) { certeza = true; x.textContent = 'Apagar mesmo?'; setTimeout(() => { certeza = false; x.textContent = 'Apagar'; }, 3000); return; } try { await equipa('equipaApaga', { id: c.id }); atual = null; carrega(); } catch (f) { $('msg').textContent = f.message; } };
  bt.append(d, x); $('ficha').replaceChildren(topo, ...(q.texto ? [el('p', q.texto)] : []), dl, el('h3', 'Transcrição'), tr, bt);
}
async function carrega() {
  $('msg').textContent = '';
  try { lista = await equipa('equipaLista'); } catch (e) { if ([401, 403].includes(e.estado)) sair(); $('msg').textContent = e.message; return; }
  $('conta').textContent = sessao.email || ''; $('entrar').hidden = true; $('dentro').hidden = false;
  const hoje = lista.filter(c => dia(c.inicio) === dia(Date.now())), com = lista.filter(c => c.registos.length), med = lista.length ? lista.reduce((a, c) => a + c.duracao, 0) / lista.length : 0;
  $('nums').replaceChildren(...[[hoje.length, 'chamadas hoje'], [com.length, 'com pedido registado'], [lista.filter(c => c.resumo.resultado === 'Passada a uma pessoa').length, 'passadas a uma pessoa'], [mmss(med), 'duração média']].map(([a, b]) => { const e = el('div'); e.append(el('b', a), el('span', b)); return e; }));
  $('calls').replaceChildren(...lista.map(c => { const li = el('li'), b = el('button'), l = el('span', null, 'l1'); b.dataset.id = c.id; l.append(el('span', quem(c)), el('span', quando(c.inicio))); b.append(l, el('span', `${empresa(c)}. ${resultado(c)}.`, 'l2')); b.onclick = () => { ficha(c); if (innerWidth < 900) $('ficha').scrollIntoView(); }; li.append(b); return li; }));
  ficha(lista.find(c => c.id === atual) || lista[0]);
}
function sair() {
  if (sessao) fetch(`${CALL_AI.auth}/logout?scope=local`, { method: 'POST', headers: { apikey: CALL_AI.chave, authorization: 'Bearer ' + sessao.t } }).catch(() => {});
  sessao = null; lista = []; sessionStorage.removeItem('sessao'); $('entrar').hidden = false; $('dentro').hidden = true; $('calls').replaceChildren(); $('ficha').replaceChildren(); $('senha').value = '';
}
$('entrar').onsubmit = async e => { e.preventDefault(); $('msg').textContent = ''; try { await auth('password', { email: $('email').value.trim(), password: $('senha').value }); await carrega(); } catch (f) { $('msg').textContent = f.message; } };
$('atualiza').onclick = carrega; $('sair').onclick = sair;
/* recuperar a palavra-passe: o Supabase envia um link que volta a esta página */
const chamaAuth = async (metodo, caminho, corpo, t) => {
  let r; try { r = await fetch(CALL_AI.auth + caminho, { method: metodo, headers: { apikey: CALL_AI.chave, 'content-type': 'application/json', ...(t && { authorization: 'Bearer ' + t }) }, body: JSON.stringify(corpo) }); } catch { throw new Error('Sem ligação ao servidor. Confirme a internet e tente de novo.'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.msg || 'Pedido recusado.'), { estado: r.status, codigo: d.error_code });
  return d;
};
$('esqueci').onclick = async () => {
  $('msg').textContent = $('aviso').textContent = '';
  if (!$('email').value.trim() || !$('email').reportValidity()) { $('msg').textContent = 'Escreva primeiro o seu email.'; $('email').focus(); return; }
  $('esqueci').disabled = true;
  try { await chamaAuth('POST', '/recover?redirect_to=' + encodeURIComponent(location.origin + location.pathname), { email: $('email').value.trim() }); $('aviso').textContent = 'Se este email tiver conta, vai receber um link para escolher uma palavra-passe nova. Veja também o spam.'; }
  catch (e) { $('msg').textContent = e.estado === 429 ? 'Já foram pedidos vários emails. Espere um pouco e tente de novo.' : e.estado ? 'Não foi possível enviar o email. Tente mais tarde.' : e.message; }
  $('esqueci').disabled = false;
};
let recupera = null;
$('nova').onsubmit = async e => {
  e.preventDefault(); $('msg').textContent = '';
  if ($('nova1').value !== $('nova2').value) { $('msg').textContent = 'As duas palavras-passe não são iguais.'; return; }
  try {
    const u = await chamaAuth('PUT', '/user', { password: $('nova1').value }, recupera.t);
    sessao = { ...recupera, email: u.email }; recupera = null; sessionStorage.setItem('sessao', JSON.stringify(sessao));
    $('nova').reset(); $('nova').hidden = true; $('entrar').hidden = false; await carrega();
  } catch (f) { $('msg').textContent = f.codigo === 'same_password' ? 'Essa já é a palavra-passe atual. Escolha outra.' : f.codigo === 'weak_password' ? 'Palavra-passe fraca. Escolha outra mais forte.' : [401, 403].includes(f.estado) ? 'O link expirou. Peça outro.' : f.message; }
};
const volta = new URLSearchParams(location.hash.slice(1));
if (volta.has('access_token') || volta.has('error')) history.replaceState(null, '', location.pathname);
if (volta.get('type') === 'recovery' && volta.get('access_token')) {
  recupera = { t: volta.get('access_token'), r: volta.get('refresh_token'), ate: Date.now() + ((+volta.get('expires_in') || 3600) - 60) * 1000 };
  sessao = null; sessionStorage.removeItem('sessao'); $('entrar').hidden = true; $('nova').hidden = false;
} else if (volta.has('error')) $('msg').textContent = 'O link expirou ou já foi usado. Peça outro.';
else if (sessao) carrega();
