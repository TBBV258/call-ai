// Chamada simulada de ponta a ponta: um "telemóvel" e a página da linha, ambos em Chrome, com a Meta e a Google imitadas.
// Precisa de uma base de dados de teste VAZIA: BD=postgres://... node --test testes/whatsapp.test.js  (pacotes: postgres, playwright)
const { test, before, after } = require('node:test'), assert = require('node:assert'), http = require('http'), fs = require('fs'), path = require('path'), { createHmac } = require('crypto');
const raiz = path.join(__dirname, '..'), SEG = 'segredo-de-teste', NUM = '1112223334445', CONTA = '9998887776665';
let sql, srv, meta, nav, url, feitos = [], recusa = null, fecharam = [];
const junta = q => new Promise(r => { const b = []; q.on('data', x => b.push(x)); q.on('end', () => r(Buffer.concat(b))); });
const envia = (x, seg = SEG) => { const b = JSON.stringify(x); return fetch(url + '/fn/call-ai-whatsapp', { method: 'POST', body: b, headers: { 'x-hub-signature-256': 'sha256=' + createHmac('sha256', seg).update(b).digest('hex') } }); };
const aviso = (c, num = NUM) => ({ object: 'whatsapp_business_account', entry: [{ id: CONTA, changes: [{ field: 'calls', value: { messaging_product: 'whatsapp', metadata: { phone_number_id: num }, contacts: [{ profile: { name: 'Cliente Teste' }, wa_id: '258840000000' }], calls: [{ from: '258840000000', to: '15550000000', direction: 'USER_INITIATED', timestamp: '1', ...c }] } }] }] });
const pede = async (acao, x = {}) => { const r = await fetch(url + '/fn/call-ai-whatsapp', { method: 'POST', body: JSON.stringify({ acao, sessao: 'admin', ...x }) }); return { s: r.status, ...(await r.json()) }; };

before(async () => {
  sql = require('postgres')(process.env.BD, { onnotice() {} });
  await sql.unsafe('create schema call_ai; create table call_ai.admins (user_id uuid primary key)');
  await sql.unsafe(fs.readFileSync(path.join(raiz, 'supabase/migrations/20261222093000_call_ai_whatsapp.sql'), 'utf8'));
  await sql`insert into call_ai.admins values ('00000000-0000-0000-0000-000000000001')`;
  meta = http.createServer(async (q, s) => { const c = JSON.parse(await junta(q) || '{}'); feitos.push({ u: q.url, ...c }); s.setHeader('content-type', 'application/json'); if (recusa) { s.statusCode = 400; return s.end(JSON.stringify({ error: recusa })); } s.end('{"success":true}'); });
  await new Promise(r => meta.listen(0, r));
  const d = path.join(raiz, 'supabase/functions/call-ai-whatsapp/');
  const { cria } = await import(d + 'linha.js'), { servico } = await import(d + 'servico.js');
  const uid = { admin: '00000000-0000-0000-0000-000000000001', outro: '00000000-0000-0000-0000-000000000002' };
  const trata = servico(cria(sql, { token: 'x', segredo: SEG, graph: `http://localhost:${meta.address().port}` }, async t => uid[t] ? { id: uid[t] } : null));
  srv = http.createServer(async (q, s) => {
    const b = await junta(q), u = new URL(q.url, url);
    if (u.pathname === '/fn/call-ai-whatsapp') { const h = { ...q.headers }; delete h.origin; const r = await trata(new Request(u, { method: q.method, headers: h, ...(b.length && { body: b }) })); s.writeHead(r.status, Object.fromEntries(r.headers)); return s.end(await r.text()); }
    if (u.pathname === '/fn/call-ai') { const x = JSON.parse(b); if (x.acao === 'fechar') fecharam.push(x); return s.end(JSON.stringify(x.acao === 'abrir' ? { id: 'r1', passe: 'p', modelo: 'm', minutos: 8 } : { ok: true, resumo: {} })); }
    const f = path.join(raiz, 'site', path.basename(u.pathname)); if (!fs.existsSync(f) || u.pathname === '/') { s.writeHead(200, { 'content-type': 'text/html' }); return s.end('<!DOCTYPE html>'); }
    s.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript' }[path.extname(f)] || 'text/plain' }); s.end(u.pathname === '/config.js' ? fs.readFileSync(f, 'utf8') + `;CALL_AI.api='${url}/fn/call-ai';` : fs.readFileSync(f));
  });
  await new Promise(r => srv.listen(0, r)); url = `http://localhost:${srv.address().port}`;
  nav = await require('playwright').chromium.launch({ ...(process.env.CHROME && { executablePath: process.env.CHROME }), args: ['--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
});
after(async () => { await nav?.close(); srv?.closeAllConnections(); srv?.close(); meta?.closeAllConnections(); meta?.close(); await sql.unsafe('drop schema call_ai cascade'); await sql.end(); });

test('confirmação, assinatura e acesso', async () => {
  const v = (await pede('estado')).verificacao, g = t => fetch(`${url}/fn/call-ai-whatsapp?hub.mode=subscribe&hub.challenge=123&hub.verify_token=${t}`);
  assert.strictEqual(await (await g(v)).text(), '123'); assert.strictEqual((await g('errado')).status, 403);
  assert.strictEqual((await envia(aviso({ id: 'x', event: 'connect', session: { sdp_type: 'offer', sdp: 'v=0' } }), 'outro')).status, 401);
  assert.strictEqual((await pede('espera', { sessao: 'nada' })).s, 401); assert.strictEqual((await pede('espera', { sessao: 'outro' })).s, 403);
});
test('ativar, erros da Meta, número alheio e chamada entregue uma só vez', async () => {
  recusa = { code: 190, message: 'expired' }; assert.match((await pede('ativar', { numero: NUM, conta: CONTA })).erro, /token/); recusa = null;
  assert.strictEqual((await pede('estado')).linha, null);
  feitos = []; assert.ok((await pede('ativar', { numero: NUM, conta: CONTA })).ok);
  assert.deepStrictEqual(feitos.map(f => f.u), [`/${CONTA}/subscribed_apps`, `/${NUM}/settings`]); assert.strictEqual(feitos[1].calling.status, 'ENABLED');
  const con = id => ({ id, event: 'connect', session: { sdp_type: 'offer', sdp: 'v=0' } });
  await envia(aviso(con('alheia'), '777')); assert.strictEqual((await pede('espera')).chamada, null);
  await envia(aviso(con('a'))); await envia(aviso(con('a')));
  const [x, y] = await Promise.all([pede('espera'), pede('espera')]); assert.strictEqual([x, y].filter(z => z.chamada).length, 1);
  await envia(aviso({ id: 'a', event: 'terminate', status: 'COMPLETED' })); assert.strictEqual((await pede('atender', { id: 'a', sdp: 'v=0' })).s, 409);
  await envia(aviso({ id: 'b', event: 'terminate' })); await envia(aviso(con('b'))); assert.strictEqual((await pede('espera')).chamada, null);
});
test('chamada completa, com som nos dois sentidos', { timeout: 60000 }, async () => {
  const c = await nav.newContext(), linha = await c.newPage(), tel = await c.newPage(), erros = []; linha.on('pageerror', e => erros.push(e.message));
  let blocos = 0, altos = 0, saudou = false, ws;
  await linha.routeWebSocket(/generativelanguage/, w => { ws = w; w.onMessage(m => {
    const x = JSON.parse(m);
    if (x.setup) w.send('{"setupComplete":{}}');
    if (x.realtimeInput?.text) { saudou = true; const n = 24000 * 3, b = Buffer.alloc(n * 2); for (let i = 0; i < n; i++) b.writeInt16LE(Math.sin(i / 24000 * 2 * Math.PI * 440) * 12000, i * 2); w.send(JSON.stringify({ serverContent: { outputTranscription: { text: 'Bom dia, Restaurante Mafurra.' }, modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: b.toString('base64') } }] } } })); }
    if (x.realtimeInput?.audio) { blocos++; const b = Buffer.from(x.realtimeInput.audio.data, 'base64'); let p = 0; for (let i = 0; i < b.length; i += 2) p = Math.max(p, Math.abs(b.readInt16LE(i))); if (p > 1500) altos++; }
  }); });
  await linha.addInitScript(() => sessionStorage.setItem('sessao', JSON.stringify({ t: 'admin', r: 'r', ate: Date.now() + 1e7 })));
  await linha.goto(url + '/whatsapp.html'); await linha.click('#abrir'); await linha.waitForFunction(() => /espera/.test(document.getElementById('estado').textContent));
  await tel.goto(url + '/');
  const oferta = await tel.evaluate(async () => {
    const ctx = window.ctx = new AudioContext(), o = ctx.createOscillator(), d = ctx.createMediaStreamDestination(); o.frequency.value = 300; o.connect(d); o.start();
    const pc = window.pc = new RTCPeerConnection(); pc.addTrack(d.stream.getTracks()[0], d.stream);
    pc.ontrack = e => { const s = new MediaStream([e.track]), a = window.a = new Audio(); a.muted = true; a.srcObject = s; a.play(); const n = window.an = ctx.createAnalyser(); ctx.createMediaStreamSource(s).connect(n); window.pico = 0; setInterval(() => { const b = new Float32Array(n.fftSize); n.getFloatTimeDomainData(b); window.pico = Math.max(window.pico, ...b); }, 50); };
    await pc.setLocalDescription(await pc.createOffer()); await new Promise(r => setTimeout(r, 1000)); // chega para os endereços locais
    return pc.localDescription.sdp;
  });
  feitos = []; await envia(aviso({ id: 'wacid.1', event: 'connect', session: { sdp_type: 'offer', sdp: oferta } }));
  const ate = async f => { for (let i = 0; i < 80; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 100)); } throw new Error('demorou demasiado: ' + f + ' | ' + await linha.textContent('main')); };
  await ate(() => feitos.length); assert.strictEqual(feitos[0].action, 'pre_accept'); assert.match(feitos[0].session.sdp, /a=setup:active/); assert.match(feitos[0].session.sdp, /opus/); assert.match(feitos[0].session.sdp, /a=candidate/);
  assert.strictEqual(saudou, false);
  await tel.evaluate(s => window.pc.setRemoteDescription({ type: 'answer', sdp: s }), feitos[0].session.sdp);
  await ate(() => feitos[1]); assert.strictEqual(feitos[1].action, 'accept'); assert.strictEqual(feitos[1].session.sdp, feitos[0].session.sdp);
  await ate(() => saudou); await ate(() => altos > 10); await ate(() => tel.evaluate(() => window.pico > 0.1));
  assert.match(await linha.textContent('#conversa'), /Agente: Bom dia/);
  // o agente despede-se e desliga
  ws.send(JSON.stringify({ toolCall: { functionCalls: [{ id: '1', name: 'terminar_chamada', args: {} }] } }));
  await ate(() => feitos[2]); assert.strictEqual(feitos[2].action, 'terminate'); await ate(() => fecharam.length); assert.strictEqual(fecharam[0].id, 'r1'); assert.strictEqual(fecharam[0].linhas.length, 1);
  await ate(async () => /outra/.test(await linha.textContent('#estado'))); assert.deepStrictEqual(erros, []);
});
