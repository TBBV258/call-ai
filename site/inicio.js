/* A fita: uma chamada de exemplo que avança com o deslocamento da página.
   Tempo da chamada: -2 s no topo da página, 52 s no fim da secção presa.
   0,00-0,07 a capa sai | 0,07-0,09 entram as falas | 0,87-1,00 a chamada acabou, o pedido fica à vista */
(() => {
  const fita = $('fita'), preso = fita.querySelector('.preso'), tela = $('tape'), c = tela.getContext('2d'), agulha = fita.querySelector('.agulha');
  const FALAS = [ // quem, início, fim, texto
    ['a', 3.5, 9, 'Embondeiro, bom dia. Sou o assistente virtual. Em que posso ajudar?'],
    ['c', 10, 14, 'Bom dia. Queria duas botijas de gás, de onze quilos.'],
    ['a', 15, 20, 'São 2.300 meticais, pagos na entrega. Para que morada?'],
    ['c', 21, 25, 'Malhangalene, Rua da Resistência.'],
    ['a', 26, 29, 'E em nome de quem fica?'],
    ['c', 30, 32.5, 'Celeste Machava.'],
    ['a', 33.5, 40, 'Celeste, duas botijas para a Malhangalene, entregues amanhã. Posso registar?'],
    ['c', 41, 42.5, 'Pode, sim.'],
    ['a', 43.5, 48, 'Está registado. Obrigado pela sua chamada!'],
  ];
  const FIM = 50, CAPTA = [13.8, 17.5, 24.8, 32.3, 38.5], REGISTO = 44.5;
  const entre = (v, a, b) => Math.min(1, Math.max(0, (v - a) / (b - a))), suave = t => 1 - (1 - t) ** 3;
  const parado = matchMedia('(prefers-reduced-motion: reduce)');
  $('guiao').append(...FALAS.map(([q, , , t]) => el('li', (q === 'a' ? 'Agente: ' : 'Cliente: ') + t)));

  /* altura da voz num instante: sílabas e pausas entre palavras, sempre iguais para o mesmo instante */
  const acaso = i => { const x = Math.sin(i * 127.1) * 43758.5453; return x - Math.floor(x); };
  const palavras = FALAS.map(([, i, f, t]) => { const p = t.split(' '), n = p.reduce((s, w) => s + w.length + 1.5, 0); let x = i; return p.map(w => { const a = x; x += (w.length + 1.5) / n * (f - i); return [a, x]; }); });
  function voz(t, i) {
    if (t >= 0 && t < 3) return [t % 1.6 < 0.9 ? 0.34 : 0, 't'];
    const k = FALAS.findIndex(f => t >= f[1] && t < f[2]); if (k < 0) return [0, ''];
    const [a, b] = palavras[k].find(p => t < p[1]) || palavras[k].at(-1), d = (t - a) / (b - a);
    return [d > 0.86 ? 0.05 : Math.sin(Math.PI * Math.min(1, d / 0.86)) ** 0.6 * (0.35 + 0.65 * acaso(i)), FALAS[k][0]];
  }

  let L = 0, A = 0, eixo = 0, x0 = 0, passo = 7, escala = 90, alto = 70, atual = 0, pedido = 0, nasce = 0, vistas = {};
  function mede() {
    const r = Math.min(2, devicePixelRatio || 1); L = preso.clientWidth; A = preso.clientHeight; tela.width = L * r; tela.height = A * r; c.setTransform(r, 0, 0, r, 0, 0);
    const estreito = innerWidth <= 1000; x0 = agulha.offsetLeft + 1; eixo = agulha.offsetTop + agulha.offsetHeight / 2; passo = estreito ? 5 : 7; escala = estreito ? 62 : 90; alto = estreito ? 50 : 88; pede1();
  }
  function onda(t, k) {
    c.clearRect(0, 0, L, A); const larg = passo - 3, de = Math.floor((t - x0 / escala) * escala / passo), ate = Math.ceil((t + (L - x0) / escala) * escala / passo);
    for (let i = de; i <= ate; i++) {
      const s = i * passo / escala, x = x0 + (s - t) * escala, [v, q] = voz(s, i), perto = entre(x, x0 + 70, x0), h = v * alto * (0.72 + 0.28 * perto) * suave(entre(k * 1.6 - x / L * 0.6, 0, 1));
      c.globalAlpha = 0.36 + 0.64 * perto; c.fillStyle = q === 'a' ? '#00e5ff' : '#fff';
      if (h < 2) { c.globalAlpha *= 0.6; c.fillRect(x, eixo - 1, larg, 2); }
      else if (q === 't') c.fillRect(x, eixo - h, larg, h * 2);
      else c.fillRect(x, q === 'a' ? eixo - 2 - h : eixo + 2, larg, h);
    }
  }
  function fala(q, t) {
    const cx = $('f-' + q); let k = -1; FALAS.forEach((f, i) => { if (f[0] === q && t >= f[1] - 0.4) k = i; }); if (t >= FIM) k = 99;
    if (vistas[q] !== k) {
      vistas[q] = k; const texto = k === 99 ? (q === 'a' ? 'A chamada durou 50 segundos.' : 'O pedido já está com a equipa.') : FALAS[k]?.[3] || '';
      cx.firstElementChild.style.visibility = k === 99 || k < 0 ? 'hidden' : '';
      cx.lastElementChild.replaceChildren(...texto.split(' ').flatMap((w, i) => [i ? ' ' : '', el('span', w)]));
    }
    const s = cx.querySelectorAll('span'); s.forEach((e, i) => e.classList.toggle('dito', k === 99 || k >= 0 && t >= palavras[k][i]?.[0]));
    cx.classList.toggle('calado', k >= 0 && k < 99 && t > FALAS[k][2] + 0.5);
  }
  function mostra(p, k) {
    const t = -2 + entre(p, 0, 0.9) * 54, sai = entre(p, 0.015, 0.07);
    onda(t, k); $('seg').textContent = mmss(Math.min(FIM, Math.max(0, t)));
    $('capa').style.opacity = 1 - sai; $('capa').style.transform = `translate3d(0,${-24 * sai}px,0)`; $('capa').style.visibility = sai === 1 ? 'hidden' : '';
    $('cena').style.opacity = entre(p, 0.07, 0.09); fala('a', t); fala('c', t);
    [...$('talao').querySelectorAll('dl div')].forEach((d, i) => d.classList.toggle('tem', t >= CAPTA[i]));
    $('talao').classList.toggle('feito', t >= REGISTO); const e = t >= REGISTO ? 'Registado' : 'Em curso'; if ($('t-estado').textContent !== e) $('t-estado').textContent = e;
  }
  /* só há fotogramas enquanto alguma coisa se mexe */
  function quadro(agora) {
    pedido = 0; if (!fita.offsetHeight) return;
    const alvo = entre(-(fita.getBoundingClientRect().top - 64), 0, Math.max(1, fita.offsetHeight - A));
    nasce ||= agora; const k = parado.matches ? 1 : entre(agora - nasce, 0, 1300);
    atual = parado.matches || Math.abs(alvo - atual) < 0.0002 ? alvo : atual + (alvo - atual) * 0.14;
    mostra(atual, k); if (atual !== alvo || k < 1) pede1();
  }
  function pede1() { pedido ||= requestAnimationFrame(quadro); }
  addEventListener('scroll', () => { if (fita.getBoundingClientRect().bottom > 0 || atual < 1) pede1(); }, { passive: true });
  new ResizeObserver(mede).observe(preso); mede();
})();
