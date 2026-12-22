// Consulta de documentos: certos, inexistentes, de outra empresa e com identidade errada. BD=postgres://... (vazia) node --test testes/documentos.test.js
const { test, before, after } = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const raiz = path.join(__dirname, '..'), F = path.join(raiz, 'supabase/functions/call-ai');
let sql, trata, doc, set, ano, E1, E2, E3;
const agora = () => new Date(Date.now() + 2 * 36e5), adm = '00000000-0000-4000-8000-000000000001';
const p = (acao, x = {}) => trata({ acao, ...x }, 'teste'), adminP = (acao, x) => p(acao, { sessao: 'a.b.c', ...x });
const chamada = async (empresa, setor = 'empresa') => (await sql`insert into call_ai.chamadas (origem, setor, empresa_id, estado) values ('x', ${setor}, ${empresa}, '{}') returning id`)[0].id;
const usa = (id, nome, args) => p('ferramenta', { id, nome, args }), consulta = (id, numero, nuit, tipo = 'FATURA') => usa(id, 'consultar_documento', { tipo, numero, nuit });
const codigo = async id => (await p('smsTeste', { id })).sms?.match(/\d{6}/)[0], confirma = (id, c) => usa(id, 'confirmar_codigo', { codigo: c }), errado = c => c === '111111' ? '222222' : '111111';
const semSegredo = r => assert.doesNotMatch(JSON.stringify(r), /MT|frase|valor|estado"|\d{6}/);
const CEL = '900000121', MBEU = '900000237';
before(async () => {
  sql = require('postgres')(process.env.BD, { onnotice() {} });
  await sql.unsafe('create schema if not exists auth; create table if not exists auth.users (id uuid primary key)');
  for (const f of fs.readdirSync(path.join(raiz, 'supabase/migrations')).sort()) await sql.unsafe(fs.readFileSync(path.join(raiz, 'supabase/migrations', f), 'utf8'));
  await sql`insert into auth.users values (${adm}) on conflict do nothing`; await sql`insert into call_ai.admins (user_id) values (${adm})`;
  trata = (await import(path.join(F, 'logica.js'))).cria(sql, undefined, async t => t === 'a.b.c' ? { id: adm } : null);
  doc = await import(path.join(F, 'documentos.js')); set = await import(path.join(F, 'setores.js'));
  const nova = async nome => (await adminP('empresaGuarda', { nome, telefone: '', responsavel: '', plano: 'Pro', minutos: 100, preco: 0, estado: 'teste', oque: 'loja', factos: 'Aberta das 8 às 17.' })).id;
  [E1, E2, E3] = [await nova('Loja Um'), await nova('Loja Dois'), await nova('Loja Três')];
  for (const id of [E1, E2]) await adminP('empresaDocumentos', { id, ligar: true });
  // na Loja Dois, a fatura 12 é de outro cliente e tem outro valor
  await sql`update call_ai.teste_clientes set nuit = '900000555' where empresa_id = ${E2} and nuit = ${CEL}`; await sql`update call_ai.teste_documentos set total = 77777 where empresa_id = ${E2} and numero like '%00012'`;
  ano = (await sql`select numero from call_ai.teste_documentos where empresa_id = ${E1} and numero like '%FACT%00012'`)[0].numero.match(/\d{4}/)[0];
});
after(async () => { await sql.unsafe('drop schema call_ai cascade'); await sql.end(); });

test('dá o estado certo, só depois do código', async () => {
  const id = await chamada(E1), r = await consulta(id, '12', '900 000 121'); assert.ok(r.codigo_enviado); assert.strictEqual(r.telefone_termina_em, '42'); semSegredo(r);
  const x = await confirma(id, await codigo(id)); assert.strictEqual(x.estado, 'paga em parte'); assert.strictEqual(x.em_falta, '7.450 MT'); assert.match(x.frase, /12\.450 MT.*5\.000 MT e faltam 7\.450 MT/);
  assert.strictEqual((await p('smsTeste', { id })).sms, null);
  // o mesmo cliente não precisa de outro código na mesma chamada
  assert.strictEqual((await consulta(id, 'FACT-' + ano + '-00015', CEL)).estado, 'por pagar'); assert.strictEqual((await consulta(id, '11', CEL)).estado, 'cancelado'); assert.strictEqual((await consulta(id, '7', CEL, 'RECIBO')).estado, 'emitido');
  // mas outro cliente precisa
  semSegredo(await consulta(id, '13', MBEU)); assert.strictEqual((await confirma(id, await codigo(id))).estado, 'paga');
  assert.match((await consulta(id, '14', MBEU)).frase, /8\.640,50 MT.*prazo terminou/); assert.strictEqual((await consulta(id, '31', MBEU, 'VD')).estado, 'pago');
});
test('documento inexistente e NUIT errado têm a mesma resposta, e bloqueiam', async () => {
  const id = await chamada(E1), a = await consulta(id, '999', CEL), b = await consulta(id, '12', MBEU), c = await consulta(id, '12', '900000999'), d = await consulta(id, '12', CEL, 'VD');
  for (const x of [b, c, d]) assert.deepStrictEqual(x, a); assert.match((await consulta(id, '12', CEL)).erro, /demasiadas tentativas/); assert.strictEqual(await codigo(id), undefined);
});
test('cada empresa só vê os seus documentos', async () => {
  const a = await chamada(E1), b = await chamada(E2);
  assert.match((await consulta(a, '12', '900000555')).erro, /não há nenhum/); assert.match((await consulta(b, '12', CEL)).erro, /não há nenhum/);
  assert.match((await usa(a, 'consultar_documento', { tipo: 'FATURA', numero: '12', nuit: '900000555', empresa: E2, empresa_id: E2 })).erro, /não há nenhum/);
  await consulta(b, '12', '900000555'); const c = await codigo(b); assert.match((await confirma(a, c)).erro, /ainda não foi enviado/); assert.strictEqual((await confirma(b, c)).valor, '77.777 MT');
});
test('empresa sem consulta, chamada sem empresa e ferramentas só onde há consulta', async () => {
  assert.match((await consulta(await chamada(E3), '12', CEL)).erro, /não tem consulta/); assert.match((await consulta(await chamada(null, 'propria'), '12', CEL)).erro, /não tem consulta/);
  const nomes = s => set.ferramentas(s)[0].functionDeclarations.map(f => f.name), s = set.SETORES.distribuidora;
  assert.ok(!nomes(s).includes('consultar_documento')); assert.ok(nomes({ ...s, documentos: true }).includes('confirmar_codigo')); assert.doesNotMatch(set.instrucoes(s, agora()), /DOCUMENTOS/); assert.match(set.instrucoes({ ...s, documentos: true }, agora()), /DOCUMENTOS\n/);
});
test('código errado três vezes bloqueia, mesmo com o certo e em paralelo', async () => {
  const id = await chamada(E1); await consulta(id, '12', CEL); const c = await codigo(id);
  assert.match((await confirma(id, '12')).erro, /6 algarismos/);
  const r = await Promise.all(Array.from({ length: 6 }, () => confirma(id, errado(c)))); r.forEach(semSegredo); assert.strictEqual(r.filter(x => /^código errado/.test(x.erro)).length, 3);
  assert.match((await confirma(id, c)).erro, /bloqueado/);
});
test('código fora do prazo, e limite de códigos por chamada', async () => {
  const id = await chamada(E1); await consulta(id, '12', CEL); const c = await codigo(id);
  assert.ok((await consulta(id, '15', CEL)).codigo_enviado); assert.strictEqual(await codigo(id), c);
  await sql`update call_ai.codigos set expira = now() - interval '1 second' where chamada = ${id}`; assert.match((await confirma(id, c)).erro, /prazo/);
  for (let i = 0; i < 2; i++) { assert.ok((await consulta(id, '12', CEL)).codigo_enviado); await sql`update call_ai.codigos set expira = now() - interval '1 second' where chamada = ${id}`; }
  assert.match((await consulta(id, '12', CEL)).erro, /demasiados códigos/);
});
test('limite de códigos por cliente, entre chamadas', async () => {
  await sql`insert into call_ai.codigos (chamada, empresa_id, nuit, pedido, codigo_sha256, expira) select ${await chamada(E2)}, ${E2}, ${MBEU}, '{}', 'x', now() from generate_series(1, 10)`;
  assert.match((await consulta(await chamada(E2), '13', MBEU)).erro, /demasiados códigos/);
});
test('sem telemóvel registado, consumidor final, rascunho e número ambíguo', async () => {
  const id = await chamada(E1); assert.match((await consulta(id, '16', '900000344')).erro, /não tem o telemóvel/); assert.match((await consulta(id, '12', '999999999')).erro, /consumidor final/);
  await sql`update call_ai.teste_documentos set estado = 'draft' where empresa_id = ${E1} and numero like '%00015'`; assert.match((await consulta(id, '15', CEL)).erro, /não há nenhum/);
  await sql`insert into call_ai.teste_documentos (empresa_id, cliente_id, tipo, numero, emissao, total, estado) select empresa_id, cliente_id, tipo, 'B/FACT-2020-00012', '2020-01-01', 10, 'pending' from call_ai.teste_documentos where empresa_id = ${E1} and numero like 'A/FACT%00012'`;
  await consulta(id, '12', CEL); assert.match((await confirma(id, await codigo(id))).erro, /mais do que um/); assert.strictEqual((await consulta(id, 'B/FACT-2020-12', CEL)).valor, '10 MT');
});
test('formas de dizer o número', () => {
  for (const [t, seq, a, s] of [['A/FACT-2026-00012', 12, '2026', 'A'], ['fact 2026 12', 12, '2026', null], ['202600012', 12, '2026', null], ['0012', 12, null, null], ['2026', 2026, null, null]]) assert.deepStrictEqual(doc.partes(t), { seq, ano: a, serie: s });
  assert.strictEqual(doc.partes('doze'), null); assert.strictEqual(doc.partes(undefined), null);
});
test('pedido de retorno sem duplicados', async () => {
  const r = (id, resumo, telefone = '84 555 0142', x = {}) => usa(id, 'registar', { tipo: 'recado', resumo, nome: 'Ana', telefone, ...x }), a = await chamada(E1), b = await chamada(E1);
  const [x, y] = await Promise.all([r(a, 'Ligar sobre a factura'), r(a, 'ligar sobre a factura.')]); assert.strictEqual(x.numero, y.numero);
  const z = await r(b, 'Quer orçamento', '+258845550142'); assert.strictEqual(z.numero, x.numero); assert.match(z.resumo, /factura \| Depois: Quer orçamento/);
  assert.notStrictEqual((await r(b, 'Quer orçamento', '86 555 0118')).numero, x.numero); assert.notStrictEqual((await r(await chamada(E2), 'Ligar', '84 555 0142')).numero, x.numero);
  const l = await adminP('equipaLista'); assert.ok(l.find(c => c.id === b).registos.some(k => k.numero === x.numero));
  await p('fechar', { id: b, linhas: [{ quem: 'Cliente', texto: 'olá', t: 1 }], dados: [] }); assert.strictEqual((await sql`select resumo from call_ai.chamadas where id = ${b}`)[0].resumo.resultado, 'Recado anotado');
});
test('gestão: só a equipa liga e desliga; a chamada fica com o rasto, sem NUIT', async () => {
  await assert.rejects(p('empresaDocumentos', { id: E1, ligar: false }), e => e.estado === 401); await assert.rejects(p('smsTeste', { id: 'x' }), e => e.estado === 400);
  assert.strictEqual((await adminP('empresaDocumentos', { id: E1 })).documentos, 'teste');
  const id = await chamada(E1); await consulta(id, '13', MBEU); const c = (await adminP('equipaLista')).find(x => x.id === id); assert.match(c.sms, /\d{6}/); assert.strictEqual(c.consultas[0].resultado, 'codigo_enviado'); assert.ok(!JSON.stringify(c.consultas).includes(MBEU));
  assert.deepStrictEqual(await adminP('empresaDocumentos', { id: E1, ligar: false }), { documentos: null, lista: [] }); assert.match((await confirma(id, '123456')).erro, /não tem consulta/); assert.strictEqual(await codigo(id), undefined);
});
