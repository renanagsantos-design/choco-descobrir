#!/usr/bin/env node
/**
 * Lê os dados públicos de vídeos do YouTube SEM a API paga: abre a página do
 * vídeo e tira do JSON embutido o título, o canal, as visualizações, a data,
 * a duração, se o vídeo pode tocar dentro de outro app (embed) e a descrição
 * (onde quase sempre estão os ingredientes).
 *
 * Uso:  node ler-video.mjs [--idioma pt|en|es|fr] <id ou link> ... > semana/videos-<idioma>.json
 *
 * Usado pela rotina semanal do Descobrir (ver ROTINA.md).
 */

export const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36'
// Pula a tela de consentimento de cookies que o YouTube mostra a servidores na Europa.
export const COOKIE = 'SOCS=CAI; CONSENT=YES+1'

export function idDoVideo(s) {
  const t = String(s).trim()
  if (/^[\w-]{11}$/.test(t)) return t
  const m = t.match(/(?:v=|youtu\.be\/|shorts\/|live\/|embed\/)([\w-]{11})/)
  return m ? m[1] : null
}

function extrairJson(html, marcador) {
  const i = html.indexOf(marcador)
  if (i < 0) return null
  const ini = html.indexOf('{', i)
  // Varre chaves respeitando strings, até fechar o objeto de nível 0.
  let prof = 0, emStr = false, esc = false
  for (let j = ini; j < html.length; j++) {
    const c = html[j]
    if (emStr) {
      if (esc) esc = false
      else if (c === '\\') esc = true
      else if (c === '"') emStr = false
      continue
    }
    if (c === '"') emStr = true
    else if (c === '{') prof++
    else if (c === '}' && --prof === 0) return JSON.parse(html.slice(ini, j + 1))
  }
  return null
}

const HL = { pt: 'pt-BR', en: 'en-US', es: 'es-ES', fr: 'fr-FR' }

export async function lerVideo(entrada, idioma = 'pt') {
  const id = idDoVideo(entrada)
  if (!id) return { entrada, erro: 'link inválido' }
  const hl = HL[idioma] ?? 'pt-BR'
  try {
    const res = await fetch(`https://www.youtube.com/watch?v=${id}&hl=${hl}`, {
      headers: { 'User-Agent': UA, 'Accept-Language': `${hl},${idioma};q=0.9`, Cookie: COOKIE },
      signal: AbortSignal.timeout(20000),
    })
    if (!res.ok) return { id, erro: `HTTP ${res.status}` }
    const p = extrairJson(await res.text(), 'ytInitialPlayerResponse')
    if (!p) return { id, erro: 'página sem dados do vídeo' }
    const d = p.videoDetails ?? {}
    const mf = p.microformat?.playerMicroformatRenderer ?? {}
    const status = p.playabilityStatus ?? {}
    return {
      id,
      url: `https://www.youtube.com/watch?v=${id}`,
      titulo: d.title ?? '',
      canal: d.author ?? '',
      visualizacoes: Number(d.viewCount ?? 0),
      duracao_s: Number(d.lengthSeconds ?? 0),
      publicado_em: mf.publishDate ?? mf.uploadDate ?? null,
      idioma_audio: mf.defaultAudioLanguage ?? null,
      // Só entra no app o que toca lá dentro e não é transmissão ao vivo.
      ok: status.status === 'OK' && status.playableInEmbed !== false && !d.isLiveContent,
      motivo: status.status !== 'OK' ? status.reason ?? status.status
        : status.playableInEmbed === false ? 'não permite tocar fora do YouTube'
        : d.isLiveContent ? 'transmissão ao vivo' : undefined,
      descricao: d.shortDescription ?? '',
    }
  } catch (e) {
    return { id, erro: String(e) }
  }
}

/** País que cada canal declara no YouTube (1 unidade da cota a cada 50 canais). Sem declarar, fica de fora. */
export async function paisesDosCanais(ids, chave = process.env.YOUTUBE_API_KEY) {
  const saida = new Map()
  const unicos = [...new Set(ids.filter(Boolean))]
  for (let i = 0; i < unicos.length; i += 50) {
    try {
      const res = await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&maxResults=50' +
        `&id=${unicos.slice(i, i + 50).join(',')}&key=${encodeURIComponent(chave)}`, { signal: AbortSignal.timeout(20000) })
      for (const it of (await res.json()).items ?? []) if (it.snippet?.country) saida.set(it.id, it.snippet.country)
    } catch { /* sem o país do canal a coleta segue */ }
  }
  return saida
}

/** Duração ISO 8601 (PT1H2M3S) em segundos. */
export function isoParaSegundos(iso) {
  const m = String(iso ?? '').match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/)
  if (!m) return 0
  const [, d, h, mi, se] = m.map((x) => Number(x ?? 0))
  return ((d * 24 + h) * 60 + mi) * 60 + se
}

/**
 * Lê vários vídeos pela YouTube Data API v3 (gratuita dentro da cota: 1 unidade
 * a cada 50 vídeos). Usada no GitHub Actions, onde o YouTube barra a leitura da
 * página do vídeo. Devolve o mesmo formato de lerVideo, na ordem dos ids.
 */
export async function lerVideosApi(ids, idioma = 'pt', chave = process.env.YOUTUBE_API_KEY) {
  const hl = HL[idioma] ?? 'pt-BR'
  const porId = new Map()
  for (let i = 0; i < ids.length; i += 50) {
    const lote = ids.slice(i, i + 50)
    const url = 'https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,statistics,status' +
      `&hl=${hl}&maxResults=50&id=${lote.join(',')}&key=${encodeURIComponent(chave)}`
    let res, corpo
    for (let t = 0; t < 3; t++) {
      try {
        res = await fetch(url, { signal: AbortSignal.timeout(20000) })
        corpo = await res.json()
        if (res.ok || res.status < 500) break
      } catch (e) { corpo = { error: { message: String(e) } } }
      await new Promise((r) => setTimeout(r, 2000 * (t + 1)))
    }
    if (!res?.ok) {
      const msg = `API ${res?.status ?? '?'}: ${corpo?.error?.message ?? 'sem resposta'}`
      for (const id of lote) porId.set(id, { id, erro: msg })
      continue
    }
    for (const it of corpo.items ?? []) {
      const sn = it.snippet ?? {}, st = it.status ?? {}
      const vivo = sn.liveBroadcastContent && sn.liveBroadcastContent !== 'none'
      const publico = st.privacyStatus === 'public' && st.uploadStatus === 'processed'
      porId.set(it.id, {
        id: it.id,
        url: `https://www.youtube.com/watch?v=${it.id}`,
        titulo: sn.localized?.title ?? sn.title ?? '',
        canal: sn.channelTitle ?? '',
        canal_id: sn.channelId ?? null,
        visualizacoes: Number(it.statistics?.viewCount ?? 0),
        duracao_s: isoParaSegundos(it.contentDetails?.duration),
        publicado_em: sn.publishedAt ? sn.publishedAt.slice(0, 10) : null,
        idioma_audio: sn.defaultAudioLanguage ?? null,
        ok: publico && st.embeddable !== false && !vivo && !it.contentDetails?.regionRestriction?.blocked?.length,
        motivo: !publico ? 'vídeo não público'
          : st.embeddable === false ? 'não permite tocar fora do YouTube'
          : vivo ? 'transmissão ao vivo'
          : it.contentDetails?.regionRestriction?.blocked?.length ? 'bloqueado em algum país' : undefined,
        descricao: sn.localized?.description ?? sn.description ?? '',
      })
    }
  }
  return ids.map((id) => porId.get(id) ?? { id, erro: 'vídeo não encontrado (removido ou privado)' })
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('ler-video.mjs')) {
  let entradas = process.argv.slice(2)
  let idioma = 'pt'
  const i = entradas.findIndex((a) => a.startsWith('--idioma'))
  if (i >= 0) {
    const a = entradas[i]
    idioma = a.includes('=') ? a.split('=')[1] : entradas[i + 1]
    entradas.splice(i, a.includes('=') ? 1 : 2)
  }
  if (!entradas.length) {
    console.error('Uso: node ler-video.mjs [--idioma pt|en|es|fr] <id ou link> ...')
    process.exit(1)
  }
  const saida = []
  for (const e of entradas) {
    saida.push(await lerVideo(e, idioma))
    await new Promise((r) => setTimeout(r, 400)) // gentil com o YouTube
  }
  process.stdout.write(JSON.stringify(saida, null, 2) + '\n')
}
