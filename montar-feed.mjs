#!/usr/bin/env node
/**
 * Monta o feed do Descobrir que o app lê.
 *
 *   node montar-feed.mjs <videos.json> <anotacoes.json> <saida.json>
 *
 * - videos.json: saída de `ler-video.mjs` (dados públicos de cada vídeo).
 * - anotacoes.json: o que a rotina decidiu sobre cada vídeo (nome limpo,
 *   categoria, dietas, alergênicos, ingredientes copiados da descrição) e as
 *   prateleiras da semana. Formato em ROTINA.md.
 *
 * Recusa o feed (sai com erro, não grava) se algo estiver fora do formato:
 * a rotina nunca publica um arquivo que o app não consiga ler.
 */
import fs from 'node:fs'

export const CATEGORIAS = ['doces', 'bolos', 'salgados', 'paes', 'refeicoes', 'bebidas']
export const DIETAS = ['vegana', 'vegetariana', 'sem_gluten', 'sem_lactose', 'low_carb', 'proteica', 'sem_acucar']
export const ALERGENOS = ['gluten', 'leite', 'ovo', 'amendoim', 'castanhas', 'soja', 'peixe', 'frutos_do_mar', 'gergelim']

function falhar(msg) {
  console.error('✗ ' + msg)
  process.exit(1)
}

export function montarFeed(videos, anot, { idioma = 'pt', agora = new Date() } = {}) {
  const porId = new Map(videos.map((v) => [v.id, v]))
  const erros = []
  const saida = {}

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
    const ings = (a.ingredientes ?? []).map((s) => String(s).trim()).filter(Boolean)
    saida[id] = {
      id,
      nome: a.nome.trim(),
      titulo: v.titulo,
      canal: v.canal,
      url: v.url,
      visualizacoes: v.visualizacoes,
      publicado_em: v.publicado_em,
      duracao_min: Math.max(1, Math.round(v.duracao_s / 60)),
      categoria: a.categoria,
      dietas: a.dietas ?? [],
      alergenos: a.alergenos ?? [],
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
    return { id: p.id, titulo: p.titulo, ...(p.sub ? { sub: p.sub } : {}), itens }
  })
  if (!prateleiras.length) erros.push('nenhuma prateleira')

  if (erros.length) return { erros }
  return {
    feed: {
      versao: 1,
      idioma,
      gerado_em: agora.toISOString(),
      prateleiras,
      videos: saida,
    },
  }
}

if (process.argv[1]?.endsWith('montar-feed.mjs')) {
  const [vPath, aPath, outPath] = process.argv.slice(2)
  if (!vPath || !aPath || !outPath) falhar('uso: node montar-feed.mjs <videos.json> <anotacoes.json> <saida.json>')
  const videos = JSON.parse(fs.readFileSync(vPath, 'utf8'))
  const anot = JSON.parse(fs.readFileSync(aPath, 'utf8'))
  const idioma = outPath.match(/([a-z]{2})\.json$/)?.[1] ?? 'pt'
  const { feed, erros } = montarFeed(videos, anot, { idioma })
  if (erros) falhar(`feed recusado:\n  - ${erros.join('\n  - ')}`)
  fs.writeFileSync(outPath, JSON.stringify(feed, null, 2) + '\n')
  const n = Object.keys(feed.videos).length
  console.log(`✓ ${outPath}: ${feed.prateleiras.length} prateleiras, ${n} vídeos, ` +
    `${Object.values(feed.videos).filter((v) => v.receita).length} com ingredientes`)
}
