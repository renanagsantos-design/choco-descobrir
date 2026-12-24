#!/usr/bin/env node
/**
 * Coleta da semana (roda no GitHub Actions, domingo à noite).
 *
 * A nuvem onde a rotina do Claude roda não acessa o youtube.com. Então a parte
 * que precisa do YouTube roda aqui: faz as buscas de buscas.json (as de época
 * só para as datas que estão na época, ver ocasioes.mjs), lê cada vídeo com
 * ler-video.mjs e grava os candidatos de cada idioma. Na segunda de manhã a
 * rotina só escolhe e anota, lendo esses arquivos — sem acessar o YouTube.
 *
 * As buscas são feitas em cada país onde o app tem downloads (paises.mjs), com
 * as palavras de lá quando buscas.json tem (`por_pais`).
 *
 *   node coletar.mjs [--saida coleta] [--idiomas pt,en,es,fr] [--hoje 2026-12-17]
 *
 * As descrições saem sem e-mails nem links: o arquivo fica público no
 * GitHub (branch `coleta`, refeita a cada semana).
 */
import fs from 'node:fs'
import path from 'node:path'
import { lerVideo, lerVideosApi, paisesDosCanais, UA, COOKIE } from './ler-video.mjs'
import { ocasioesAtivas, isoLocal } from './ocasioes.mjs'
import { paisesDaSemana } from './paises.mjs'

/** Busca extra num país sem palavras próprias em buscas.json. */
const TIPICAS = { pt: 'receitas típicas {pais}', en: 'popular recipes {pais}', es: 'recetas típicas {pais}', fr: 'recettes populaires {pais}' }
const nomePais = (id, idioma) => new Intl.DisplayNames([idioma], { type: 'region' }).of(id)
const MESES = {
  pt: ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'],
  en: ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'],
  es: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
  fr: ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'],
}
// Filtro do YouTube: só vídeos; e só vídeos deste mês (para "novidades").
const SP_VIDEOS = 'EgIQAQ%253D%253D'
const SP_VIDEOS_DO_MES = 'EgQIBBAB'
const POR_BUSCA = 8
// Quantos candidatos cada prateleira leva para a rotina escolher (5 a 10 entram).
const COTA = { epoca: 36, 'mais-vistos': 22, novidades: 20, leve: 26 }
const espera = (ms) => new Promise((r) => setTimeout(r, ms))

/** O YouTube às vezes corta a conexão no meio: tenta de novo com espera crescente. */
async function comNovaTentativa(fn, vezes = 4) {
  let erro
  for (let i = 0; i < vezes; i++) {
    try { return await fn() } catch (e) { erro = e; await espera(2000 * (i + 1)) }
  }
  throw erro
}

function args() {
  const a = process.argv.slice(2)
  const val = (n) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : undefined }
  const hoje = val('--hoje')
  return {
    saida: val('--saida') ?? 'coleta',
    idiomas: (val('--idiomas') ?? 'pt,en,es,fr').split(','),
    hoje: hoje ? new Date(...hoje.split('-').map((n, i) => Number(n) - (i === 1 ? 1 : 0))) : new Date(),
  }
}

function duracaoS(txt) {
  if (!txt) return 0
  return txt.split(':').map(Number).reduce((s, n) => s * 60 + n, 0)
}

function extrairInitialData(html) {
  const i = html.indexOf('var ytInitialData = ')
  if (i < 0) return null
  const j = html.indexOf(';</script>', i)
  try { return JSON.parse(html.slice(i + 20, j)) } catch { return null }
}

export async function buscar(q, idioma, regiao, sp = SP_VIDEOS) {
  const hl = `${idioma}-${regiao}`
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=${sp}&hl=${hl}&gl=${regiao}`
  const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': `${hl},${idioma};q=0.9`, Cookie: COOKIE }, signal: AbortSignal.timeout(20000) })
  if (!res.ok) throw new Error(`busca "${q}": HTTP ${res.status}`)
  const dados = extrairInitialData(await res.text())
  if (!dados) throw new Error(`busca "${q}": página sem resultados (bloqueio ou consentimento?)`)
  const achados = []
  const anda = (o) => {
    if (!o || typeof o !== 'object') return
    if (o.videoRenderer) { achados.push(o.videoRenderer); return }
    for (const k in o) anda(o[k])
  }
  anda(dados)
  return achados
    .map((v) => ({ id: v.videoId, titulo: v.title?.runs?.[0]?.text ?? '', duracao_s: duracaoS(v.lengthText?.simpleText) }))
    // Sem duração = ao vivo; menos de 90 s = Short; mais de 45 min = live gravada / compilado.
    .filter((v) => v.id && v.duracao_s >= 90 && v.duracao_s <= 45 * 60)
}

/** Tira e-mails e links: o arquivo é público e a rotina só precisa do texto da receita. */
export function limparDescricao(s) {
  return String(s ?? '')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[e-mail]')
    .replace(/https?:\/\/\S+/g, '[link]')
    .replace(/\n{3,}/g, '\n\n')
    .slice(0, 4000)
}

async function coletarIdioma(idioma, cfg, hoje, arquivo, paises) {
  const ativas = ocasioesAtivas(idioma, hoje)
  const mes = MESES[idioma][hoje.getMonth()]
  const grupos = []
  for (const [n, pais] of paises.buscar.entries()) {
    const la = cfg.por_pais?.[pais]
    for (const o of ativas) for (const q of la?.epoca?.[o.id] ?? cfg.epoca[o.id] ?? []) grupos.push({ prateleira: o.id, q, pais })
    for (const p of ['mais-vistos', 'novidades', 'leve']) {
      for (const q of la?.[p] ?? cfg[p] ?? []) grupos.push({ prateleira: p, q: q.replace('{mes}', mes).replace('{ano}', hoje.getFullYear()), pais })
    }
    if (n > 0 && !la) grupos.push({ prateleira: 'mais-vistos', q: TIPICAS[idioma].replace('{pais}', nomePais(pais, idioma)), pais })
  }

  const candidatos = new Map()
  const falhas = []
  for (const g of grupos) {
    try {
      const achados = await comNovaTentativa(() => buscar(g.q, idioma, g.pais, g.prateleira === 'novidades' ? SP_VIDEOS_DO_MES : SP_VIDEOS))
      for (const [posicao, v] of achados.slice(0, POR_BUSCA).entries()) {
        const c = candidatos.get(v.id) ?? { id: v.id, posicao, buscas: [] }
        c.buscas.push({ prateleira: g.prateleira, q: g.q, pais: g.pais })
        candidatos.set(v.id, c)
      }
    } catch (e) {
      falhas.push(`${g.q}: ${e.cause?.code ?? e.message ?? e}`)
    }
    await espera(700)
  }
  console.log(`  ${idioma}: ${grupos.length} buscas, ${candidatos.size} vídeos achados, ${falhas.length} buscas falharam${falhas.length ? ' (ex.: ' + falhas[0] + ')' : ''}`)
  if (!candidatos.size) throw new Error(`${idioma}: nenhuma busca trouxe vídeo (${falhas.slice(0, 2).join('; ')})`)

  // Cota por prateleira (a de época conta junta) e por país. Entram primeiro os
  // primeiros resultados de cada busca, para nenhuma busca ocupar a cota sozinha.
  const usados = {}
  const escolhidos = [...candidatos.values()].sort((a, b) => a.posicao - b.posicao).filter((c) => {
    const p = ativas.some((o) => o.id === c.buscas[0].prateleira) ? 'epoca' : c.buscas[0].prateleira
    const chave = `${p}/${c.buscas[0].pais}`
    usados[chave] = (usados[chave] ?? 0) + 1
    return usados[chave] <= Math.max(8, Math.ceil((COTA[p] ?? 20) / paises.buscar.length))
  })

  const videos = []
  let lidos = 0, erros = 0
  // Com a chave da API (GitHub Actions) lê tudo de uma vez; sem ela, abre a página de cada vídeo.
  const daApi = process.env.YOUTUBE_API_KEY ? await lerVideosApi(escolhidos.map((c) => c.id), idioma) : null
  if (daApi) console.log(`  ${idioma}: ${daApi.length} vídeos lidos pela API (${daApi.filter((v) => v.erro).length} com erro${daApi.find((v) => v.erro) ? ', ex.: ' + daApi.find((v) => v.erro).erro : ''})`)
  const dosCanais = daApi ? await paisesDosCanais(daApi.map((v) => v.canal_id)) : new Map()
  for (const [n, c] of escolhidos.entries()) {
    let v = daApi?.[n]
    if (!v) {
      v = await lerVideo(c.id, idioma)
      if (v.erro && /fetch failed|HTTP 5|HTTP 429/.test(v.erro)) { await espera(3000); v = await lerVideo(c.id, idioma) }
      await espera(400)
    }
    lidos++
    if (v.erro) erros++
    if (!daApi && lidos % 20 === 0) console.log(`  ${idioma}: ${lidos}/${escolhidos.length} vídeos lidos (${erros} com erro)`)
    if (v.erro || !v.ok || v.duracao_s < 60) continue
    const { canal_id, ...dados } = v
    const canalPais = dosCanais.get(canal_id)
    videos.push({
      ...dados,
      ...(canalPais ? { canal_pais: canalPais } : {}),
      descricao: limparDescricao(v.descricao),
      buscas: c.buscas,
      ...(arquivo?.videos?.[c.id] ? { ja_publicado_em: arquivo.videos[c.id].entrou_em } : {}),
    })
  }
  const recusas = {}
  for (const v of (daApi ?? [])) if (!v.erro && !v.ok) recusas[v.motivo] = (recusas[v.motivo] ?? 0) + 1
  if (Object.keys(recusas).length) console.log(`  ${idioma}: recusados:`, JSON.stringify(recusas))
  return {
    versao: 1,
    idioma,
    coletado_em: new Date().toISOString(),
    hoje: isoLocal(hoje),
    paises,
    ocasioes_na_epoca: ativas.map((o) => ({ id: o.id, data: isoLocal(o.data), ate: isoLocal(o.fim) })),
    falhas,
    videos,
  }
}

if (process.argv[1]?.endsWith('coletar.mjs')) {
  const { saida, idiomas, hoje } = args()
  const buscas = JSON.parse(fs.readFileSync(new URL('./buscas.json', import.meta.url), 'utf8'))
  fs.mkdirSync(saida, { recursive: true })
  const { fonte, paises } = await paisesDaSemana(hoje)
  console.log(`Países (${fonte}):`, idiomas.map((l) => `${l}=${paises[l].buscar.join('+')}`).join(' '))
  let ok = 0
  for (const idioma of idiomas) {
    try {
      const arqPath = new URL(`./arquivo/${idioma}.json`, import.meta.url)
      const arquivo = fs.existsSync(arqPath) ? JSON.parse(fs.readFileSync(arqPath, 'utf8')) : null
      const r = await coletarIdioma(idioma, buscas[idioma], hoje, arquivo, paises[idioma])
      fs.writeFileSync(path.join(saida, `candidatos-${idioma}.json`), JSON.stringify(r, null, 2) + '\n')
      console.log(`✓ ${idioma}: ${r.videos.length} vídeos (época: ${r.ocasioes_na_epoca.map((o) => o.id).join(', ') || 'nenhuma'})` +
        (r.falhas.length ? ` — ${r.falhas.length} buscas falharam` : ''))
      ok++
    } catch (e) {
      console.error(`✗ ${idioma}: ${e.message ?? e}`)
    }
  }
  if (!ok) process.exit(1)
}
