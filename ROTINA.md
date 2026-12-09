# Rotina semanal do Descobrir

Este é o texto que a rotina (tarefa agendada do Claude) segue toda semana. Ela
monta os arquivos que a aba **Descobrir** do app lê, um por idioma. O app não
chama nenhuma API paga e não usa IA para isso: todo o trabalho é feito aqui,
uma vez por semana, dentro do plano do Claude.

## O que entregar

Quatro arquivos, gerados por `montar-feed.mjs` e publicados (commit + push)
neste repositório:

| Arquivo | Quem vê | Buscas em |
|---|---|---|
| `feed/pt.json` | app em português | português do Brasil |
| `feed/en.json` | app em inglês | inglês |
| `feed/es.json` | app em espanhol | espanhol |
| `feed/fr.json` | app em francês | francês |

O app baixa `https://raw.githubusercontent.com/<dono>/choco-descobrir/main/feed/<idioma>.json`.
Se um idioma falhar numa semana, **não apague** o arquivo antigo: publique os
que deram certo e deixe o outro como estava.

## Passo a passo (repita para cada idioma: pt, en, es, fr)

1. **Data e época.** Veja a data de hoje. Use a prateleira de época se alguma
   data cair nas próximas 5 semanas. Datas por idioma:
   - **pt:** Natal, Ano-Novo, Carnaval, Páscoa, Festa Junina, Dia das Mães
     (2º domingo de maio), Dia dos Pais (2º domingo de agosto), Dia das
     Crianças (12/10).
   - **en:** Christmas, New Year, Valentine's Day, Easter, Mother's Day,
     Fourth of July, Halloween, Thanksgiving (4ª quinta de novembro).
   - **es:** Navidad, Reyes (6/1, roscón), Año Nuevo, Semana Santa (torrijas),
     Día de la Madre, Día de Muertos (2/11).
   - **fr:** Noël (bûche), Épiphanie (galette des rois, janeiro), Chandeleur
     (2/2, crêpes), Pâques, Fête des mères.
   Fora disso, use a estação do hemisfério de quem fala o idioma (pt: Brasil;
   en/fr/es: hemisfério norte).

2. **Buscar vídeos** com WebSearch, restrito a `youtube.com`, **no idioma do
   feed**. Umas 4 a 6 buscas por prateleira:
   - **época**;
   - **mais vistos** (receitas do dia a dia: bolo, pão, frango, massa, panqueca);
   - **novidades** (inclua o ano e o mês atuais na busca);
   - **leve**: vegana, vegetariana, sem glúten, sem lactose, low carb/keto,
     rica em proteína, sem açúcar.
   Junte uns 50 links de vídeos (não Shorts, não lives; o montador recusa vídeo com menos de 1 minuto).

3. **Ler os vídeos** (o `--idioma` faz o YouTube responder naquele idioma):
   ```
   node ler-video.mjs --idioma <pt|en|es|fr> <id ou link> ... > semana/videos-<idioma>.json
   ```
   Descarte o que vier com `ok: false` (não toca fora do YouTube, só para
   membros, ao vivo) ou com `erro`. Esse arquivo **não vai para o
   repositório** (está no `.gitignore`): as descrições têm e-mails e links
   dos canais.

4. **Escolher** de 5 a 10 vídeos por prateleira, sem repetir vídeo entre
   prateleiras:
   - **mais vistos**: os de mais visualizações;
   - **novidades**: publicados nos últimos 4 meses, os mais vistos primeiro;
   - **época** e **leve**: equilíbrio entre doce e salgado, e entre dietas.
   Evite clickbait sem receita, vídeo de "cardápio da semana" e vídeo que só
   vende curso ou produto.

5. **Anotar** cada vídeo escolhido em `semana/anotacoes-<idioma>.json`
   (formato abaixo), lendo a `descricao` que o `ler-video` trouxe. **Tudo o
   que aparece para a pessoa fica no idioma do feed** (nome, títulos e
   subtítulos das prateleiras, ingredientes, rendimento):
   - `nome`: o nome da receita, curto e limpo, sem caixa-alta nem emoji
     ("Pavê de Natal", não "PAVÊ - FÁCIL RÁPIDO E DELICIOSO!!!");
   - `categoria`: `doces`, `bolos`, `salgados`, `paes`, `refeicoes` ou `bebidas`
     (esses códigos não se traduzem);
   - `ingredientes`: copie da descrição **só se ela tiver a lista completa**,
     uma linha por ingrediente, no formato "quantidade + nome". **Nunca
     invente** ingrediente nem quantidade. Se a descrição não tem a lista, se
     a lista está pela metade, ou se o canal **proíbe reproduzir a receita
     escrita** (aviso de copyright na descrição), deixe sem `ingredientes`;
   - `rendimento`: só se a descrição disser;
   - `dietas`: só marque o que a lista de ingredientes comprova. Vegana = nada
     de origem animal (nem mel, nem gelatina). Vegetariana = sem carne/peixe e
     sem gelatina. Sem glúten = sem trigo, centeio, cevada e aveia comum.
     Low carb = sem açúcar, farinhas e amidos como base. Proteica = proteína
     é o centro do prato. Sem lista de ingredientes → só o que o título
     garante (ex.: "vegan" no título);
   - `alergenos`: tudo o que a lista mostra: `gluten`, `leite`, `ovo`,
     `amendoim`, `castanhas`, `soja`, `peixe`, `frutos_do_mar`, `gergelim`.
     Na dúvida, marque (é mais seguro esconder do que mostrar errado).

6. **Montar e conferir:**
   ```
   node montar-feed.mjs semana/videos-<idioma>.json semana/anotacoes-<idioma>.json feed/<idioma>.json
   ```
   Se recusar, corrija as anotações e rode de novo. **Não publique** um feed
   que o montador recusou.

7. **Publicar:** commit de `feed/*.json` e `semana/anotacoes-*.json` com a
   mensagem `Descobrir: semana de <data>` e push para `main`.

## Formato de `semana/anotacoes-<idioma>.json`

```json
{
  "prateleiras": [
    { "id": "natal", "titulo": "Para o Natal", "sub": "Clássicos da ceia", "itens": ["<id>", "<id>"] },
    { "id": "mais-vistos", "titulo": "Os mais vistos", "sub": "…", "itens": ["…"] },
    { "id": "novidades", "titulo": "Novidades", "sub": "Publicadas nos últimos meses", "itens": ["…"] },
    { "id": "leve", "titulo": "Leve e do seu jeito", "sub": "Vegano, sem glúten, low carb e com proteína", "itens": ["…"] }
  ],
  "videos": {
    "<id de 11 letras>": {
      "nome": "Pudim de leite condensado",
      "categoria": "doces",
      "dietas": ["vegetariana", "sem_gluten"],
      "alergenos": ["leite", "ovo"],
      "rendimento": "1 forma de 20 cm",
      "ingredientes": ["450 ml de leite", "1 caixinha de leite condensado", "2 ovos", "4 gemas"]
    }
  }
}
```

Os `id` das prateleiras são sempre os mesmos nos 4 idiomas (`natal`,
`mais-vistos`, `novidades`, `leve`; para outra época use um id curto como
`pascoa`, `junina`, `thanksgiving`). Só `titulo` e `sub` mudam de idioma.
A ordem das prateleiras é a ordem na tela: a de época vem primeiro quando
existe. Cada prateleira precisa de pelo menos 3 vídeos.

## Regras que não mudam

- Só vídeos que tocam dentro do app (`ok: true`). O app sempre mostra o canal
  e leva para o YouTube; nunca baixar vídeo nem tirar o crédito.
- Nada de inventar receita: o modo de preparo fica no vídeo.
- **pt:** português do Brasil primeiro. Vídeo de Portugal pode entrar se a
  receita for boa, com o nome adaptado ("natas" → "creme de leite fresco").
- **es:** Espanha e América Latina valem; mantenha o nome que o vídeo usa
  ("patatas" ou "papas").
- **en / fr:** canais de qualquer país do idioma.
