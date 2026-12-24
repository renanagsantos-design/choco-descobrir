#!/usr/bin/env node
/**
 * Monta o feed do Descobrir que o app lê.
 *
 *   node montar-feed.mjs <videos.json> <anotacoes.json> <saida.json> [--arquivo arquivo/<idioma>.json] [--hoje aaaa-mm-dd]
 *
 * - videos.json: candidatos da coleta (`coleta/candidatos-<idioma>.json`) ou a
 *   saída de `ler-video.mjs` (dados públicos de cada vídeo).
 * - anotacoes.json: o que a rotina decidiu sobre cada vídeo (nome limpo,
 *   categoria, dietas, alergênicos, ingredientes copiados da descrição) e as
 *   prateleiras da semana. Formato em ROTINA.md.
 *
 * Recusa o feed (sai com erro, não grava) se algo estiver fora do formato:
 * a rotina nunca publica um arquivo que o app não consiga ler.
 *
 * Datas comemorativas (ocasioes.mjs): a prateleira cujo id é uma data (natal,
 * pascoa…) só passa se a data estiver na época, e cada vídeo dela ganha
 * `ocasiao`. Vídeo de uma data que já passou não entra em prateleira
 * nenhuma, nem em "novidades".
 *
 * Arquivo geral (arquivo/<idioma>.json): todo vídeo que já foi publicado fica
 * lá para sempre, com a data em que entrou e a ocasião. É dali que o app monta
 * o filtro "Datas especiais" e que o aviso semanal sabe o que é novo.
 */
import fs from 'node:fs'
import path from 'node:path'
import { ocasioesDoIdioma, ocasiaoAtiva, janelaOcasiao, isoLocal } from './ocasioes.mjs'

export const CATEGORIAS = ['doces', 'bolos', 'salgados', 'paes', 'refeicoes', 'bebidas']
export const DIETAS = ['vegana', 'vegetariana', 'sem_gluten', 'sem_lactose', 'low_carb', 'proteica', 'sem_acucar']
export const ALERGENOS = ['gluten', 'leite', 'ovo', 'amendoim', 'castanhas', 'soja', 'peixe', 'frutos_do_mar', 'gergelim']

function falhar(msg) {
  console.error('✗ ' + msg)
  process.exit(1)
}

export function montarFeed(videos, anot, { idioma = 'pt', agora = new Date(), arquivo = null, paises = null } = {}) {
  const porId = new Map(videos.map((v) => [v.id, v]))
  const erros = []
  const saida = {}
  const datas = ocasioesDoIdioma(idioma)
  // Vídeos das prateleiras de época herdam a ocasião da prateleira.
  const ocasiaoDaPrateleira = {}
  for (const p of anot.prateleiras ?? []) {
    if (datas.includes(p.id)) for (const id of p.itens ?? []) ocasiaoDaPrateleira[id] ??= p.id
  }

  for (const [id, a] of Object.entries(anot.videos ?? {})) {
    const v = porId.get(id)
    if (!v) { erros.push(`${id}: não está no videos.json`); continue }
    if (v.erro || !v.ok) { erros.push(`${id}: vídeo não pode tocar no app (${v.erro ?? v.motivo})`); continue }
    if (v.duracao_s < 60) { erros.push(`${id}: vídeo curto demais (${v.duracao_s}s, provável Short) — troque por outro`); continue }
    if (!a.nome?.trim()) erros.push(`${id}: falta nome`)
    if (!CATEGORIAS.includes(a.categoria)) erros.push(`${id}: categoria "${a.categoria}" inválida`)
    for (const t of a.dietas ?? []) if (!DIETAS.includes(t)) erros.push(`${id}: dieta "${t}" inválida`)
    for (const t of a.alergenos ?? []) if (!ALERGENOS.includes(t)) erros.push(`${id}: alergênico "${t}" inválido`)
    if ((a.dietas ?? []).includes('vegana') && (a.alergenos ?? []).some((x) => ['leite', 'ovo', 'peixe', 'frutos_do_mar'].includes(x))) {
      erros.push(`${id}: marcado vegano mas tem alergênico de origem animal`)
    }
    const ocasiao = a.ocasiao ?? ocasiaoDaPrateleira[id]
    if (ocasiao && !datas.includes(ocasiao)) erros.push(`${id}: ocasião "${ocasiao}" não existe em ${idioma} (use: ${datas.join(', ')})`)
    else if (ocasiao && !ocasiaoAtiva(ocasiao, idioma, agora)) erros.push(`${id}: é de ${ocasiao}, que não está na época — fica só no arquivo, tire das prateleiras`)
    const ings = (a.ingredientes ?? []).map((s) => String(s).trim()).filter(Boolean)
    saida[id] = {
      id,
      nome: a.nome.trim(),
      titulo: v.titulo,
      canal: v.canal,
      // País que o canal declara: o app mostra primeiro as receitas do país da pessoa.
      ...(v.canal_pais ? { pais: v.canal_pais } : {}),
      url: v.url,
      visualizacoes: v.visualizacoes,
      publicado_em: v.publicado_em,
      duracao_min: Math.max(1, Math.round(v.duracao_s / 60)),
      categoria: a.categoria,
      dietas: a.dietas ?? [],
      alergenos: a.alergenos ?? [],
      ...(ocasiao ? { ocasiao } : {}),
      entrou_em: arquivo?.videos?.[id]?.entrou_em ?? isoLocal(agora),
      // Sem ingredientes = a rotina não leu a lista; o app trata como "não conferido".
      ...(ings.length ? { receita: { ingredientes: ings, ...(a.rendimento ? { rendimento: a.rendimento } : {}) } } : {}),
    }
  }

  const prateleiras = (anot.prateleiras ?? []).map((p) => {
    if (!p.id || !p.titulo) erros.push(`prateleira sem id/título: ${JSON.stringify(p).slice(0, 80)}`)
    const itens = (p.itens ?? []).filter((id) => {
      if (!saida[id]) { erros.push(`prateleira ${p.id}: vídeo ${id} sem anotação válida`); return false }
      return true
    })
    if (itens.length < 3) erros.push(`prateleira ${p.id}: precisa de pelo menos 3 vídeos (tem ${itens.length})`)
    const epoca = datas.includes(p.id) ? janelaOcasiao(p.id, idioma, agora) : null
    if (epoca && !ocasiaoAtiva(p.id, idioma, agora)) erros.push(`prateleira ${p.id}: a data não está na época (vai de ${isoLocal(epoca.ini)} a ${isoLocal(epoca.fim)})`)
    return {
      id: p.id, titulo: p.titulo, ...(p.sub ? { sub: p.sub } : {}),
      // O app esconde a prateleira de época a partir deste dia, mesmo se a rotina falhar.
      ...(epoca ? { ocasiao: p.id, ate: isoLocal(epoca.fim) } : {}),
      itens,
    }
  })
  if (!prateleiras.length) erros.push('nenhuma prateleira')

  erros.push(...conferirPaises(videos, prateleiras, paises))

  if (erros.length) return { erros }
  return {
    arquivo: juntarNoArquivo(arquivo, saida, idioma, agora),
    feed: {
      versao: 1,
      idioma,
      gerado_em: agora.toISOString(),
      prateleiras,
      videos: saida,
    },
  }
}

/**
 * Confere se as receitas da semana vêm dos países onde o app tem downloads
 * (campo `paises` dos candidatos): pelo menos 3 de cada um, ou todas as que a
 * coleta achou se vierem menos. Coleta antiga, sem o campo, passa direto.
 */
const MIN_POR_PAIS = 3
export function conferirPaises(videos, prateleiras, paises) {
  if (!paises?.buscar?.length || !videos.some((v) => v.canal_pais)) return []
  const nasPrateleiras = new Set(prateleiras.flatMap((p) => p.itens))
  return paises.buscar.flatMap((pais) => {
    const deLa = videos.filter((v) => v.canal_pais === pais)
    const tem = deLa.filter((v) => nasPrateleiras.has(v.id)).length
    const precisa = Math.min(MIN_POR_PAIS, deLa.length)
    return tem < precisa ? [`país ${pais}: ${tem} receita(s) de canais de lá, precisa de ${precisa} (candidatos: ${deLa.slice(0, 8).map((v) => v.id).join(', ')})`] : []
  })
}

/**
 * Junta os vídeos da semana no arquivo geral. Quem já estava mantém a data em
 * que entrou; visualizações e anotações são atualizadas.
 */
export function juntarNoArquivo(arquivo, videosDaSemana, idioma, agora = new Date()) {
  const videos = { ...(arquivo?.videos ?? {}) }
  for (const [id, v] of Object.entries(videosDaSemana)) {
    const antes = videos[id]
    videos[id] = { ...antes, ...v, ...(antes?.ocasiao && !v.ocasiao ? { ocasiao: antes.ocasiao } : {}), entrou_em: antes?.entrou_em ?? v.entrou_em }
  }
  return { versao: 1, idioma, atualizado_em: agora.toISOString(), videos }
}

function lerJson(p, padrao) {
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : padrao
}

if (process.argv[1]?.endsWith('montar-feed.mjs')) {
  const a = process.argv.slice(2)
  const opc = (n) => { const i = a.indexOf(n); if (i < 0) return undefined; const v = a[i + 1]; a.splice(i, 2); return v }
  const hoje = opc('--hoje')
  let arqPath = opc('--arquivo')
  const [vPath, aPath, outPath] = a
  if (!vPath || !aPath || !outPath) falhar('uso: node montar-feed.mjs <videos.json> <anotacoes.json> <saida.json> [--arquivo arquivo/<idioma>.json] [--hoje aaaa-mm-dd]')
  const bruto = JSON.parse(fs.readFileSync(vPath, 'utf8'))
  const videos = Array.isArray(bruto) ? bruto : bruto.videos
  const anot = JSON.parse(fs.readFileSync(aPath, 'utf8'))
  const idioma = outPath.match(/([a-z]{2})\.json$/)?.[1] ?? 'pt'
  arqPath ??= path.join(path.dirname(path.resolve(outPath)), '..', 'arquivo', `${idioma}.json`)
  const agora = hoje ? new Date(`${hoje}T12:00:00`) : new Date()
  const { feed, arquivo, erros } = montarFeed(videos, anot, { idioma, agora, arquivo: lerJson(arqPath, null), paises: bruto.paises ?? null })
  if (erros) falhar(`feed recusado:\n  - ${erros.join('\n  - ')}`)
  fs.writeFileSync(outPath, JSON.stringify(feed, null, 2) + '\n')
  fs.mkdirSync(path.dirname(arqPath), { recursive: true })
  fs.writeFileSync(arqPath, JSON.stringify(arquivo, null, 2) + '\n')
  console.log(`✓ arquivo ${path.relative(process.cwd(), arqPath)}: ${Object.keys(arquivo.videos).length} vídeos no total`)
  const n = Object.keys(feed.videos).length
  console.log(`✓ ${outPath}: ${feed.prateleiras.length} prateleiras, ${n} vídeos, ` +
    `${Object.values(feed.videos).filter((v) => v.receita).length} com ingredientes`)
}
