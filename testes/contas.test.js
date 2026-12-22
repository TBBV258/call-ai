// Acesso de cada empresa: entrada, convites e separação dos dados. BD=postgres://... (vazia) node --test testes/contas.test.js
const { test, before, after } = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const raiz = path.join(__dirname, '..'), F = path.join(raiz, 'supabase/functions/call-ai');
let sql, trata, A, B, sA, sB, cA, cB, cSem;
const adm = '00000000-0000-4000-8000-000000000001', SENHA = 'uma senha comprida', EMAIL_A = 'ana@um.example', EMAIL_B = 'beto@dois.example';
const p = (acao, x = {}, ip = 'teste') => trata({ acao, ...x }, ip), adminP = (acao, x) => p(acao, { sessao: 'a.b.c', ...x });
const recusa = (f, estado) => assert.rejects(f, e => e.estado === estado);
const ativa = async (empresa, email) => { const { convite } = await adminP('acessoCria', { empresa, email }); return (await p('contaAtiva', { convite, senha: SENHA })).sessao; };
const chamada = async (empresa, marca) => {
  const [c] = await sql`insert into call_ai.chamadas (origem, setor, empresa, empresa_id, estado, linhas, resumo, tel) values ('x', 'empresa', ${marca}, ${empresa}, '{}', ${sql.json([{ quem: 'Cliente', texto: 'segredo ' + marca, t: 0 }])}, ${sql.json({ quem: marca })}, ${marca}) returning id`;
  await sql`insert into call_ai.registos (chamada, tipo, numero, dados) values (${c.id}, 'pedido', ${'N-' + marca}, ${sql.json({ nome: marca, resumo: 'pedido de ' + marca })})`;
  if (empresa) await sql`insert into call_ai.consultas (chamada, empresa_id, numero, resultado) values (${c.id}, ${empresa}, ${'D-' + marca}, 'respondida')`;
  return c.id;
};
before(async () => {
  sql = require('postgres')(process.env.BD, { onnotice() {} });
  await sql.unsafe('create schema if not exists auth; create table if not exists auth.users (id uuid primary key)');
  for (const f of fs.readdirSync(path.join(raiz, 'supabase/migrations')).sort()) await sql.unsafe(fs.readFileSync(path.join(raiz, 'supabase/migrations', f), 'utf8'));
  await sql`insert into auth.users values (${adm}) on conflict do nothing`; await sql`insert into call_ai.admins (user_id) values (${adm})`;
  trata = (await import(path.join(F, 'logica.js'))).cria(sql, undefined, async t => t === 'a.b.c' ? { id: adm } : null);
  const nova = async nome => (await adminP('empresaGuarda', { nome, plano: 'Pro', minutos: 100, preco: 0, estado: 'teste', oque: 'loja', factos: 'Aberta das 8 às 17.' })).id;
  [A, B] = [await nova('Loja Um'), await nova('Loja Dois')];
  [cA, cB, cSem] = [await chamada(A, 'AAA'), await chamada(B, 'BBB'), await chamada(null, 'SEM')];
  [sA, sB] = [await ativa(A, EMAIL_A), await ativa(B, EMAIL_B)];
});
after(async () => { await sql.unsafe('drop schema call_ai cascade'); await sql.end(); });

test('cada empresa vê só as suas chamadas, pedidos e consultas', async () => {
  const a = await p('contaChamadas', { sessao: sA }), b = await p('contaChamadas', { sessao: sB });
  assert.strictEqual(a.empresa, 'Loja Um'); assert.deepStrictEqual(a.chamadas.map(c => c.id), [cA]); assert.strictEqual(a.chamadas[0].registos[0].numero, 'N-AAA'); assert.strictEqual(a.chamadas[0].consultas[0].numero, 'D-AAA');
  assert.deepStrictEqual(b.chamadas.map(c => c.id), [cB]);
  assert.doesNotMatch(JSON.stringify(a), /BBB|SEM|Loja Dois/); assert.doesNotMatch(JSON.stringify(b), /AAA|SEM|Loja Um/);
});
test('pedir outra empresa pelo corpo do pedido não muda nada', async () => {
  const x = await p('contaChamadas', { sessao: sA, empresa: B, empresa_id: B, id: cB, e: B, conta_id: B, email: EMAIL_B }); assert.deepStrictEqual(x.chamadas.map(c => c.id), [cA]);
});
test('um registo que aponte para a chamada de outra empresa não aparece', async () => {
  const [r] = await sql`insert into call_ai.registos (chamada, tipo, numero, dados) values (${cB}, 'recado', 'CRUZADO', ${sql.json({ resumo: 'x', chamadas: [cA] })}) returning id`;
  assert.doesNotMatch(JSON.stringify(await p('contaChamadas', { sessao: sA })), /CRUZADO/); await sql`delete from call_ai.registos where id = ${r.id}`;
});
test('a conta de uma empresa não abre nada da equipa nem do SuperAdmin', async () => {
  for (const [acao, x] of [['equipaLista'], ['equipaApaga', { id: cB }], ['empresasLista'], ['empresaGuarda', { id: B }], ['empresaEstado', { id: B, estado: 'suspensa' }], ['empresaDocumentos', { id: B }], ['acessosLista', { empresa: B }], ['acessoCria', { empresa: B, email: 'x@y.example' }], ['acessoLink', { id: B }], ['acessoApaga', { id: B }]])
    await recusa(p(acao, { ...x, sessao: sA }), 401);
  assert.strictEqual((await adminP('equipaLista')).length, 3);
});
test('sem sessão válida não há dados', async () => {
  for (const s of [undefined, null, '', 'x', 'a.b.c', 'A'.repeat(43), sA + 'x', { a: 1 }, [sA, sB]]) await recusa(p('contaChamadas', { sessao: s }), 401);
  const t = (await p('contaEntra', { email: EMAIL_A, senha: SENHA })).sessao; await p('contaChamadas', { sessao: t });
  await sql`update call_ai.sessoes set expira = now() - interval '1 second' where conta_id = (select id from call_ai.contas where email = ${EMAIL_A}) and token_sha256 not in (select token_sha256 from call_ai.sessoes order by expira limit 1)`;
  await recusa(p('contaChamadas', { sessao: t }), 401);
  const u = (await p('contaEntra', { email: ' ANA@um.example ', senha: SENHA })).sessao; await p('contaSai', { sessao: u }); await recusa(p('contaChamadas', { sessao: u }), 401);
});
test('nada secreto fica legível na base de dados', async () => {
  const { convite } = await adminP('acessoCria', { empresa: A, email: 'c@um.example' }), t = JSON.stringify([await sql`select * from call_ai.contas`, await sql`select * from call_ai.sessoes`]);
  for (const s of [SENHA, sA, sB, convite]) assert.ok(!t.includes(s)); assert.doesNotMatch(JSON.stringify(await adminP('acessosLista', { empresa: A })), /pbkdf2|sha256/);
});
test('convite: uma vez só, com prazo, e não muda de empresa', async () => {
  const { convite } = await adminP('acessoCria', { empresa: A, email: 'd@um.example' });
  assert.deepStrictEqual(await p('contaConvite', { convite }), { email: 'd@um.example', empresa: 'Loja Um' });
  await recusa(p('contaEntra', { email: 'd@um.example', senha: '' }), 401); await recusa(p('contaAtiva', { convite, senha: 'curta' }), 400);
  const r = await Promise.allSettled([1, 2, 3].map(() => p('contaAtiva', { convite, senha: SENHA, empresa: B }))); assert.strictEqual(r.filter(x => x.status === 'fulfilled').length, 1);
  assert.strictEqual((await p('contaChamadas', { sessao: r.find(x => x.value).value.sessao })).empresa, 'Loja Um'); await recusa(p('contaConvite', { convite }), 404);
  await recusa(adminP('acessoCria', { empresa: B, email: 'D@um.example' }), 409);
  const velho = (await adminP('acessoCria', { empresa: A, email: 'e@um.example' })).convite; await sql`update call_ai.contas set convite_expira = now() - interval '1 second' where email = 'e@um.example'`; await recusa(p('contaAtiva', { convite: velho, senha: SENHA }), 404);
});
test('link novo troca a palavra-passe e fecha as sessões; remover o acesso também', async () => {
  const s = await ativa(A, 'f@um.example'), [c] = (await adminP('acessosLista', { empresa: A })).filter(x => x.email === 'f@um.example'), { convite } = await adminP('acessoLink', { id: c.id });
  await p('contaChamadas', { sessao: s }); const n = (await p('contaAtiva', { convite, senha: 'outra senha comprida' })).sessao;
  await recusa(p('contaChamadas', { sessao: s }), 401); await recusa(p('contaEntra', { email: 'f@um.example', senha: SENHA }, 'f'), 401);
  assert.ok((await adminP('acessoApaga', { id: c.id })).ok); await recusa(p('contaChamadas', { sessao: n }), 401); await recusa(p('contaEntra', { email: 'f@um.example', senha: 'outra senha comprida' }, 'f'), 401);
});
test('trava quem tenta adivinhar, mesmo em paralelo, sem travar as outras contas', async () => {
  const r = await Promise.allSettled(Array.from({ length: 14 }, (_, i) => p('contaEntra', { email: EMAIL_B, senha: 'errada ' + i }, 'mau'))), n = e => r.filter(x => x.reason?.estado === e).length;
  assert.strictEqual(n(401) + n(429), 14); assert.ok(n(401) <= 8 && n(429) >= 6);
  await recusa(p('contaEntra', { email: EMAIL_B, senha: SENHA }, 'mau'), 429); assert.ok((await p('contaEntra', { email: EMAIL_A, senha: SENHA }, 'bom')).sessao);
  assert.strictEqual((await p('contaChamadas', { sessao: sB })).empresa, 'Loja Dois');
});
