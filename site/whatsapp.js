/* Atende chamadas do WhatsApp: o som vai do telemóvel para este navegador por WebRTC, e daqui para a voz com IA. */
const $ = i => document.getElementById(i), espera = ms => new Promise(r => setTimeout(r, ms));
const API_WA = CALL_AI.api.replace(/call-ai$/, 'call-ai-whatsapp');
const erro = t => { $('erro').textContent = t || ''; }, estado = t => { $('estado').textContent = t; };
const mostra = q => { for (const i of ['entrar', 'segredos', 'config', 'linha']) $(i).hidden = i !== q; };

/* ---- sessão, a mesma da área da equipa ---- */
let sessao = JSON.parse(sessionStorage.getItem('sessao') || 'null');
async function auth(tipo, corpo) {
  const r = await fetch(`${CALL_AI.auth}/token?grant_type=${tipo}`, { method: 'POST', headers: { apikey: CALL_AI.chave, 'content-type': 'application/json' }, body: JSON.stringify(corpo) }).catch(() => { throw new Error('Sem ligação ao servidor.'); });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(tipo === 'password' ? 'Email ou palavra-passe errados.' : 'A sessão expirou. Entre de novo.'), { estado: 401 });
  sessao = { t: d.access_token, r: d.refresh_token, ate: Date.now() + (d.expires_in - 60) * 1000, email: d.user?.email }; sessionStorage.setItem('sessao', JSON.stringify(sessao));
}
let renova = null;
async function wa(acao, x) {
  if (Date.now() > sessao.ate) await (renova ??= auth('refresh_token', { refresh_token: sessao.r }).finally(() => { renova = null; }));
  const r = await fetch(API_WA, { method: 'POST', body: JSON.stringify({ acao, sessao: sessao.t, ...x }) }).catch(() => { throw new Error('Sem ligação ao servidor.'); });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.erro || 'O servidor não respondeu.'), { estado: r.status });
  return d;
}
async function comeca() {
  erro(); if (!sessao) return mostra('entrar');
  try {
    const e = await wa('estado');
    if (!e.token || !e.segredo) return mostra('segredos');
    $('url').textContent = API_WA; $('verifica').textContent = e.verificacao;
    if (e.linha) { $('numero').value = e.linha.numero_id; $('conta').value = e.linha.conta_id; }
    mostra(e.linha ? 'linha' : 'config');
  } catch (f) { if ([401, 403].includes(f.estado)) { sessao = null; sessionStorage.removeItem('sessao'); mostra('entrar'); } erro(f.message); }
}
$('entrar').onsubmit = async e => { e.preventDefault(); erro(); try { await auth('password', { email: $('email').value.trim(), password: $('senha').value }); $('senha').value = ''; await comeca(); } catch (f) { erro(f.message); } };
$('config').onsubmit = async e => { e.preventDefault(); erro(); const b = $('config').querySelector('button'); b.disabled = true; try { await wa('ativar', { numero: $('numero').value.trim(), conta: $('conta').value.trim() }); await comeca(); } catch (f) { erro(f.message); } b.disabled = false; };
$('mudar').onclick = () => { fecha(); mostra('config'); };

/* ---- linha ---- */
let ctx = null, aberta = false, atual = null, relogio = null, ocupada = false, ecra = null;
$('abrir').onclick = () => aberta ? fecha() : abre();
async function abre() {
  erro(); aberta = true; $('abrir').textContent = 'Fechar a linha'; $('setor').disabled = true;
  ctx = new AudioContext(); await ctx.resume(); await ctx.audioWorklet.addModule('captura.js');
  ecra = await navigator.wakeLock?.request('screen').catch(() => null);
  // o relógio corre num worker, que o navegador não abranda quando a página fica por trás
  relogio = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 1000)'], { type: 'text/javascript' })));
  relogio.onmessage = passo; estado('À espera de chamadas');
}
function fecha() {
  if (!aberta) return; aberta = false; relogio?.terminate(); atual?.desliga(); ecra?.release().catch(() => {});
  const c = ctx; setTimeout(() => c?.close().catch(() => {}), 500);
  $('abrir').textContent = 'Abrir a linha'; $('setor').disabled = false; estado('Linha fechada');
}
async function passo() {
  if (ocupada || !aberta) return; ocupada = true;
  try {
    if (atual) { if (atual.id && (await wa('situacao', { id: atual.id })).terminada) atual?.desliga(true); }
    else { const { chamada } = await wa('espera'); if (chamada && aberta) { erro(); atual = new Chamada(chamada); atual.atende().catch(f => { erro(f.message); atual?.desliga(); }); } }
  } catch (f) { erro(f.message); if ([401, 403].includes(f.estado)) { fecha(); mostra('entrar'); } }
  ocupada = false;
}

/* ---- uma chamada ---- */
class Chamada {
  constructor(c) { this.id = c.id; this.sdp = c.sdp; this.quem = c.nome || (c.de ? '+' + c.de : 'número oculto'); this.linhas = []; this.dados = []; this.abertas = {}; this.fontes = new Set(); this.presos = []; this.prox = 0; }
  t() { return this.t0 ? Math.round((Date.now() - this.t0) / 100) / 10 : 0; }

  async atende() {
    estado(`A atender ${this.quem}`); $('conversa').replaceChildren();
    // a voz e a ligação de som preparam-se ao mesmo tempo, porque a Meta só espera alguns segundos
    const voz = this.ligaVoz(), som = this.ligaSom();
    voz.catch(() => {}); som.catch(() => {});
    await Promise.all([voz, som]);
    if (this.fim) return;
    await wa('atender', { id: this.id, sdp: this.resposta });
    if (this.fim) return;
    this.pronta = true; this.t0 = Date.now(); estado(`Em chamada com ${this.quem}`);
    this.limite = setTimeout(() => this.desliga(), this.minutos * 6e4);
    this.envia({ realtimeInput: { text: '[A chamada começou. Cumprimenta o cliente.]' } });
  }
  async ligaSom() {
    const pc = this.pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    this.saida = ctx.createMediaStreamDestination();
    const ligado = new Promise((ok, ko) => {
      const lento = setTimeout(() => ko(new Error('O som do WhatsApp não ligou. A rede deste computador pode estar a bloquear chamadas.')), 20000);
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') { clearTimeout(lento); ok(); }
        if (pc.connectionState === 'failed') { clearTimeout(lento); ko(new Error('O som do WhatsApp não ligou.')); if (this.pronta) this.desliga(); }
      };
    });
    ligado.catch(() => {});
    pc.ontrack = e => {
      const s = new MediaStream([e.track]);
      // o Chrome só entrega o som remoto se também estiver ligado a um elemento de áudio
      this.mudo = new Audio(); this.mudo.muted = true; this.mudo.srcObject = s; this.mudo.play().catch(() => {});
      const n = this.captura = new AudioWorkletNode(ctx, 'captura', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
      ctx.createMediaStreamSource(s).connect(n);
      n.port.onmessage = m => { if (!this.pronta || this.fim) return; const b = new Uint8Array(m.data); let x = ''; for (let i = 0; i < b.length; i++) x += String.fromCharCode(b[i]); this.envia({ realtimeInput: { audio: { data: btoa(x), mimeType: 'audio/pcm;rate=16000' } } }); };
    };
    await pc.setRemoteDescription({ type: 'offer', sdp: this.sdp });
    pc.addTrack(this.saida.stream.getAudioTracks()[0], this.saida.stream);
    await pc.setLocalDescription(await pc.createAnswer());
    // a resposta segue de uma só vez, já com os endereços deste computador
    if (pc.iceGatheringState !== 'complete') await Promise.race([new Promise(r => pc.addEventListener('icegatheringstatechange', () => pc.iceGatheringState === 'complete' && r())), espera(1500)]);
    this.resposta = pc.localDescription.sdp;
    await wa('preparar', { id: this.id, sdp: this.resposta });
    await ligado;
  }
  async ligaVoz() {
    const p = await pede('abrir', { setor: $('setor').value }); this.registo = p.id; this.minutos = p.minutos;
    if (this.fim) return;
    await new Promise((ok, ko) => {
      const w = this.ws = new WebSocket(`wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(p.passe)}`);
      w.binaryType = 'arraybuffer'; const lento = setTimeout(() => ko(new Error('O serviço de voz demorou demasiado.')), 12000);
      w.onopen = () => this.envia({ setup: { model: 'models/' + p.modelo } });
      w.onmessage = e => { const m = JSON.parse(typeof e.data === 'string' ? e.data : new TextDecoder().decode(e.data)); if (m.setupComplete) { clearTimeout(lento); ok(); } else this.recebe(m); };
      w.onclose = e => { clearTimeout(lento); const f = new Error(/quota|limit|exhaust/i.test(e.reason) ? 'O limite grátis de voz de hoje acabou.' : 'A ligação de voz caiu.'); ko(f); if (this.pronta && !this.fim) { erro(f.message); this.desliga(); } };
    });
  }
  envia(o) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(o)); }
  recebe(m) {
    if (this.fim) return;
    if (m.toolCall) this.ferramentas(m.toolCall.functionCalls || []);
    const c = m.serverContent; if (!c) return;
    if (c.interrupted) { this.cala(); delete this.abertas.Agente; }
    if (c.inputTranscription?.text) this.diz('Cliente', c.inputTranscription.text);
    if (c.outputTranscription?.text) this.diz('Agente', c.outputTranscription.text);
    for (const p of c.modelTurn?.parts || []) if (p.inlineData?.data) { this.falou = true; this.toca(p.inlineData); }
    if (c.turnComplete) { this.solta(); this.abertas = {}; pede('guardar', this.corpo()).catch(() => {}); this.verifica(); }
  }
  diz(quem, texto) {
    let l = this.abertas[quem];
    if (!l) { if (!texto.trim()) return; if (quem === 'Cliente') delete this.abertas.Agente; l = this.abertas[quem] = { quem, texto: '', t: this.t(), p: document.createElement('p') }; this.linhas.push(l); $('conversa').append(l.p); }
    l.texto = (l.texto + texto).replace(/<[^>]*>|\{[^{}]*\}/g, ' ').replace(/\s+/g, ' ').trimStart(); l.p.textContent = `${quem}: ${l.texto}`; $('conversa').scrollTop = 1e6;
  }
  toca({ data, mimeType }) {
    const s = atob(data), n = s.length >> 1, taxa = +(/rate=(\d+)/.exec(mimeType || '')?.[1] || 24000), b = ctx.createBuffer(1, n, taxa), x = b.getChannelData(0);
    for (let i = 0; i < n; i++) { const v = s.charCodeAt(i * 2) | s.charCodeAt(i * 2 + 1) << 8; x[i] = (v > 32767 ? v - 65536 : v) / 32768; }
    const f = ctx.createBufferSource(); f.buffer = b; f.connect(this.saida); this.prox = Math.max(this.prox, ctx.currentTime + 0.06); f.start(this.prox); this.prox += b.duration;
    this.fontes.add(f); f.onended = () => { this.fontes.delete(f); this.verifica(); };
  }
  cala() { for (const f of this.fontes) { f.onended = null; try { f.stop(); } catch {} } this.fontes.clear(); this.prox = 0; }
  verifica() { if (!this.fontes.size && !this.fim && this.acaba) setTimeout(() => { if (!this.fontes.size) this.desliga(); }, 700); }
  solta() {
    if (this.presos.length) this.envia({ toolResponse: { functionResponses: this.presos.map(x => ({ ...x, scheduling: this.falou || this.trata ? 'SILENT' : 'WHEN_IDLE' })) } });
    this.presos = []; this.falou = this.trata = false;
  }
  async ferramentas(fs) {
    const so = fs.every(f => f.name === 'captar'); if (!so) this.trata = true;
    const r = (await Promise.all(fs.map(async f => {
      const a = f.args || {}; let response = { ok: true }, extra = {};
      if (f.name === 'captar') { this.capta(a.campo, a.valor); extra = { scheduling: 'SILENT' }; if (so) { this.presos.push({ id: f.id, name: f.name, response }); return null; } }
      else if (f.name === 'terminar_chamada') { this.acaba = true; if (this.falou) extra = { scheduling: 'SILENT' }; setTimeout(() => this.verifica(), 4000); }
      else if (f.name === 'passar_a_pessoa') { this.passou = String(a.motivo || 'Pedido do cliente').slice(0, 200); this.acaba = true; if (this.falou) extra = { scheduling: 'SILENT' }; setTimeout(() => this.verifica(), 4000); }
      else { try { response = await pede('ferramenta', { id: this.registo, nome: f.name, args: a }); } catch { response = { erro: 'o sistema não respondeu; oferece-te para anotar um recado' }; } }
      return { id: f.id, name: f.name, response, ...extra };
    }))).filter(Boolean);
    if (!this.fim && r.length) this.envia({ toolResponse: { functionResponses: r } });
  }
  capta(campo, valor) { campo = String(campo ?? '').trim(); valor = String(valor ?? '').trim(); if (!campo || !valor) return; const d = this.dados.find(x => x.campo.toLowerCase() === campo.toLowerCase()); if (d) d.valor = valor; else this.dados.push({ campo, valor }); }
  corpo() { return { id: this.registo, linhas: this.linhas.map(({ quem, texto, t }) => ({ quem, texto, t })), dados: this.dados }; }
  async desliga(peloCliente) {
    if (this.fim) return; this.fim = true; clearTimeout(this.limite); this.cala();
    if (!peloCliente) wa('desligar', { id: this.id }).catch(f => console.warn('desligar', f.message));
    this.ws?.close(); this.pc?.close(); if (this.mudo) this.mudo.srcObject = null; if (this.captura) this.captura.port.onmessage = null;
    if (atual === this) atual = null; if (aberta) estado('Chamada terminada. À espera de outra');
    if (this.registo) await pede('fechar', { ...this.corpo(), passou: !!this.passou, motivo: this.passou }).catch(() => erro('Não consegui guardar o resumo desta chamada.'));
  }
}
addEventListener('beforeunload', e => { if (atual) e.preventDefault(); });
comeca();
