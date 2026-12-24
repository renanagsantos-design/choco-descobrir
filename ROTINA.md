# Rotina semanal do Descobrir

Este é o texto que a rotina (tarefa agendada do Claude, segunda às 7h de
Brasília) segue toda semana. Ela monta os arquivos que a aba **Descobrir** do
app lê, um por idioma. O app não chama nenhuma API paga e não usa IA para isso.

## Como a semana funciona

1. **Domingo à noite (22h de Brasília) — coleta, no GitHub Actions**
   (`.github/workflows/coletar.yml` → `coletar.mjs`). A nuvem da rotina não
   acessa o youtube.com, então a busca e a leitura dos vídeos rodam lá: as
   buscas de `buscas.json` (as de época só para as datas que estão na época,
   ver `ocasioes.mjs`), a leitura de cada vídeo e a gravação de
   `candidatos-<idioma>.json` na branch **`coleta`** (refeita toda semana; as
   descrições vão sem e-mails nem links).
2. **Segunda 7h — curadoria, nesta rotina.** Escolhe, anota e monta os feeds.
   **Não acesse o YouTube nem faça buscas na web**: tudo de que você precisa
   está nos candidatos.
3. **Logo depois do push — aviso no celular, no GitHub Actions**
   (`.github/workflows/avisar.yml` → `avisar.mjs`): cada pessoa que ligou os
   avisos recebe uma receita nova que combina com o que ela gosta.

## O que entregar

| Arquivo | O que é |
|---|---|
| `feed/<idioma>.json` | as prateleiras da semana (pt, en, es, fr) |
| `arquivo/<idioma>.json` | o arquivo geral: tudo o que já foi publicado, com a data em que entrou e a data comemorativa. Nunca apague nada dele: o app mostra esse arquivo no filtro "Datas especiais" (ex.: todos os Natais) |
| `semana/anotacoes-<idioma>.json` | as suas anotações da semana |

Os dois primeiros são escritos pelo `montar-feed.mjs`; você só escreve as
anotações. Se um idioma não fechar, deixe os arquivos dele como estavam e
siga para o próximo.

## Passo a passo (repita para cada idioma: pt, en, es, fr)

1. **Pegar os candidatos da coleta:**
   ```
   git fetch origin coleta
   git show origin/coleta:candidatos-<idioma>.json > semana/candidatos-<idioma>.json
   ```
   Confira o `coletado_em`: se a coleta tem mais de 3 dias ou o arquivo não
   existe, **não publique esse idioma** e diga isso no resumo final.

   Confira também o campo `paises`: `buscar` são os países desta semana (os que têm
   downloads do app, em `com_downloads`, ou o padrão do idioma enquanto não há
   nenhum). Cada candidato traz em `canal_pais` o país do canal e em
   `buscas[].pais` o país onde a busca foi feita.

2. **Datas comemorativas.** O campo `ocasioes_na_epoca` diz quais datas estão
   na época hoje (ex.: `natal` até `2026-12-26`). Para cada uma, monte uma
   prateleira de época com **o id igual ao da data** (`natal`, `ano_novo`,
   `pascoa`, `junina`, `thanksgiving`, `reis`…). No máximo 2 prateleiras de
   época, a data mais próxima primeiro. Datas fora dessa lista **não podem**
   ter prateleira, e receitas delas não entram em prateleira nenhuma (nem em
   "novidades"): elas já estão no arquivo geral e o app mostra em "Datas
   especiais". O montador recusa se você errar.

3. **Escolher** de 5 a 10 vídeos por prateleira, sem repetir vídeo entre
   prateleiras. Cada candidato traz em `buscas[].prateleira` a busca que o
   achou; use isso como guia, não como regra:
   - **época**: os candidatos das buscas daquela data, equilíbrio entre doce
     e salgado;
   - **mais-vistos**: os de mais visualizações (aqui pode repetir vídeo de
     semanas anteriores);
   - **novidades**: publicados nos últimos 4 meses, os mais vistos primeiro;
   - **leve**: equilíbrio entre dietas (vegana, sem glúten, low carb,
     proteica, sem açúcar, sem lactose).
   - **Pelo menos metade dos vídeos da semana tem que ser nova**, isto é, sem
     `ja_publicado_em`. É o que o aviso semanal manda para as pessoas.
   - **Receitas dos países da semana:** pelo menos 3 vídeos de canais
     (`canal_pais`) de cada país de `paises.buscar`, espalhados pelas
     prateleiras, e a maioria do feed vinda desses países. O montador recusa
     se faltar e mostra os candidatos de lá.
   Evite clickbait sem receita, vídeo de "cardápio da semana" e vídeo que só
   vende curso ou produto.

4. **Anotar** cada vídeo escolhido em `semana/anotacoes-<idioma>.json`
   (formato abaixo), lendo a `descricao` do candidato. **Tudo o que aparece
   para a pessoa fica no idioma do feed** (nome, títulos e subtítulos das
   prateleiras, ingredientes, rendimento):
   - `nome`: o nome da receita, curto e limpo, sem caixa-alta nem emoji
     ("Pavê de Natal", não "PAVÊ - FÁCIL RÁPIDO E DELICIOSO!!!");
   - `categoria`: `doces`, `bolos`, `salgados`, `paes`, `refeicoes` ou `bebidas`
     (esses códigos não se traduzem). É ela que diz se o aviso fala em
     "sobremesa", "bolo", "prato"…, então escolha com cuidado;
   - `ocasiao`: o id da data comemorativa quando a receita é típica de uma
     data (rabanada → `natal`, colomba → `pascoa`), **mesmo que ela esteja em
     outra prateleira**. Vídeos da prateleira de época ganham a ocasião
     sozinhos;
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

5. **Montar e conferir:**
   ```
   node montar-feed.mjs semana/candidatos-<idioma>.json semana/anotacoes-<idioma>.json feed/<idioma>.json
   ```
   Ele grava o feed **e** junta os vídeos no `arquivo/<idioma>.json`. Se
   recusar, corrija as anotações e rode de novo. **Não publique** um feed que
   o montador recusou.

6. **Publicar:** commit de `feed/*.json`, `arquivo/*.json` e
   `semana/anotacoes-*.json` com a mensagem `Descobrir: semana de <data>` e
   push para `main`. Os `semana/candidatos-*.json` ficam fora (estão no
   `.gitignore`).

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
    },
    "<outro id>": { "nome": "Rabanada de forno", "categoria": "doces", "ocasiao": "natal", "dietas": [], "alergenos": ["gluten", "leite", "ovo"] }
  }
}
```

Os `id` das prateleiras fixas são sempre os mesmos nos 4 idiomas
(`mais-vistos`, `novidades`, `leve`); as de época usam o id da data. Só
`titulo` e `sub` mudam de idioma. A ordem das prateleiras é a ordem na tela:
a de época vem primeiro. Cada prateleira precisa de pelo menos 3 vídeos.

## Regras que não mudam

- Só vídeos que tocam dentro do app (os candidatos já vêm filtrados). O app
  sempre mostra o canal e leva para o YouTube; nunca baixar vídeo nem tirar
  o crédito.
- Nada de inventar receita: o modo de preparo fica no vídeo.
- **pt:** português do Brasil primeiro. Vídeo de Portugal pode entrar se a
  receita for boa, com o nome adaptado ("natas" → "creme de leite fresco").
- **es:** siga os países de `paises.buscar`, sem deixar a Espanha tomar conta;
  mantenha o nome que o vídeo usa ("patatas" ou "papas", "pastel" ou "torta").
- **en / fr:** canais de qualquer país do idioma.
- Não mexa em `*.mjs`, `buscas.json`, `paises.json`, `avisos-textos.json`, `ROTINA.md`,
  `README.md` nem em `.github/`.
