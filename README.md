# Walaka Voice AI

Protótipo de atendimento telefónico com IA. A pessoa liga pelo navegador, fala, e o agente responde por voz, marca, regista e passa a uma pessoa. As empresas da demonstração são fictícias.

| Parte | Onde |
| :-- | :-- |
| Página de chamada, área da empresa, área da equipa e SuperAdmin (`site/`) | GitHub Pages, publicada a cada alteração em `main` |
| Servidor (`supabase/functions/call-ai`) | Função do Supabase |
| Dados (`supabase/migrations`) | Esquema `call_ai`, no projeto recolixo. Não usa outras tabelas |
| Voz | Gemini Live, da Google |

## Página inicial
`inicio.js` e `inicio.css` desenham a chamada de exemplo que avança com o deslocamento da página (falas e tempos em `FALAS`). A chamada verdadeira continua em `app.js`. Em `./?e=<id>` o exemplo não aparece e a página abre logo na chamada.

## Como funciona uma chamada
1. A página pede para abrir a chamada (`voz.js`). O servidor cria um passe de uso único da Google, já preso às instruções da empresa. A chave nunca chega ao navegador.
2. O navegador fala diretamente com a Google em tempo real.
3. Quando o agente precisa de ver horas livres ou de registar, a página pede ao servidor, que valida e guarda.
4. No fim, o servidor guarda a transcrição e os dados captados, e escreve o resumo.

Empresas de demonstração, preços, horários e instruções do agente: `setores.js`. As empresas clientes criam-se no SuperAdmin (`admin.html`, `empresas.js`) e atendem em `./?e=<id>`. Uma empresa suspensa, ou sem minutos no mês, deixa de ser atendida.
A versão simples, por guião e sem IA, está em `simples.html`, `logica.js` e `motor.js`.

## Consulta de documentos
`documentos.js` responde ao estado de facturas, VDs e recibos, só de leitura.
1. O cliente diz o número e o NUIT. Têm de bater certo na empresa da chamada; se não baterem, a resposta é sempre a mesma, para não revelar qual falhou.
2. Segue um código de 6 algarismos por SMS para o telemóvel que a empresa tem registado. Vale 5 minutos e 3 tentativas. Enquanto é simulado, aparece na página de chamada e na área da equipa, e nunca passa pelo modelo.
3. Com o código certo, o agente recebe a frase com o estado, os valores e as datas.

Por agora os documentos são fictícios, com os números e estados da Walaka. Ligam-se por empresa no SuperAdmin, em "Documentos de teste". Para ligar à Walaka verdadeira, acrescenta-se uma fonte em `FONTES`, com a mesma função `procura`, e um serviço de SMS.
Teste: `BD=postgres://... node --test testes/documentos.test.js`, com uma base de dados vazia.

## Acesso de cada empresa
Cada empresa cliente entra em `empresa.html` com contas próprias (`contas.js`, tabelas `contas` e `sessoes`). Não são contas do Supabase Auth, porque essas dariam entrada também no recolixo.
1. No SuperAdmin, em "Acesso da empresa", cria-se o acesso com o email da pessoa. Sai um link de uso único, válido 7 dias, para lhe enviar.
2. A pessoa abre o link e escolhe a palavra-passe. Para a trocar, cria-se um link novo.
3. Só recebe as chamadas e os pedidos da sua empresa. A empresa sai da sessão guardada no servidor, nunca do pedido da página.

Guardam-se apenas os resumos criptográficos da palavra-passe (PBKDF2), da sessão (12 horas) e do convite. Depois de 8 tentativas falhadas no mesmo email, a entrada para 15 minutos.
Teste: `BD=postgres://... node --test testes/contas.test.js`, com uma base de dados vazia.

## Segurança
- Segredo no Supabase: `GEMINI_API_KEY` (também aceita o nome `Gemini API Key`).
- As chaves públicas do Supabase não leem o esquema `call_ai`. Na área da equipa entra-se com uma conta do Supabase Auth do projeto recolixo, e só passam as contas listadas em `call_ai.admins`.
- A transcrição é enviada pelo navegador de quem liga. Serve para demonstração, não como prova.
- Limites: 20 chamadas de voz por hora por IP, 300 por dia, 8 minutos cada. Apagadas ao fim de 30 dias, quando entra uma chamada nova.
- No plano grátis, a Google pode usar as conversas para melhorar os seus produtos. Para clientes reais, usar o plano pago.

## Publicar alterações ao servidor
A função instalada importa `index.ts` deste repositório num commit fixo. Depois de enviar alterações, instala-se de novo com o commit novo.

Testes da versão simples: `API=<endereço> SESSAO=<token> node --test testes/api.test.js`

## Linha do WhatsApp (teste)
`site/whatsapp.html` atende chamadas do WhatsApp no navegador. A função `call-ai-whatsapp` recebe os avisos da Meta e envia as respostas; o som vai diretamente do telemóvel para o navegador e daí para o Gemini.
- Segredos da função: `WHATSAPP_TOKEN` e `WHATSAPP_APP_SECRET`. O resto configura-se na própria página, com uma conta da área da equipa.
- A página tem de ficar aberta para atender. Serve para testar, não para uma linha permanente.
- Teste: `BD=postgres://... node --test testes/whatsapp.test.js`, com uma base de dados vazia.

## Chamadas telefónicas (teste na Twilio)
A função `call-ai-telefone` atende por turnos, dentro dos limites da conta grátis da Twilio: sem som em tempo real, 5 segundos por resposta e 10 passos por chamada. O endereço leva uma chave (`?k=`), guardada na base de dados só como SHA-256; `&s=clinica` muda a empresa.
- Teste: `BD=postgres://... node --test testes/telefone.test.js`, com uma base de dados vazia.
