/* entrada com conta do Supabase Auth, comum à área da equipa e ao SuperAdmin */
const $ = i => document.getElementById(i), el = (t, txt, cls) => { const e = document.createElement(t); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; };
const mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const TZ = { timeZone: 'Africa/Maputo' }, quando = d => new Date(d).toLocaleString('pt-PT', { ...TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }), dia = d => new Date(d).toLocaleDateString('pt-PT', TZ);
let sessao = JSON.parse(sessionStorage.getItem('sessao') || 'null');
async function auth(tipo, corpo) {
  let r; try { r = await fetch(`${CALL_AI.auth}/token?grant_type=${tipo}`, { method: 'POST', headers: { apikey: CALL_AI.chave, 'content-type': 'application/json' }, body: JSON.stringify(corpo) }); } catch { throw new Error('Sem ligação ao servidor. Confirme a internet e tente de novo.'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(r.status === 429 ? 'Demasiadas tentativas. Espere um pouco.' : tipo === 'password' ? 'Email ou palavra-passe errados.' : 'A sessão expirou. Entre de novo.'), { estado: 401 });
  sessao = { t: d.access_token, r: d.refresh_token, ate: Date.now() + (d.expires_in - 60) * 1000, email: d.user?.email }; sessionStorage.setItem('sessao', JSON.stringify(sessao));
}
async function equipa(acao, x) { if (Date.now() > sessao.ate) await auth('refresh_token', { refresh_token: sessao.r }); return pede(acao, { sessao: sessao.t, ...x }); }
function mostra(dentro) { $('porta').hidden = dentro; $('dentro').hidden = $('abas').hidden = !dentro; for (const e of document.querySelectorAll('.so')) e.hidden = !dentro; }
function sair() {
  if (sessao) fetch(`${CALL_AI.auth}/logout?scope=local`, { method: 'POST', headers: { apikey: CALL_AI.chave, authorization: 'Bearer ' + sessao.t } }).catch(() => {});
  sessao = null; sessionStorage.removeItem('sessao'); $('senha').value = ''; mostra(false); limpa();
}
/* corre um pedido; se a sessão já não servir, volta à entrada */
async function tenta(f) { $('msg').textContent = ''; try { return await f(); } catch (e) { if ([401, 403].includes(e.estado)) sair(); $('msg').textContent = e.message; } }
const vistas = (nomes, muda) => { const ve = v => { for (const b of $('abas').children) b.setAttribute('aria-current', b.dataset.v === v); for (const n of nomes) $('v-' + n).hidden = n !== v; muda(v); }; for (const b of $('abas').children) b.onclick = () => ve(b.dataset.v); return ve; };
const cartoes = l => $('nums').replaceChildren(...l.map(([a, b, c, cor]) => { const e = el('div', null, 'cx'), n = el('b', a, cor); e.append(n, el('span', b)); if (c) e.append(el('small', c)); return e; }));
const icone = n => { const i = el('span', n, 'ic'); i.setAttribute('aria-hidden', 'true'); return i; };
const tabela = (cab, linhas) => { const t = el('table'), h = el('tr'), b = el('tbody'), th = el('thead'); h.append(...cab.map(c => el('th', c))); th.append(h); for (const l of linhas) { const r = el('tr'); r.append(...l.map(x => { const d = el('td'); d.append(x); return d; })); b.append(r); } t.append(th, b); return t; };
$('entrar').onsubmit = async e => { e.preventDefault(); $('msg').textContent = ''; try { await auth('password', { email: $('email').value.trim(), password: $('senha').value }); await carrega(); } catch (f) { $('msg').textContent = f.message; } };
$('sair').onclick = sair;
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
  try { await chamaAuth('POST', '/recover?redirect_to=' + encodeURIComponent(new URL('equipa.html', location.href).href), { email: $('email').value.trim() }); $('aviso').textContent = 'Se este email tiver conta, vai receber um link para escolher uma palavra-passe nova. Veja também o spam.'; }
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
/* chamado por cada página depois de definir carrega() e limpa() */
function arranca() {
  mostra(false);
  const volta = new URLSearchParams(location.hash.slice(1));
  if (volta.has('access_token') || volta.has('error')) history.replaceState(null, '', location.pathname);
  if (volta.get('type') === 'recovery' && volta.get('access_token')) {
    recupera = { t: volta.get('access_token'), r: volta.get('refresh_token'), ate: Date.now() + ((+volta.get('expires_in') || 3600) - 60) * 1000 };
    sessao = null; sessionStorage.removeItem('sessao'); $('entrar').hidden = true; $('nova').hidden = false;
  } else if (volta.has('error')) $('msg').textContent = 'O link expirou ou já foi usado. Peça outro.';
  else if (sessao) carrega();
}
