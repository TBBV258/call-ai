/* Motor da conversa: sem voz nem ecrã, para poder mudar de canal mais tarde. */
const Engine=(()=>{
const DAY=864e5;
const PROD={
 gas:{nome:'botija de gás de 11 kg',plural:'botijas de gás de 11 kg',preco:1150,re:'(?:botijas?|gas)'},
 agua:{nome:'garrafão de água de 20 litros',plural:'garrafões de água de 20 litros',preco:180,re:'(?:aguas?|garrafao|garrafoes)'},
 arroz:{nome:'saco de arroz de 25 kg',plural:'sacos de arroz de 25 kg',preco:1650,re:'(?:arroz)'},
 oleo:{nome:'garrafa de óleo de 5 litros',plural:'garrafas de óleo de 5 litros',preco:620,re:'(?:oleos?)'}};
const SERV={instalacao:['instalação de gás',/instala/],revisao:['revisão do equipamento',/revis|repar|avari|arranj|manuten/],comercial:['visita comercial',/comercial|vendedor|proposta|orcamento/]};
const HOL=['1-1','3-2','7-4','1-5','25-6','7-9','25-9','4-10','25-12'];
const MES=['janeiro','fevereiro','marco','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
const DIAS=['domingo','segunda','terca','quarta','quinta','sexta','sabado'];
const mt=n=>String(n).replace(/\B(?=(\d{3})+$)/g,'.')+' MT';
const day0=d=>new Date(d.getFullYear(),d.getMonth(),d.getDate());
const add=(d,n)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+n);
const fdia=d=>d.toLocaleDateString('pt-PT',{weekday:'long',day:'numeric',month:'long'});
const curto=d=>d.toLocaleDateString('pt-PT',{day:'numeric',month:'long'});
const hh=h=>Math.floor(h)+'h'+(h%1?'30':'00');
const norm=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/(\d)[.](?=\d{3}\b)/g,'$1').replace(/(\d)\s*[:h]\s*(\d\d)\b/g,'$1h$2').replace(/[^a-z0-9\s-]/g,' ').replace(/-/g,' ').replace(/\s+/g,' ').trim();
const N={zero:0,um:1,uma:1,dois:2,duas:2,tres:3,quatro:4,cinco:5,seis:6,sete:7,oito:8,nove:9,dez:10,onze:11,doze:12,treze:13,catorze:14,quatorze:14,quinze:15,dezasseis:16,dezesseis:16,dezassete:17,dezessete:17,dezoito:18,dezanove:19,dezenove:19,vinte:20,trinta:30,quarenta:40,cinquenta:50,sessenta:60,setenta:70,oitenta:80,noventa:90,cem:100,cento:100,duzentos:200,trezentos:300,quatrocentos:400,quinhentos:500,seiscentos:600,setecentos:700,oitocentos:800,novecentos:900};
/* "quarenta e sete vinte e um" -> "47 21" ; "quatro mil setecentos e vinte e um" -> "4721" */
function nums(s){
 const t=s.replace(/\bmeia duzia\b/g,'6').replace(/\buma duzia\b/g,'12').split(' '),out=[];
 let v=null,last=0;
 const flush=()=>{if(v!==null){out.push(String(v));v=null}};
 for(let i=0;i<t.length;i++){
  const w=t[i],n=N[w];
  if(w==='mil'){v=v===null?1000:v*1000;last=1000;continue}
  if(n!==undefined){
   const fits=v!==null&&((last===1000&&n<1000)||(last>=100&&last<1000&&n<100&&n>0)||(last>=20&&last<100&&n<10&&n>0&&t[i-1]==='e'));
   if(fits)v+=n;else{flush();v=n}
   last=n;continue}
  if(w==='e'&&v!==null&&last>=20&&(N[t[i+1]]!==undefined))continue;
  flush();out.push(w)}
 flush();return out.join(' ')}
const sim=t=>/\b(sim|claro|pode|podes|podemos|confirmo|confirma|isso|exato|exacto|exatamente|certo|correto|correcto|ok|okay|ta bem|esta bem|ya|yes|perfeito|combinado|com certeza)\b/.test(t)&&!/\bnao\b/.test(t);
const nao=t=>/\b(nao|nada|negativo|errado|nenhum|nenhuma)\b/.test(t);
const R={
 fuga:/\bfuga\b|cheir\w* (muito |forte )?a gas/,
 humano:/\b(humano|atendente|operador|operadora|funcionari[oa])\b|(falar|fale|passar?|passe|ligar|transfer\w+)\b.*\b(pessoa|alguem|colega|gerente|responsavel)|pessoa (de verdade|real)|reclama/,
 adeus:/\b(adeus|tchau|desligar|ate logo|ate a proxima)\b|\b(e|era) (so|tudo)\b/,
 cancela:/\b(cancela|cancelar|cancele|esquece|esqueca|desisto)\b/,
 repete:/\b(repete|repetir|repita)\b|nao (percebi|ouvi|entendi)|^(como|o que|desculpe)$/,
 estado:/(onde|estado|quando|ja).*(encomenda|pedido|entrega)|(encomenda|pedido) (esta|chega|vem)/,
 saldo:/\bsaldo\b|\bdev(o|er|ia)\b|\bdivida\b|\bfac?turas?\b|minha conta|em aberto/,
 visita:/\b(visita|marcar|agendar|marcacao|tecnico|instala\w*|revisao|reparar|reparacao|avaria\w*|manutencao|orcamento)\b/,
 pedido:/\b(encomend\w+|pedido|comprar|pedir|entregar|entreguem|preciso de|quero|queria|mandar|mandem)\b/};
const FAQ=[
 [/\b(preco|precos|custa|custam|tabela)\b|quanto (e|sao|fica)\b/,t=>{const p=Object.values(PROD).filter(x=>new RegExp('\\b'+x.re+'\\b').test(t)),l=p.length?p:Object.values(PROD);return l.map(x=>`${x.nome}, ${mt(x.preco)}`).join('; ').replace(/^./,c=>c.toUpperCase())+'.'}],
 [/\b(horario|abrem|abertos|fecham|aberta|funcionamento)\b|que horas/,()=>'Estamos abertos de segunda a sexta das 8 às 17 horas, e ao sábado das 8 ao meio-dia.'],
 [/\b(onde ficam|localizacao|onde estao|endereco)\b|onde (e|fica) a (loja|empresa)/,()=>'Estamos na Avenida de Angola, em Maputo. Também entregamos em casa.'],
 [/\b(pagar|pagamento|mpesa|m pesa|emola|e mola)\b/,()=>'Pode pagar na entrega, em dinheiro, por M-Pesa ou por e-Mola.'],
 [/\b(prazo|demora|taxa de entrega)\b/,()=>'Entregamos no dia útil seguinte, sem taxa dentro de Maputo.'],
 [/\b(robo|maquina|gravacao|inteligencia artificial|es uma pessoa|e uma pessoa)\b/,()=>'Sou uma assistente virtual. Se preferir, passo a chamada a uma pessoa da equipa.']];
function seed(now){
 const d=day0(now),util=n=>{let x=add(d,1),k=0;for(;;){if(x.getDay()&&x.getDay()<6&&!HOL.includes(x.getDate()+'-'+(x.getMonth()+1))&&k++===n)return x;x=add(x,1)}};
 return{seq:1043,vseq:219,clientes:[
  {id:'C-104',nome:'Celeste Macuácua',tel:'+258 84 555 0142',morada:'Malhangalene, Rua da Resistência',faturas:[{n:'118',v:4200,ate:+add(d,8)},{n:'131',v:8250,ate:+add(d,22)}]},
  {id:'C-117',nome:'Edson Tembe',tel:'+258 87 555 0177',morada:'Polana Caniço, junto ao mercado',faturas:[]},
  {id:'C-126',nome:'Restaurante Costa Azul',tel:'+258 82 555 0163',morada:'Costa do Sol, Avenida da Marginal',faturas:[{n:'127',v:23600,ate:+add(d,-4)}]}],
 pedidos:[{id:'1042',nome:'Restaurante Costa Azul',tel:'+258 82 555 0163',itens:{gas:4,oleo:2},estado:'em preparação'},{id:'1041',nome:'Celeste Macuácua',tel:'+258 84 555 0142',itens:{agua:3},estado:'a caminho'}],
 visitas:[{id:'218',nome:'Edson Tembe',serv:'instalacao',dia:+util(0),hora:10},{id:'217',nome:'Restaurante Costa Azul',serv:'revisao',dia:+util(1),hora:14}],
 retornos:[]}}
const total=i=>Object.entries(i).reduce((s,[k,q])=>s+PROD[k].preco*q,0);
const lista=i=>{const a=Object.entries(i).map(([k,q])=>`${q} ${q>1?PROD[k].plural:PROD[k].nome}`);return a.length>1?a.slice(0,-1).join(', ')+' e '+a.at(-1):a[0]||''};
function itens(t){
 t=t.replace(/\b(de )?\d+ ?(kg|kgs|quilos?|kilos?|litros?|l)\b/g,' ').replace(/\s+/g,' ');
 const r={};for(const k in PROD){if(!new RegExp('\\b'+PROD[k].re+'\\b').test(t))continue;const m=t.match(new RegExp('\\b(\\d+) (?:(?!e\\b|\\d)\\w+ ){0,3}?'+PROD[k].re+'\\b'));r[k]=m?+m[1]:null}
 return r}
function data(t,now){
 const d=day0(now);let m;
 if(/depois de amanha/.test(t))return add(d,2);
 if(/\bamanha\b/.test(t))return add(d,1);
 if(/\bhoje\b/.test(t))return d;
 if(m=t.match(/\b(\d{1,2})(?: de)? (janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)/)){const mo=MES.indexOf(m[2]);let x=new Date(d.getFullYear(),mo,+m[1]);if(x.getMonth()!==mo)return null;if(x<d)x=new Date(d.getFullYear()+1,mo,+m[1]);return x}
 if(m=t.match(/\bdia (\d{1,2})\b/)){for(let k=0;k<3;k++){const x=new Date(d.getFullYear(),d.getMonth()+k,+m[1]);if(x.getDate()===+m[1]&&x>=d)return x}return null}
 const i=DIAS.findIndex(w=>new RegExp('\\b'+w+'\\b').test(t));
 if(i>=0)return add(d,((i-d.getDay()+7)%7)||7);
 return null}
function hora(t,solto){
 if(/meio dia/.test(t))return 12;
 const m=t.match(/\b(\d{1,2})h(\d\d)\b/)||t.match(/\b(?:as|pelas|a) (\d{1,2})(?: (?:horas )?e (meia|\d{1,2}))?\b/)||t.match(/\b(\d{1,2}) ?(?:h|horas?)\b(?: e (meia|\d{1,2}))?/)||t.match(/\b(\d{1,2})(?: e (meia|\d{1,2}))? da (?:tarde|manha)/)||(solto&&t.match(/^(?:\w+ ){0,2}(\d{1,2})(?: e (meia|\d{1,2}))?$/));
 if(!m)return null;let h=+m[1];const min=m[2]==='meia'?30:+(m[2]||0);
 if(h<12&&(/tarde/.test(t)||(h<7&&!/manha/.test(t.replace(/(depois de )?\bamanha\b/g,'')))))h+=12;
 return h>23?null:h+(min>=15&&min<45?.5:min>=45?1:0)}
function fechado(d,h){
 const w=d.getDay();
 if(HOL.includes(d.getDate()+'-'+(d.getMonth()+1)))return'esse dia é feriado';
 if(!w)return'ao domingo estamos fechados';
 if(h!=null&&(h<8||h>=(w===6?12:17)))return w===6?'ao sábado fazemos visitas das 8 às 11h30':'fazemos visitas das 8 às 16h30';
 return''}
const tit=s=>s.replace(/(^|\s)(\S)/g,(a,b,c)=>b+c.toUpperCase());

function call({db,tel,equipa=true,now=()=>new Date(),code=()=>String(1000+Math.floor(Math.random()*9000))}){
 const cli=db.clientes.find(c=>c.tel===tel)||null;
 const S={flow:null,step:null,d:{},fila:[],verif:false,cod:null,erros:0,tent:0,mudo:0,ultima:'',feitos:[],assuntos:new Set(),fim:null};
 let ev=[];
 const nome1=cli&&!/restaurante/i.test(cli.nome)?cli.nome.split(' ')[0]:'';
 const passo=(step,q)=>{S.step=step;return q};
 const livre=(p='')=>{S.flow=null;S.d={};
  if(S.fila.length){const f=S.fila.shift();return p+' Agora o outro assunto. '+abre(f.f,f.t)}
  return p+' '+passo('mais','Posso ajudar em mais alguma coisa?')};
 function abre(f,t){S.flow=f;S.d={};S.tent=0;
  if(f==='pedido'){S.assuntos.add('Pedido');S.d.itens={};return pedido(t)}
  if(f==='visita'){S.assuntos.add('Marcação de visita');return visita(t)}
  S.assuntos.add(f==='saldo'?'Consulta de saldo':'Estado do pedido');return conta(f)}
 function juntaItens(t){const r=itens(t);let n=0;for(const k in r){n++;if(r[k]===0)delete S.d.itens[k];else S.d.itens[k]=r[k]??S.d.itens[k]??null}return n}
 function pedido(t){
  if(t)juntaItens(t);
  const it=S.d.itens,falta=Object.keys(it).find(k=>!it[k]);
  if(!Object.keys(it).length)return passo('produto','O que deseja encomendar? Temos gás, água, arroz e óleo.');
  if(falta){S.d.falta=falta;return passo('qtd',`Quantas unidades quer: ${PROD[falta].nome}?`)}
  if(Object.values(it).some(q=>q>50)){S.assuntos.add('Pedido grande: '+lista(it));return 'Para quantidades grandes, é melhor tratar com um colega. '+humano()}
  if(!S.d.nome){if(cli)S.d.nome=cli.nome;else return passo('nome','Em que nome fica o pedido?')}
  if(!S.d.morada){if(cli&&!S.d.outra)return passo('moradaok',`Entregamos em ${cli.morada}, como de costume?`);return passo('morada','Em que bairro e rua entregamos?')}
  return passo('confirma',`Confirmo: ${lista(it)}, para ${S.d.nome}, em ${S.d.morada}. São ${mt(total(it))}, a pagar na entrega. Posso registar?`)}
 const ocupado=(d,h)=>db.visitas.some(v=>v.dia===+d&&Math.abs(v.hora-h)<1);
 function vagas(d){const r=[];for(let h=8;h<17&&r.length<2;h++)if(!fechado(d,h)&&!ocupado(d,h)&&!passou(d,h))r.push(h);return r}
 const passou=(d,h)=>+d+h*36e5<=+now();
 function visita(t,solto){const D=S.d;
  if(t){for(const k in SERV)if(SERV[k][1].test(t))D.serv=k;
   const x=data(t,now());if(x)D.dia=+x;const h=hora(t,solto);if(h!==null)D.hora=h}
  if(!D.serv)return passo('serv','É para instalação de gás, revisão do equipamento ou uma visita comercial?');
  if(D.dia==null)return passo('dia','Que dia lhe dá jeito?');
  const d=new Date(D.dia);let f=fechado(d);
  if(!f&&!vagas(d).length)f='esse dia já não tem vagas';
  if(f){D.dia=null;return passo('dia',`Peço desculpa, ${f}. Que outro dia prefere?`)}
  if(D.hora==null)return passo('hora',`${fdia(d).replace(/^./,c=>c.toUpperCase())}, a que horas?`);
  f=fechado(d,D.hora)||(passou(d,D.hora)?'essa hora já passou':ocupado(d,D.hora)?`às ${hh(D.hora)} já temos uma visita`:'');
  if(f){D.hora=null;return passo('hora',`Peço desculpa, ${f}. Tenho vaga às ${vagas(d).map(hh).join(' ou às ')}. Qual prefere?`)}
  if(!D.nome){if(cli)D.nome=cli.nome;else return passo('nome','Em que nome fica a visita?')}
  if(!D.morada){if(cli)D.morada=cli.morada;else return passo('morada','Em que bairro e rua é a visita?')}
  return passo('confirma',`Confirmo: ${SERV[D.serv][0]}, ${fdia(d)}, às ${hh(D.hora)}, em ${D.morada}. Posso marcar?`)}
 function conta(f){
  if(!cli)return livre('Por segurança, só dou dados de conta a quem liga do número registado do cliente. Este número não está registado.');
  if(S.verif)return dados(f);
  S.cod=code();S.tent=0;ev.push({sms:`Embondeiro: o seu código é ${S.cod}`});
  return passo('codigo','Para proteger a sua conta, enviei um código de 4 dígitos por SMS para este número. Diga-me o código, por favor.')}
 function dados(f){
  if(f==='estado'){const p=db.pedidos.filter(p=>p.tel===tel);S.feitos.push('Estado do pedido informado');
   return livre(p.length?`O pedido ${p[0].id}, com ${lista(p[0].itens)}, está ${p[0].estado}.`:'Não encontro pedidos recentes neste número.')}
  S.feitos.push('Saldo informado depois do código');const a=[...cli.faturas].sort((x,y)=>x.ate-y.ate);
  if(!a.length)return livre('A sua conta está em dia. Não tem nada em aberto.');
  const v=a[0].ate<+day0(now());
  return livre(`Tem ${mt(a.reduce((s,x)=>s+x.v,0))} em aberto, em ${a.length} ${a.length>1?'faturas':'fatura'}. A ${a.length>1?'mais antiga, ':'fatura '}número ${a[0].n}, de ${mt(a[0].v)}, ${v?'venceu':'vence'} a ${curto(new Date(a[0].ate))}.`)}
 function humano(){
  if(!S.assuntos.size){S.flow='humano';return passo('motivo','Claro. Em poucas palavras, qual é o assunto?')}
  const m=[...S.assuntos].join('; ');
  if(equipa){S.fim='Passada a uma pessoa';S.feitos.push('Assunto entregue ao colega: '+m);return 'Vou passar a chamada a um colega, que já recebe o resumo e não vai ter de repetir tudo. Um momento, por favor.'}
  db.retornos.unshift({nome:S.d.nome||cli?.nome||'Número novo',tel,motivo:m,novo:1});ev.push({db:1});
  S.fim='Pedido de chamada de volta';const urg=/URGENTE/.test(m);S.feitos.push('Ligar de volta: '+m);
  if(urg)return 'A nossa equipa não está disponível agora, por isso não espere por nós. O aviso ficou registado como urgente.';return 'A equipa não está disponível agora. Deixei registado para um colega ligar para este número no próximo dia útil. Obrigada e até breve.'}
 function intencao(t){return R.estado.test(t)?'estado':R.saldo.test(t)?'saldo':R.visita.test(t)?'visita':(R.pedido.test(t)||Object.keys(itens(t)).length)?'pedido':null}
 const falha=(q=S.ultima)=>{if(++S.erros>=3){S.assuntos.add('A assistente não percebeu o pedido');return 'Peço desculpa, não estou a conseguir ajudar bem. '+humano()}return 'Desculpe, não percebi. '+q};
 function resp(raw){
  const base=norm(raw),t=nums(base),st=S.step,texto=['nome','morada','motivo'].includes(st);
  if(!t)return falha();
  if(R.fuga.test(t)){S.assuntos.clear();S.assuntos.add('URGENTE: possível fuga de gás');return 'Atenção, isso é urgente. Não acenda luzes nem lume. Se puder, feche a válvula e abra as janelas, saia de casa e, já na rua, ligue para os bombeiros. '+humano()}
  if(st!=='motivo'&&R.humano.test(t)){if(/reclama/.test(t))S.assuntos.add('Reclamação');return humano()}
  if(R.repete.test(t))return S.ultima;
  if(S.flow&&R.cancela.test(t))return livre('Está bem, não registei nada.');
  if(!texto){
   if(R.adeus.test(t)&&(!S.flow||/adeus|tchau|desligar/.test(t))){S.fim=S.feitos.length?'Resolvida':'Terminada pelo cliente';return `Obrigada por ligar para a Embondeiro${nome1?', '+nome1:''}. Até breve.`}
   const f=FAQ.find(x=>x[0].test(t)&&!(S.flow==='visita'&&/que horas/.test(t)));
   if(f&&!R.saldo.test(t)){S.assuntos.add('Informação geral');S.erros=0;return f[1](t)+' '+(S.flow?S.ultima:passo('mais','Posso ajudar em mais alguma coisa?'))}
   if(S.flow){const g=intencao(t);
    if(g&&g!==S.flow&&(g==='saldo'||g==='estado'||(g==='visita'&&S.flow!=='visita')||(g==='pedido'&&S.flow!=='pedido'&&Object.keys(itens(t)).length&&st!=='serv'))){if(!S.fila.some(x=>x.f===g))S.fila.push({f:g,t});return 'Já tratamos disso a seguir. '+S.ultima}}}
  if(!S.flow){const g=intencao(t);
   if(g){S.erros=0;return abre(g,t)}
   if(st==='mais'&&nao(t)){S.fim=S.feitos.length?'Resolvida':'Terminada pelo cliente';return `Obrigada por ligar para a Embondeiro${nome1?', '+nome1:''}. Até breve.`}
   if(sim(t)||/^(ola|bom dia|boa tarde|boa noite|alo)\b/.test(t))return 'Diga, por favor. Posso registar um pedido, marcar uma visita ou ver o seu saldo.';
   return falha('Posso registar um pedido, marcar uma visita ou ver o seu saldo. O que prefere?')}
  const antes=S.erros,ok=r=>{if(S.erros===antes)S.erros=0;return r};
  switch(st){
   case'motivo':S.assuntos.add(raw.trim());return humano();
   case'nome':{const n=raw.trim().replace(/[.!?]+$/,'').replace(/^(sim|olá|bem)[, ]+/i,'').replace(/^(o )?(meu )?nome (é|e|fica) /i,'').replace(/^(eu )?(chamo-me|chamo me|me chamo|sou|é|fica|pode ser|em nome d[aeo]s?|no nome d[aeo]s?|para) /i,'').replace(/^(em nome )?(o|a|do|da|de) /i,'');
    if(n.length<2||n.split(' ').length>6)return falha();S.d.nome=tit(n);return ok(S.flow==='pedido'?pedido():visita())}
   case'morada':{const m=raw.trim().replace(/[.!?]+$/,'').replace(/^(é |fica )?(em|no|na) /i,'');if(m.length<3)return falha();S.d.morada=m.replace(/^./,c=>c.toUpperCase());return ok(S.flow==='pedido'?pedido():visita())}
   case'produto':return juntaItens(t)?ok(pedido()):falha();
   case'qtd':{const m=t.match(/\b(\d+)\b/),r=itens(t);if(Object.values(r).some(Boolean)){juntaItens(t)}else if(m&&+m[1]>0)S.d.itens[S.d.falta]=+m[1];else return falha();return ok(pedido())}
   case'moradaok':{if(sim(t)){S.d.morada=cli.morada;return ok(pedido())}
    const m=raw.match(/(?:entreg\w+|leve\w*|mand\w+|é|seja)?\s*\b(?:em|no|na|para o|para a)\s+(.{4,})/i);
    if(nao(t)||m){if(m)S.d.morada=m[1].replace(/[.!?]+$/,'').replace(/^./,c=>c.toUpperCase());S.d.outra=1;return ok(pedido())}
    if(Object.keys(itens(t)).length)return ok(pedido(t));return falha()}
   case'serv':{const a=S.d.serv;const q=visita(t);if(S.d.serv===a){return falha()}return ok(q)}
   case'dia':{const q=visita(t);return data(t,now())?ok(q):falha()}
   case'hora':{const tem=hora(t,true)!==null||data(t,now());return tem?ok(visita(t,true)):falha()}
   case'codigo':{const c=t.replace(/\D/g,'');
    if(!c)return /sms|codigo|recebi|chegou/.test(t)?(S.cod=code(),ev.push({sms:`Embondeiro: o seu código é ${S.cod}`}),'Enviei um código novo. Diga-me os 4 dígitos, por favor.'):falha();
    if(c===S.cod){S.verif=true;S.cod=null;S.erros=0;return 'Obrigada, está confirmado. '+dados(S.flow)}
    if(++S.tent>=3){S.cod=null;S.assuntos.add('Código errado três vezes');return 'O código não está certo e, por segurança, não posso dar os dados. '+humano()}
    return passo('codigo','Esse código não está certo. Pode repetir, dígito a dígito?')}
   case'confirma':{
    if(S.flow==='pedido'){const r=itens(t),so=!Object.keys(r).length&&nao(t)&&t.match(/\b(\d+)\b/),ks=Object.keys(S.d.itens);
     if(so&&ks.length===1){S.d.itens[ks[0]]=+so[1];return ok(pedido())}
     if(Object.values(r).some(v=>v!==null)||(Object.keys(r).length&&!sim(t)&&!nao(t)))return ok(pedido(t));
     if(sim(t)){const p={id:String(db.seq++),nome:S.d.nome,tel,itens:S.d.itens,morada:S.d.morada,estado:'registado',novo:1};db.pedidos.unshift(p);ev.push({db:1});S.feitos.push(`Pedido ${p.id}: ${lista(p.itens)}, ${mt(total(p.itens))}, entrega em ${p.morada}`);return ok(livre(`Pedido registado com o número ${p.id}. Entregamos no próximo dia útil.`))}
     if(nao(t)){S.d.itens={};return ok('Sem problema, vamos corrigir. '+pedido())}return falha()}
    if(data(t,now())||hora(t)!==null)return ok(visita(t));
    if(sim(t)){const D=S.d,v={id:String(db.vseq++),nome:D.nome,tel,serv:D.serv,dia:D.dia,hora:D.hora,morada:D.morada,novo:1};db.visitas.push(v);db.visitas.sort((a,b)=>a.dia-b.dia||a.hora-b.hora);ev.push({db:1});S.feitos.push(`Visita ${v.id}: ${SERV[v.serv][0]}, ${fdia(new Date(v.dia))}, ${hh(v.hora)}`);return ok(livre(`Está marcado, com o número ${v.id}.`))}
    if(nao(t)){S.d.dia=S.d.hora=null;return ok('Sem problema. '+visita())}return falha()}}
  return falha()}
 const sai=q=>{q=q.replace(/\s+/g,' ').trim();const e=ev;ev=[];return{say:q,events:e,end:S.fim}};
 /* guarda só a pergunta, para a poder repetir */
 const guarda=q=>{const p=q.replace(/\s+/g,' ').trim().match(/[^.!?]*\?$|Confirmo:.*\?$/);S.ultima=/Confirmo:/.test(q)?q.slice(q.indexOf('Confirmo:')):S.step==='codigo'?'Diga-me o código de 4 dígitos que recebeu por SMS.':p?p[0].trim():q;return q};
 return{S,
  atende(){const h=now().getHours();return sai(guarda(`${h<12?'Bom dia':h<18?'Boa tarde':'Boa noite'}${nome1?', '+nome1:''}. Fala a Nália, assistente virtual da Embondeiro. Esta chamada fica transcrita. Em que posso ajudar?`))},
  ouve(t){S.mudo=0;return sai(guarda(resp(t)))},
  silencio(){if(++S.mudo>=3){S.fim='Caiu por silêncio';return sai('Não estou a ouvir nada, por isso vou desligar. Pode ligar de novo quando quiser.')}return sai('Ainda está em linha? '+S.ultima)},
  sugestoes(){return({mais:['Quanto devo?','Quero marcar uma visita','Não, é tudo'],produto:['Duas botijas de gás e três garrafões de água','Um saco de arroz'],qtd:['Duas','Cinco'],nome:['Sou a Anabela Sitoe'],morada:['No Alto Maé, Rua do Jardim'],moradaok:['Sim, pode ser','Não, entreguem na Matola, Rua da Paz'],confirma:S.flow==='pedido'?['Sim, confirmo','Não, são quatro']:['Sim, pode marcar','Não, prefiro às 15 horas'],serv:['Instalação de gás','Revisão'],dia:['Amanhã de manhã','Segunda às 10'],hora:['Às nove e meia','Às três da tarde'],motivo:['Uma troca de produto'],codigo:S.cod?['O código é '+S.cod.split('').join(' '),'Não recebi o código']:[]})[S.step]||['Quero duas botijas de gás','Queria marcar uma instalação','Qual é o meu saldo?','Quero falar com uma pessoa']},
  resumo(){return{resultado:S.fim||'Desligada pelo cliente',quem:cli?`${cli.nome} (${cli.id})`:(S.d.nome||'Número novo'),tel,assunto:[...S.assuntos].join('; ')||'Sem assunto',identidade:S.verif?'Confirmada por código':'Não foi confirmada',feito:S.feitos,seguinte:S.fim==='Pedido de chamada de volta'?'Ligar de volta ao cliente':S.fim==='Passada a uma pessoa'?'O colega continua a conversa':S.feitos.some(x=>/^Pedido/.test(x))?'Preparar a entrega':S.feitos.some(x=>/^Visita/.test(x))?'Enviar o técnico na data marcada':'Nenhum'}}}}
const falado=s=>s.replace(/(\d)\.(?=\d{3})/g,'$1').replace(/\bMT\b/g,'meticais').replace(/\bkg\b/g,'quilos').replace(/(\d+)h00/g,'$1 horas').replace(/(\d+)h30/g,'$1 e meia').replace(/(número|pedido) (\d{3,4})\b/gi,(a,b,c)=>b+' '+c.split('').join(' '));
return{seed,call,falado,lista,total,mt,SERV,fdia,hh,_:{norm,nums,itens,data,hora}}})();
export default Engine;
