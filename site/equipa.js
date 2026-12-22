/* painel de chamadas: da equipa (equipa.html, todas as empresas) e de cada empresa cliente (empresa.html, só as suas; quem filtra é o servidor) */
const DA_EMPRESA = !$('qual');
let lista = [], atual = null, dias = 1, plano = null, qual = (!DA_EMPRESA && new URLSearchParams(location.search).get('e')) || '';
const empresa = c => c.empresa || 'Embondeiro', resultado = c => c.aberta ? 'A decorrer' : c.resumo.resultado || 'Interrompida', quem = c => c.resumo.quem || c.dados.find(d => /^nome/i.test(d.campo))?.valor || 'Sem nome';
const COR = { 'Informação dada': 'info', 'Sem conversa': 'neutra', Interrompida: 'neutra', 'Desligada pelo cliente': 'neutra', 'A decorrer': 'aviso2', 'Passada a uma pessoa': 'aviso2' }, etiqueta = c => el('span', resultado(c), 'et ' + (COR[resultado(c)] || 'boa'));
const CONSULTA = { codigo_enviado: 'código enviado', respondida: 'estado dito ao cliente', nao_encontrado: 'dados não batem certo', codigo_errado: 'código errado', bloqueada: 'bloqueada, tentativas a mais', sem_telefone: 'cliente sem telemóvel registado', sem_identidade: 'consumidor final, recusada' };
function descarrega(t, nome, tipo) { const a = el('a'), u = URL.createObjectURL(new Blob(['\ufeff' + t], { type: tipo })); a.href = u; a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); }
function texto(c) {
  const q = c.resumo;
  return [`Chamada para ${empresa(c)}, ${quando(c.inicio)}, duração ${mmss(c.duracao)}`, `Cliente: ${quem(c)}${q.tel ? ', ' + q.tel : ''}`, `Resultado: ${resultado(c)}`, ...(q.texto ? [`Resumo: ${q.texto}`] : []), ...c.registos.map(r => `Registo ${r.numero || ''}: ${r.dados.resumo || r.tipo}`), ...c.dados.map(d => `${d.campo}: ${d.valor}`), '', ...c.linhas.map(l => `[${mmss(l.t)}] ${l.quem}: ${l.texto}`)].join('\r\n');
}
function ficha(c) {
  atual = c?.id; for (const b of $('calls').querySelectorAll('button')) b.setAttribute('aria-current', b.dataset.id === atual);
  if (!c) return $('ficha').replaceChildren(el('p', 'Sem chamadas neste período.', 'nada'));
  const q = c.resumo, topo = el('header'), h = el('div'); h.append(el('h2', quem(c)), el('p', `${empresa(c)} · ${quando(c.inicio)} · Duração ${mmss(c.duracao)}`, 'nada')); topo.append(h, etiqueta(c));
  const dl = el('dl'); for (const [a, b] of [['Resultado', resultado(c)], ...(q.tel ? [['Telefone', q.tel]] : []), ...c.registos.map(r => [r.numero ? 'Registo ' + r.numero : 'Registo', r.dados.resumo || r.tipo]), ...c.consultas.map(x => ['Consulta de documento', `${x.numero || x.tipo}: ${CONSULTA[x.resultado] || x.resultado}`]), ...(c.sms ? [['SMS simulado', c.sms]] : []), ...c.dados.map(d => [d.campo, d.valor])]) dl.append(el('dt', a), el('dd', b));
  const res = el('div', null, 'resumo'); res.append(el('span', 'Resumo da chamada'), el('p', q.texto));
  const tr = el('div', null, 'tr'); for (const l of c.linhas) { const p = el('p', null, l.quem === 'Agente' ? 'ag' : ''); p.append(el('i', mmss(l.t)), el('b', l.quem + ': '), l.texto); tr.append(p); }
  const d = el('button', 'Descarregar', 'bt nu'), x = el('button', 'Apagar', 'bt nu'), bt = el('div', null, 'linha'); let certeza = false;
  d.onclick = () => { descarrega(texto(c), `chamada-${c.inicio.slice(0, 16).replace(/\D/g, '')}.txt`, 'text/plain'); };
  x.onclick = async () => { if (!certeza) { certeza = true; x.textContent = 'Apagar mesmo?'; setTimeout(() => { certeza = false; x.textContent = 'Apagar'; }, 3000); return; } try { await equipa('equipaApaga', { id: c.id }); atual = null; carrega(); } catch (f) { $('msg').textContent = f.message; } };
  bt.append(d, ...(DA_EMPRESA ? [] : [x])); $('ficha').replaceChildren(topo, ...(q.texto ? [res] : []), dl, ...(c.linhas.length ? [el('h3', 'Transcrição'), tr] : []), bt);
}
/* as chamadas do período e da empresa escolhidos; "hoje" é o dia de Maputo */
const diaISO = d => new Date(d).toLocaleDateString('en-CA', TZ);
const visiveis = () => { const de = diaISO(Date.now() - (dias - 1) * 864e5); return lista.filter(c => diaISO(c.inicio) >= de && (!qual || c.empresa_id === qual)); };
function conta(l, chave) { const m = new Map(); for (const c of l) { const k = chave(c), v = m.get(k) || { n: 0, s: 0 }; v.n++; v.s += c.duracao; m.set(k, v); } return [...m]; }
function quadro(titulo, primeira, linhas) {
  const q = el('article', null, 'cx tab'), max = Math.max(1, ...linhas.map(l => l[1].n));
  q.append(el('h3', titulo), linhas.length ? tabela([primeira, 'Chamadas', 'Tempo'], linhas.map(([k, v]) => { const n = el('span', null, 'barra'), b = el('i'); b.style.width = Math.round(v.n / max * 72) + 'px'; n.append(b, String(v.n)); return [k, n, mmss(v.s)]; })) : el('p', 'Sem chamadas neste período.', 'nada')); return q;
}
function desenha() {
  const l = visiveis(), med = l.length ? l.reduce((a, c) => a + c.duracao, 0) / l.length : 0;
  for (const b of $('periodo').children) b.setAttribute('aria-pressed', +b.dataset.d === dias);
  cartoes([[l.length, dias === 1 ? 'chamadas hoje' : `chamadas em ${dias} dias`], [l.filter(c => c.registos.length).length, 'com pedido registado', '', 'pri'], [l.filter(c => c.resumo.resultado === 'Passada a uma pessoa').length, 'passadas a uma pessoa'], DA_EMPRESA ? [`${plano.usados} / ${plano.minutos}`, 'minutos do plano este mês', '', 'sec'] : [mmss(med), 'duração média', '', 'sec']]);
  $('calls').replaceChildren(...l.map(c => { const li = el('li'), b = el('button'), l1 = el('span', null, 'l1'), l2 = el('span', null, 'l2'); b.dataset.id = c.id; l1.append(el('b', quem(c)), el('span', quando(c.inicio), 'mono')); l2.append(el('span', empresa(c)), etiqueta(c)); b.append(l1, l2); b.onclick = () => { ficha(c); if (innerWidth < 900) $('ficha').scrollIntoView(); }; li.append(b); return li; }));
  ficha(l.find(c => c.id === atual) || l[0]);
  const ordem = (a, b) => b[1].n - a[1].n;
  $('v-relatorios').replaceChildren(quadro('Por resultado', 'Resultado', conta(l, resultado).sort(ordem)), ...(DA_EMPRESA ? [] : [quadro('Por empresa', 'Empresa', conta(l, empresa).sort(ordem))]), quadro('Por dia', 'Dia', conta(l, c => dia(c.inicio))));
  if (DA_EMPRESA) pedidos();
  $('exporta').disabled = !l.length;
}
const TIPO = { pedido: 'Pedido', visita: 'Visita', retorno: 'Pedido de retorno', marcacao: 'Marcação', avaria: 'Avaria', recado: 'Recado' };
function pedidos() {
  const de = diaISO(Date.now() - (dias - 1) * 864e5), l = lista.flatMap(c => c.registos.filter(r => r.propria && diaISO(r.criado) >= de).map(r => ({ c, ...r }))).sort((a, b) => b.criado.localeCompare(a.criado));
  $('v-pedidos').replaceChildren(l.length ? tabela(['Quando', 'Número', 'Tipo', 'Cliente', 'Pedido', ''], l.map(r => {
    const k = el('div'), b = el('button', 'Ver chamada', 'liga'); k.append(el('b', r.dados.nome || quem(r.c)), el('small', r.dados.telefone || r.c.tel, 'mono'));
    b.onclick = () => { vista('chamadas'); ficha(r.c); $('ficha').scrollIntoView({ block: 'center' }); };
    return [el('span', quando(r.criado), 'mono'), el('span', r.numero || '', 'mono'), TIPO[r.tipo] || r.tipo, k, r.dados.resumo || '', b];
  })) : el('p', 'Sem pedidos neste período.', 'nada'));
}
async function carrega() {
  if (DA_EMPRESA) { const r = await tenta(() => equipa('contaChamadas')); if (!r) return; plano = r; lista = r.chamadas; $('nome').textContent = r.empresa; $('conta').textContent = r.email; mostra(true); return desenha(); }
  const l = await tenta(() => equipa('equipaLista')); if (!l) return; lista = l;
  const nomes = new Map(l.filter(c => c.empresa_id).map(c => [c.empresa_id, empresa(c)])), o = [['', 'Todas as empresas'], ...nomes]; if (qual && !nomes.has(qual)) o.push([qual, 'Empresa sem chamadas']);
  $('qual').replaceChildren(...o.map(([v, n]) => { const x = el('option', n); x.value = v; return x; })); $('qual').value = qual;
  $('conta').textContent = sessao.email || ''; mostra(true); desenha();
}
function limpa() { lista = []; atual = null; $('calls').replaceChildren(); $('ficha').replaceChildren(); $('v-relatorios').replaceChildren(); if (DA_EMPRESA) { plano = null; $('v-pedidos').replaceChildren(); $('nums').replaceChildren(); $('nome').textContent = ''; } }
/* folha para o Excel; um texto dito por quem liga nunca pode virar fórmula */
const celula = v => { v = String(v ?? '').replace(/\s+/g, ' '); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
$('exporta').onclick = () => descarrega([['Data', 'Hora', 'Empresa', 'Cliente', 'Telefone', 'Resultado', 'Duração (s)', 'Registos', 'Resumo'], ...visiveis().map(c => [diaISO(c.inicio), new Date(c.inicio).toLocaleTimeString('pt-PT', { ...TZ, hour: '2-digit', minute: '2-digit' }), empresa(c), quem(c), c.resumo.tel || c.tel, resultado(c), c.duracao, c.registos.map(r => `${r.numero || ''} ${r.dados.resumo || r.tipo}`.trim()).join(' | '), c.resumo.texto || ''])].map(l => l.map(celula).join(';')).join('\r\n'), `chamadas-${diaISO(Date.now())}-${dias}d.csv`, 'text/csv');
for (const b of $('periodo').children) b.onclick = () => { dias = +b.dataset.d; desenha(); };
if (!DA_EMPRESA) $('qual').onchange = () => { qual = $('qual').value; desenha(); };
$('atualiza').onclick = carrega;
const vista = vistas(['chamadas', ...(DA_EMPRESA ? ['pedidos'] : []), 'relatorios'], v => { $('titulo').textContent = { chamadas: 'Chamadas', pedidos: 'Pedidos', relatorios: 'Relatórios' }[v]; });
vista('chamadas');
arranca();
