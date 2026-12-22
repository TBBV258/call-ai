// Chamadas simuladas: faz de Twilio e imita o Gemini. BD=postgres://... (vazia) node --test testes/telefone.test.js
const { test, before, after } = require('node:test'), assert = require('node:assert'), http = require('http'), fs = require('fs'), path = require('path'), { createHash } = require('crypto');
const raiz = path.join(__dirname, '..'), K = 'chave-de-teste-1234567890', B = 'https://x.test/f';
let rapido, fundo2 = [], sql, trata, ia, guiao = [], pedidos = [], fundo = [];
const texto = t => ({ parts: [{ text: t }] }), chama = (name, args) => ({ parts: [{ functionCall: { name, args } }] });
const liga = async (q, form = {}) => { const r = await trata(new Request(`${B}?${q}`, { method: 'POST', body: new URLSearchParams(form) })); return { s: r.status, x: await r.text() }; };
const segue = (r, fala) => liga(r.x.match(/(?:action="|<Redirect[^>]*>)[^"?<]*\?([^"<]*)/)[1].replaceAll('&amp;', '&'), fala ? { SpeechResult: fala } : {});
const abre = async (x = '') => liga(`k=${K}${x}`, { From: '+17370000000', To: '+258840000000', Direction: 'outbound-api' });
const ultima = async () => (await sql`select * from call_ai.chamadas order by inicio desc limit 1`)[0];
before(async () => {
  sql = require('postgres')(process.env.BD, { onnotice() {} });
  await sql.unsafe('create schema if not exists auth; create table if not exists auth.users (id uuid primary key)');
  for (const f of fs.readdirSync(path.join(raiz, 'supabase/migrations')).sort()) await sql.unsafe(fs.readFileSync(path.join(raiz, 'supabase/migrations', f), 'utf8'));
  await sql`insert into call_ai.tel_linha (chave_sha256) values (${createHash('sha256').update(K).digest('hex')})`;
  ia = http.createServer((q, s) => { let b = ''; q.on('data', x => b += x); q.on('end', () => { const g = guiao.shift() ?? { erro: 503 }; pedidos.push(JSON.parse(b)); setTimeout(() => { s.statusCode = g.erro ?? 200; s.end(JSON.stringify({ candidates: [{ content: { role: 'model', ...g } }] })); }, g.espera ?? 0); }); });
  await new Promise(r => ia.listen(0, r));
  const { cria } = await import(path.join(raiz, 'supabase/functions/call-ai-telefone/telefone.js'));
  trata = cria(sql, 'x', { base: B, depois: p => fundo.push(p), api: `http://localhost:${ia.address().port}`, prazo: 1500, abandono: 60000 });
  rapido = cria(sql, 'x', { base: B, depois: p => fundo2.push(p), api: `http://localhost:${ia.address().port}`, prazo: 1500, abandono: 400 });
  // o resumo final usa o endereço verdadeiro da Google: aqui falha logo e sai o resumo sem IA
  const f = globalThis.fetch; globalThis.fetch = (u, o) => String(u).includes('googleapis') ? Promise.reject(new Error('sem rede')) : f(u, o);
});
after(async () => { ia.closeAllConnections(); ia.close(); await sql.end(); });

test('só atende com a chave certa', async () => { for (const k of ['', 'k=errada', 'k=errada-errada-errada-errada']) assert.strictEqual((await liga(k)).s, 403); });
test('pedido completo: pergunta, regista, despede-se e fecha', async () => {
  let r = await abre('&s=distribuidora'); assert.match(r.x, /Embondeiro, fala o assistente virtual/); assert.match(r.x, /language="pt-PT"/); assert.match(r.x, /n=1/);
  guiao = [texto('Para que <b>bairro</b> & rua? *Diga*')]; r = await segue(r, 'quero duas botijas de gás'); assert.match(r.x, /Para que\s+bairro &amp; rua\? Diga/);
  assert.ok(!JSON.stringify(pedidos.at(-1)).includes('captar')); assert.ok(!JSON.stringify(pedidos.at(-1)).includes('NON_BLOCKING'));
  guiao = [chama('registar', { tipo: 'pedido', resumo: '2 botijas de gás', nome: 'Ana' })]; const antes = r; r = await segue(r, 'Malhangalene, Ana'); assert.match(r.x, /registado, com o número \d(, \d)+/);
  const de_novo = await segue(antes, 'Malhangalene, Ana'); assert.strictEqual(de_novo.x, r.x); assert.strictEqual((await sql`select count(*)::int n from call_ai.registos`)[0].n, 1);
  guiao = [chama('terminar_chamada', {})]; r = await segue(r, 'é tudo'); assert.match(r.x, /<Hangup\/>/); await new Promise(r => setTimeout(r, 300));
  const c = await ultima(); assert.ok(c.fim); assert.strictEqual(c.tel, '+258840000000'); assert.strictEqual(c.resumo.resultado, 'Pedido registado'); assert.strictEqual(c.linhas.length, 7);
});
test('data do ano errado volta ao modelo com a data de hoje', async () => {
  const r = await abre(); guiao = [chama('ver_vagas', { data: '2020-01-03' }), texto('Um segundo sentido.')]; await segue(r, 'mesa para sexta');
  assert.match(pedidos.at(-1).contents.at(-1).parts[0].functionResponse.response.erro, /já passou/);
});
test('vagas em duas voltas, e o segundo modelo entra se o primeiro falhar', async () => {
  let r = await abre(); guiao = [chama('ver_vagas', { data: '2099-01-01' }), texto('Tenho às vinte horas.')]; r = await segue(r, 'mesa para sexta'); assert.match(r.x, /vinte horas/);
  assert.strictEqual(pedidos.at(-1).contents.at(-1).parts[0].functionResponse.response.dia, 'quinta-feira');
  guiao = [{ erro: 503 }, texto('Com certeza.')]; r = await segue(r, 'pode ser'); assert.match(r.x, /Com certeza/);
});
test('IA parada: ganha tempo, volta a tentar e só depois pede para repetir', async () => {
  let r = await abre(); guiao = [{ espera: 4000 }, { espera: 4000 }]; const t = Date.now(); r = await segue(r, 'olá'); assert.ok(Date.now() - t < 2000); assert.match(r.x, /Só um momento.*<Redirect/);
  guiao = [texto('Boas!')]; r = await segue(r); assert.match(r.x, /Boas!.*/); assert.strictEqual((await ultima()).linhas.filter(l => l.quem === 'Cliente').length, 1);
  guiao = []; r = await segue(r, 'quero'); r = await segue(r); assert.match(r.x, /Pode repetir/);
  guiao = [texto('Olá!')]; r = await segue(r, 'olá'); assert.match(r.x, /Olá!/); const h = pedidos.at(-1).contents; h.forEach((x, i) => i && assert.notStrictEqual(x.role, h[i - 1].role));
});
test('a chamada pode chegar já com a primeira fala', async () => {
  guiao = [texto('Para quantas pessoas?')]; const r = await liga(`k=${K}`, { SpeechResult: 'quero uma mesa', From: '+258840000000' }); assert.match(r.x, /quantas pessoas.*<\/Gather>/); assert.match(r.x, /n=2/);
  assert.deepStrictEqual((await ultima()).linhas.map(l => l.quem), ['Agente', 'Cliente', 'Agente']);
});
test('estado de uma factura ao telefone, com o código marcado no teclado', async () => {
  const { criaTeste } = await import(path.join(raiz, 'supabase/functions/call-ai/documentos.js')), [{ id }] = await sql`update call_ai.empresas set documentos = 'teste' where setor = 'distribuidora' returning id`; await criaTeste(sql, id, new Date());
  let r = await abre('&s=distribuidora'); guiao = [texto('Qual é o número e o NUIT?')]; r = await segue(r, 'quero saber da minha factura'); assert.match(JSON.stringify(pedidos.at(-1)), /consultar_documento/); assert.match(r.x, /input="dtmf speech"/);
  guiao = [chama('consultar_documento', { tipo: 'FATURA', numero: '12', nuit: '900000121' }), texto('Que código recebeu?')]; r = await segue(r, 'doze, 900000121');
  const cod = (await sql`select sms from call_ai.codigos order by id desc limit 1`)[0].sms.match(/\d{6}/)[0]; assert.ok(!JSON.stringify(pedidos.at(-1)).includes(cod));
  guiao = [chama('confirmar_codigo', { codigo: cod }), texto('Faltam 7.450 meticais.')]; r = await liga(r.x.match(/action="[^"?]*\?([^"]*)/)[1].replaceAll('&amp;', '&'), { Digits: cod }); assert.match(r.x, /7\.450/);
  assert.strictEqual(pedidos.at(-1).contents.at(-1).parts[0].functionResponse.response.em_falta, '7.450 MT');
});
test('silêncio e limite de passos', async () => {
  let r = await abre(); r = await segue(r); r = await segue(r); assert.match(r.x, /<Gather/); r = await segue(r); assert.match(r.x, /<Hangup/);
  r = await abre(); let n = 1; while (/<Gather/.test(r.x)) { guiao = [texto('Sim.')]; r = await segue(r, 'sim'); n++; } assert.ok(n <= 10, 'passos ' + n); assert.match(r.x, /limite/); await new Promise(r => setTimeout(r, 300));
});
test('cliente desliga a meio: fecha com resumo, sem contar a espera, e só depois de a conversa parar', async () => {
  const guarda = trata; trata = rapido;
  let r = await abre(); guiao = [texto('Para quantas pessoas?')]; await new Promise(z => setTimeout(z, 250)); r = await segue(r, 'quero uma mesa');
  await new Promise(z => setTimeout(z, 250)); assert.strictEqual((await ultima()).fim, null);
  await Promise.all(fundo2); const c = await ultima(); assert.strictEqual(c.resumo.resultado, 'Desligada pelo cliente'); assert.match(c.resumo.texto, /nada ficou registado. Disse: "quero uma mesa"/); assert.ok(c.fim - c.inicio < 400, 'duração ' + (c.fim - c.inicio));
  assert.match((await segue(r, 'quatro')).x, /já terminou.*<Hangup/); trata = guarda;
});
