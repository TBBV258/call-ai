let emp = [], outras = null, sel = null, filtro = '', editar = null;
const ESTADO = { ativa: ['Ativa', 'boa'], teste: ['Em teste', 'aviso2'], suspensa: ['Suspensa', 'ma'] }, PLANO = { Starter: [300, 2500], Pro: [1000, 6500], Enterprise: [3000, 14000] };
const num = n => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, '.'), mt = n => num(n) + ' MZN', minutos = e => Math.ceil(e.uso.segundos / 60), gasto = e => `${num(minutos(e))} / ${num(e.minutos)}`;
const selo = e => el('span', ESTADO[e.estado][0], 'et ' + ESTADO[e.estado][1]), nome = e => { const d = el('div'); d.append(el('b', e.nome), el('small', e.telefone || (e.setor ? 'Demonstração' : 'Sem número'), 'mono')); return d; };

function linhas() {
  const q = $('busca').value.trim().toLowerCase(), l = emp.filter(e => (!filtro || e.estado === filtro) && `${e.nome} ${e.telefone} ${e.responsavel}`.toLowerCase().includes(q));
  $('filtro').replaceChildren(...[['', 'Todas'], ['ativa', 'Ativas'], ['teste', 'Em teste'], ['suspensa', 'Suspensas']].map(([v, n]) => { const b = el('button', `${n} (${v ? emp.filter(e => e.estado === v).length : emp.length})`); b.setAttribute('aria-pressed', v === filtro); b.onclick = () => { filtro = v; linhas(); }; return b; }));
  $('linhas').replaceChildren(...(l.length ? l.map(e => {
    const r = el('tr'), b = el('button', 'Gerir', 'liga'); if (e.id === sel) r.setAttribute('aria-current', 'true'); b.setAttribute('aria-label', 'Gerir ' + e.nome);
    r.append(...[nome(e), e.plano, el('span', gasto(e), 'mono'), selo(e), b].map(x => { const d = el('td'); d.append(x); return d; }));
    r.onclick = () => { sel = e.id; linhas(); conta(); if (innerWidth < 1000) $('conta-emp').scrollIntoView(); }; return r;
  }) : [(() => { const r = el('tr'), d = el('td', 'Nenhuma empresa encontrada.', 'nada'); d.colSpan = 5; r.append(d); return r; })()]));
}
function conta() {
  const e = emp.find(x => x.id === sel); if (!e) return $('conta-emp').replaceChildren(el('p', 'Escolha uma empresa.', 'nada'));
  const topo = el('header'), h = el('div'), dl = el('dl'), ver = el('a', 'Ver chamadas da empresa', 'bt'), par = el('div', null, 'par'), ed = el('button', 'Editar', 'bt nu'), su = el('button', e.estado === 'suspensa' ? 'Reativar' : 'Suspender', 'bt ' + (e.estado === 'suspensa' ? 'nu' : 'perigo'));
  h.append(el('small', 'Controlo da conta', 'olho'), el('h2', e.nome), el('p', e.telefone || 'Sem número de telefone', 'nada')); topo.append(h, selo(e));
  for (const [a, b] of [['Plano atual', `${e.plano} · ${mt(e.preco)}/mês`], ['Responsável', e.responsavel || 'Por indicar'], ['Consumo do mês', gasto(e) + ' min'], ['Chamadas do mês', num(e.uso.chamadas)]]) dl.append(el('dt', a), el('dd', b));
  ver.href = 'equipa.html?e=' + e.id; ed.onclick = () => abre(e); par.append(ed, su);
  let certeza = false; su.onclick = async () => { if (e.estado !== 'suspensa' && !certeza) { certeza = true; su.textContent = 'Suspender mesmo?'; setTimeout(() => { certeza = false; su.textContent = 'Suspender'; }, 3000); return; } if (await tenta(() => equipa('empresaEstado', { id: e.id, estado: e.estado === 'suspensa' ? 'ativa' : 'suspensa' }))) carrega(); };
  const fim = [];
  if (e.setor) fim.push(el('p', 'Empresa de demonstração. Suspender retira-a da página pública.', 'nada'));
  else { const url = new URL('./?e=' + e.id, location.href).href, c = el('button', null, 'bt nu'), t = el('span', 'Copiar link para ligar ao agente'); c.append(icone('link'), t); c.onclick = async () => { try { await navigator.clipboard.writeText(url); t.textContent = 'Link copiado'; } catch { prompt('Copie o link:', url); } setTimeout(() => { t.textContent = 'Copiar link para ligar ao agente'; }, 2000); }; fim.push(c); }
  const doc = el('button', 'Documentos de teste', 'bt nu'), caixa = el('div'); doc.onclick = () => documentos(e, caixa); fim.push(doc, caixa);
  $('conta-emp').replaceChildren(topo, dl, ver, par, ...fim);
}
/* documentos fictícios que o agente pode consultar nesta empresa */
async function documentos(e, caixa, ligar) {
  const r = await tenta(() => equipa('empresaDocumentos', { id: e.id, ligar })); if (!r) return;
  const b = (t, v) => { const x = el('button', t, 'bt nu'); x.onclick = () => documentos(e, caixa, v); return x; }, p = el('div', null, 'par');
  if (!r.documentos) return caixa.replaceChildren(el('p', 'O agente ainda não consulta documentos desta empresa.', 'nada'), b('Criar documentos fictícios e ligar', true));
  p.append(b('Criar de novo', true), b('Desligar', false)); const t = el('dl'); t.style.gridTemplateColumns = 'minmax(0,1fr) auto'; p.style.marginTop = '14px';
  for (const d of r.lista) { const a = el('dt'), v = el('dd'); v.style.whiteSpace = 'nowrap'; a.append(el('span', d.numero, 'mono'), el('br'), el('small', `${d.nome}, NUIT ${d.nuit}${d.telefone ? '' : ', sem telemóvel'}`)); v.append(mt(d.total), el('br'), el('small', d.estado === 'cancelled' ? 'cancelado' : d.pago >= d.total ? 'pago' : 'faltam ' + mt(d.total - d.pago))); t.append(a, v); }
  caixa.replaceChildren(el('p', 'O agente consulta estes documentos fictícios. O código por SMS é simulado: aparece na página de chamada e na área da equipa.', 'nada'), t, p);
}
function abre(e) {
  editar = e?.id || null; const f = $('ed').elements; $('j-tit').textContent = e ? 'Editar ' + e.nome : 'Adicionar empresa'; $('j-erro').textContent = '';
  const v = e || { nome: '', telefone: '', responsavel: '', estado: 'teste', plano: 'Starter', minutos: PLANO.Starter[0], preco: PLANO.Starter[1], oque: '', factos: '' };
  for (const k of ['nome', 'telefone', 'responsavel', 'estado', 'plano', 'minutos', 'preco', 'oque', 'factos']) f[k].value = v[k];
  f.nome.disabled = !!e?.setor; f.factos.required = !e?.setor; for (const x of document.querySelectorAll('.so-real')) x.hidden = !!e?.setor;
  $('j-nota').textContent = e?.setor ? 'Nas empresas de demonstração, o nome e o que o agente sabe são fixos.' : 'O agente atende com a informação que escrever aqui. O número de telefone ainda não está ligado: por agora, a chamada faz-se pelo link da empresa.';
  $('janela').showModal();
}
$('ed').elements.plano.onchange = e => { [$('ed').elements.minutos.value, $('ed').elements.preco.value] = PLANO[e.target.value]; };
$('ed').onsubmit = async ev => {
  ev.preventDefault(); $('j-erro').textContent = ''; const f = $('ed').elements, x = { id: editar }; for (const k of ['nome', 'telefone', 'responsavel', 'estado', 'plano', 'oque', 'factos']) x[k] = f[k].value; x.minutos = +f.minutos.value; x.preco = +f.preco.value;
  try { sel = (await equipa('empresaGuarda', x)).id; $('janela').close(); carrega(); } catch (e) { if ([401, 403].includes(e.estado)) { $('janela').close(); sair(); $('msg').textContent = e.message; } else $('j-erro').textContent = e.message; }
};
$('j-fecha').onclick = () => $('janela').close(); $('junta').onclick = () => abre(); $('busca').oninput = linhas;

async function carrega() {
  const r = await tenta(() => equipa('empresasLista')); if (!r) return; emp = r.empresas; outras = r.outras; mostra(true);
  if (!emp.some(e => e.id === sel)) sel = emp[0]?.id;
  const ativas = emp.filter(e => e.estado === 'ativa'), usos = [...emp.map(e => e.uso), outras], soma = k => usos.reduce((a, u) => a + u[k], 0), conv = soma('conversas');
  cartoes([[ativas.length, 'Empresas ativas', `${emp.length} no total`], [mt(ativas.reduce((a, e) => a + e.preco, 0)), 'Receita mensal', 'Soma dos planos ativos', 'pri'], [num(Math.ceil(soma('segundos') / 60)) + ' min', 'Minutos de voz do mês', `${num(soma('chamadas'))} chamadas`, 'sec'], [conv ? (100 * (1 - soma('passadas') / conv)).toFixed(1).replace('.', ',') + '%' : '0', 'Resolvidas pelo agente', conv ? 'Sem passar a uma pessoa' : 'Ainda sem conversas este mês']]);
  linhas(); conta();
  $('v-faturacao').replaceChildren(tabela(['Empresa', 'Plano', 'Estado', 'Valor por mês'], [...emp.map(e => [nome(e), e.plano, selo(e), el('span', e.estado === 'ativa' ? mt(e.preco) : '0 MZN', 'mono')]), [el('b', 'Total a faturar por mês'), '', '', el('b', mt(ativas.reduce((a, e) => a + e.preco, 0)))]]), el('p', 'Só contam as empresas ativas. Ainda não emite faturas.', 'nada'));
  $('v-consumo').replaceChildren(tabela(['Empresa', 'Chamadas', 'Minutos', 'Do plano'], [...emp.map(e => { const p = Math.min(100, 100 * e.uso.segundos / 60 / e.minutos), m = el('span', null, 'medida'), i = el('i'); i.style.width = p + '%'; if (p >= 80) i.className = 'cheio'; m.append(i); const d = el('span', null, 'barra'); d.append(m, Math.round(p) + '%'); return [nome(e), num(e.uso.chamadas), el('span', gasto(e), 'mono'), d]; }), ['Testes sem empresa', num(outras.chamadas), el('span', num(Math.ceil(outras.segundos / 60)), 'mono'), '']]), el('p', 'Este mês. Quando os minutos acabam, o agente deixa de atender essa empresa.', 'nada'));
}
function limpa() { emp = []; for (const i of ['linhas', 'conta-emp', 'v-faturacao', 'v-consumo', 'nums']) $(i).replaceChildren(); }
vistas(['empresas', 'faturacao', 'consumo'], v => { [$('titulo').textContent, $('subtitulo').textContent] = { empresas: ['Gestão de empresas clientes', 'Planos, minutos de voz, números e estado de cada cliente.'], faturacao: ['Faturação', 'Valor mensal de cada plano.'], consumo: ['Consumo de voz', 'Minutos usados este mês por empresa.'] }[v]; })('empresas');
arranca();
