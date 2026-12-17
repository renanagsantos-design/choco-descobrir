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
