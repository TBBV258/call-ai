# Agente de chamadas online

Página de chamada com voz no navegador, agente por guião e registo das chamadas. Empresa e dados fictícios.

| Parte | Onde |
| :-- | :-- |
| Página (`site/`) | GitHub Pages, publicada pelo workflow a cada alteração em `main` |
| Agente (`supabase/functions/call-ai`) | Função do Supabase |
| Dados (`supabase/migrations`) | Esquema `call_ai`, no projeto recolixo. Não usa outras tabelas |

- As chaves públicas do Supabase não leem o esquema `call_ai`. Só a função lá chega.
- A área da equipa (`equipa.html`) pede um código. Na base de dados fica só o SHA-256 dele, em `call_ai.acesso`.
- As chamadas são apagadas ao fim de 30 dias, quando entra uma chamada nova.
- Limites contra abusos: 30 chamadas por hora por IP, 500 por dia, 80 falas por chamada.

Para remover tudo do Supabase: apagar a função `call-ai` e correr `drop schema call_ai cascade;`.

Testes: `API=<endereço da função> CODIGO=<código da equipa> node --test testes/api.test.js`
