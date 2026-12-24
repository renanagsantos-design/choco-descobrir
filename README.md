# choco-descobrir

Feeds semanais de receitas em vídeo para a aba **Descobrir** do app
Chocolateria (Choco App). Por idioma (pt, en, es, fr):

- `feed/<idioma>.json` — as prateleiras da semana;
- `arquivo/<idioma>.json` — tudo o que já foi publicado, com a data
  comemorativa de cada receita (o app usa no filtro "Datas especiais").

## A semana

| Quando (Brasília) | Onde | O quê |
|---|---|---|
| Domingo 22h | GitHub Actions ([`coletar.yml`](.github/workflows/coletar.yml)) | [`coletar.mjs`](coletar.mjs) faz as buscas de [`buscas.json`](buscas.json) no YouTube, lê cada vídeo com [`ler-video.mjs`](ler-video.mjs) (sem a API paga) e grava os candidatos na branch `coleta` |
| Segunda 7h | Rotina do Claude | segue o [`ROTINA.md`](ROTINA.md): escolhe, anota e monta o feed com [`montar-feed.mjs`](montar-feed.mjs), que recusa qualquer arquivo fora do formato ou receita fora de época |
| Logo depois | GitHub Actions ([`avisar.yml`](.github/workflows/avisar.yml)) | [`avisar.mjs`](avisar.mjs) manda a cada pessoa que ligou os avisos uma receita nova que combina com ela (Firebase Cloud Messaging) |

As datas comemorativas de cada idioma e a janela em que cada uma aparece
estão em [`ocasioes.mjs`](ocasioes.mjs) (o app tem uma cópia em
`src/lib/ocasioes.ts`).

## Países

A coleta busca nos países onde o app tem downloads. [`paises.mjs`](paises.mjs)
lê o relatório de instalações por país da Google Play (só totais, sem dado de
pessoa). Para isso, a conta de serviço do segredo `FIREBASE_SERVICE_ACCOUNT`
precisa da permissão "Ver informações do app e baixar relatórios em massa" na
Play Console. Sem ela, vale a lista conferida à mão em
[`paises.json`](paises.json). O `montar-feed.mjs` recusa a semana que não tem
receitas de canais desses países.

## Chave do Firebase para os avisos

O `avisar.yml` precisa do segredo `FIREBASE_SERVICE_ACCOUNT` neste
repositório: o JSON de uma conta de serviço do projeto Firebase do app, com
acesso ao Firestore e ao Cloud Messaging. Sem ele, o robô roda e não envia
nada.

Os vídeos tocam dentro do app pelo player oficial do YouTube, sempre com o
nome do canal e o link para o vídeo original. Nenhum vídeo é baixado ou
hospedado aqui.
