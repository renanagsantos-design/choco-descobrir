# choco-descobrir

Feeds semanais de receitas em vídeo para a aba **Descobrir** do app
Chocolateria (Choco App). Um arquivo por idioma:

- [`feed/pt.json`](feed/pt.json) — português
- [`feed/en.json`](feed/en.json) — English
- [`feed/es.json`](feed/es.json) — español
- [`feed/fr.json`](feed/fr.json) — français

Toda semana uma rotina do Claude segue o [`ROTINA.md`](ROTINA.md): busca
vídeos de receitas no YouTube, lê os dados públicos de cada um com
[`ler-video.mjs`](ler-video.mjs) (sem a API paga do YouTube), anota nome,
categoria, dietas, alergênicos e ingredientes, e monta o feed com
[`montar-feed.mjs`](montar-feed.mjs), que recusa qualquer arquivo fora do
formato.

Os vídeos tocam dentro do app pelo player oficial do YouTube, sempre com o
nome do canal e o link para o vídeo original. Nenhum vídeo é baixado ou
hospedado aqui.
