// API=http://localhost:8092 SESSAO=<token de um admin> node --test testes/api.test.js
const { test } = require('node:test'), assert = require('node:assert');
const API = process.env.API || 'http://localhost:8092', COD = process.env.SESSAO || 'a.admin.x';
const p = async (acao, x = {}, h = {}) => { const r = await fetch(API, { method: 'POST', body: JSON.stringify({ acao, ...x }), headers: h }); return { s: r.status, h: r.headers, ...(await r.json()) }; };
const CEL = '+258 84 555 0142';
test('pedido completo, com número único e registo para a equipa', async () => {
  const a = await p('iniciar', { tel: CEL }); assert.match(a.diz, /Celeste/);
  const d = t => p('dizer', { id: a.id, texto: t });
  assert.match((await d('quero duas botijas de gás')).diz, /Malhangalene/);
  assert.match((await d('sim')).diz, /2\.300 MT/);
  const r = await d('sim, confirmo'); const n = r.diz.match(/número (\d+)/)[1]; assert.ok(r.dados.pedidos[0].d.startsWith(n));
  const f = await d('não, é tudo'); assert.strictEqual(f.fim, 'Resolvida'); assert.match(f.resumo.feito[0], new RegExp('Pedido ' + n));
  assert.strictEqual((await d('olá')).s, 409);
  const r2 = await fetch(API, { method: 'POST', body: JSON.stringify({ acao: 'equipaLista', sessao: COD }) }), l = await r2.json();
  const c = l.find(x => x.id === a.id); assert.ok(c.linhas.length >= 9); assert.match(c.resumo.feito[0], new RegExp('Pedido ' + n));
  assert.ok((await p('equipaApaga', { sessao: COD, id: a.id })).ok);
});
test('saldo exige o código, e a memória passa entre pedidos', async () => {
  const a = await p('iniciar', { tel: CEL }), q = await p('dizer', { id: a.id, texto: 'quanto devo?' });
  assert.doesNotMatch(q.diz, /12\.450/); const c = q.sms[0].match(/\d{4}/)[0];
  assert.doesNotMatch((await p('dizer', { id: a.id, texto: c === '1111' ? '2222' : '1111' })).diz, /12\.450/);
  assert.match((await p('dizer', { id: a.id, texto: c })).diz, /12\.450 MT/);
  assert.ok((await p('desligar', { id: a.id })).resumo.resultado); await p('equipaApaga', { sessao: COD, id: a.id });
});
test('visita marcada e dois turnos ao mesmo tempo', async () => {
  const a = await p('iniciar', { tel: '+258 87 555 0177' });
  const [x, y] = await Promise.all([p('dizer', { id: a.id, texto: 'quero marcar uma revisão' }), p('dizer', { id: a.id, texto: 'quero marcar uma revisão' })]);
  assert.strictEqual(x.s, 200); assert.strictEqual(y.s, 200); await p('desligar', { id: a.id }); await p('equipaApaga', { sessao: COD, id: a.id });
});
test('recusas', async () => {
  assert.strictEqual((await p('equipaLista', { sessao: 'errado' })).s, 401);
  assert.strictEqual((await p('equipaLista')).s, 401);
  if (!process.env.SESSAO) assert.strictEqual((await p('equipaLista', { sessao: 'a.outro.x' })).s, 403);
  assert.strictEqual((await p('constructor')).s, 400);
  assert.strictEqual((await p('dizer', { id: "1' or 1=1", texto: 'x' })).s, 400);
  assert.strictEqual((await p('dados', {}, { origin: 'https://mau.example' })).s, 403);
  assert.strictEqual((await p('dados', {}, { origin: 'https://tbbv258.github.io' })).h.get('access-control-allow-origin'), 'https://tbbv258.github.io');
});
test('empresas: criar, suspender, limite de minutos e acesso', { skip: !!process.env.SESSAO }, async () => {
  assert.strictEqual((await p('empresasLista')).s, 401);
  assert.strictEqual((await p('empresaGuarda', { sessao: 'a.outro.x' })).s, 403);
  const e = { sessao: COD, nome: 'Papelaria Teste', telefone: '', responsavel: '', plano: 'Pro', minutos: 1000, preco: 6500, estado: 'ativa', oque: 'papelaria', factos: 'Aberta das 8 às 17. Fotocópias a 3 MT.' };
  assert.strictEqual((await p('empresaGuarda', { ...e, factos: '' })).s, 400);
  assert.strictEqual((await p('empresaGuarda', { ...e, preco: 'x' })).s, 400);
  const { id } = await p('empresaGuarda', e); assert.ok(id);
  const pub = await p('empresaPublica', { id }); assert.strictEqual(pub.nome, e.nome); assert.ok(!('factos' in pub) && !('preco' in pub));
  assert.ok((await p('empresaGuarda', { ...e, id, preco: 7000 })).id);
  const l = await p('empresasLista', { sessao: COD }); assert.strictEqual(l.empresas.find(x => x.id === id).preco, 7000);
  assert.ok((await p('empresaEstado', { sessao: COD, id, estado: 'suspensa' })).ok);
  assert.strictEqual((await p('empresaPublica', { id })).s, 404);
  assert.strictEqual((await p('abrir', { setor: 'empresa', id })).s, 403);
  assert.strictEqual((await p('abrir', { setor: 'empresa', id: 'x' })).s, 400);
});
