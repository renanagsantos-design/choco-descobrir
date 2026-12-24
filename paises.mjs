#!/usr/bin/env node
/**
 * Em que países o app tem downloads, para o Descobrir buscar receitas de lá.
 *
 * Fonte: o relatório mensal de instalações por país que a Google Play publica
 * no Cloud Storage da conta (stats/installs/installs_<pacote>_<aaaamm>_country.csv).
 * São só totais por país, sem nenhum dado de pessoa. A conta de serviço do
 * segredo FIREBASE_SERVICE_ACCOUNT precisa ter, na Play Console, a permissão
 * "Ver informações do app e baixar relatórios em massa".
 *
 * Sem acesso ou sem relatório, vale a última lista conferida, em paises.json.
 *
 *   node paises.mjs    # mostra os países que a coleta vai usar
 */
import fs from 'node:fs'

const PACOTE = 'com.chocolateria.erp'
const MAX_PAISES = 4 // por idioma: mais que isso a coleta não cabe no tempo

/** Em que feed entra cada país. País fora da lista não muda a coleta. */
export const IDIOMA_DO_PAIS = {
  BR: 'pt', PT: 'pt', AO: 'pt', MZ: 'pt', CV: 'pt',
  MX: 'es', AR: 'es', ES: 'es', CO: 'es', CL: 'es', PE: 'es', UY: 'es', PY: 'es', BO: 'es', EC: 'es', VE: 'es',
  CR: 'es', GT: 'es', DO: 'es', PA: 'es', SV: 'es', HN: 'es', NI: 'es', PR: 'es',
  US: 'en', GB: 'en', CA: 'en', AU: 'en', IE: 'en', NZ: 'en', IN: 'en', ZA: 'en', NG: 'en', PH: 'en',
  FR: 'fr', BE: 'fr', CH: 'fr', SN: 'fr', CI: 'fr', MA: 'fr', TN: 'fr', DZ: 'fr',
}

/** Lê o CSV da Play (UTF-16) e soma as instalações ativas e novas de cada país. */
export function lerCsvPaises(buffer) {
  const utf16 = buffer[0] === 0xff && buffer[1] === 0xfe
  const linhas = buffer.toString(utf16 ? 'utf16le' : 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean)
  const cab = (linhas.shift() ?? '').split(',').map((c) => c.trim())
  const iPais = cab.indexOf('Country')
  const iNovas = cab.indexOf('Daily User Installs') >= 0 ? cab.indexOf('Daily User Installs') : cab.indexOf('Daily Device Installs')
  const iAtivas = cab.indexOf('Active Device Installs')
  if (iPais < 0 || (iNovas < 0 && iAtivas < 0)) throw new Error('relatório da Play em formato desconhecido')
  const novas = {}, ativas = {}
  for (const l of linhas) {
    const c = l.split(',')
    const pais = c[iPais]?.trim().toUpperCase()
    if (!/^[A-Z]{2}$/.test(pais ?? '')) continue
    novas[pais] = (novas[pais] ?? 0) + (Number(c[iNovas]) || 0)
    ativas[pais] = Math.max(ativas[pais] ?? 0, Number(c[iAtivas]) || 0)
  }
  return Object.fromEntries(Object.keys(novas).map((p) => [p, Math.max(novas[p], ativas[p])]).filter(([, n]) => n > 0))
}

/** Países com download de cada idioma, do maior para o menor; sem nenhum, os do padrão. */
export function paisesPorIdioma(instalacoes, padrao) {
  const saida = {}
  for (const idioma of Object.keys(padrao)) {
    const com = Object.entries(instalacoes)
      .filter(([p]) => IDIOMA_DO_PAIS[p] === idioma)
      .sort((a, b) => b[1] - a[1]).map(([p]) => p)
    saida[idioma] = { com_downloads: com.slice(0, MAX_PAISES), buscar: (com.length ? com : padrao[idioma]).slice(0, MAX_PAISES) }
  }
  return saida
}

async function baixarDaPlay(balde, hoje) {
  const { cert } = await import('firebase-admin/app')
  const { access_token } = await cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)).getAccessToken()
  const total = {}
  let achou = false
  // Este mês e os dois anteriores: no começo do mês o relatório novo ainda não existe.
  for (let i = 0; i < 3; i++) {
    const d = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1)
    const nome = `stats/installs/installs_${PACOTE}_${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}_country.csv`
    const res = await fetch(`https://storage.googleapis.com/storage/v1/b/${balde}/o/${encodeURIComponent(nome)}?alt=media`, {
      headers: { Authorization: `Bearer ${access_token}` }, signal: AbortSignal.timeout(20000),
    })
    if (res.status === 404) continue
    if (!res.ok) throw new Error(`relatório da Play: HTTP ${res.status}${res.status === 403 ? ' (falta liberar a conta de serviço na Play Console)' : ''}`)
    achou = true
    for (const [p, n] of Object.entries(lerCsvPaises(Buffer.from(await res.arrayBuffer())))) total[p] = (total[p] ?? 0) + n
  }
  if (!achou) throw new Error('nenhum relatório de instalações nos últimos 3 meses')
  return total
}

/** Países para a coleta desta semana. Nunca falha: na dúvida, usa paises.json. */
export async function paisesDaSemana(hoje = new Date()) {
  const cfg = JSON.parse(fs.readFileSync(new URL('./paises.json', import.meta.url), 'utf8'))
  if (process.env.FIREBASE_SERVICE_ACCOUNT && cfg.balde_play) {
    try {
      return { fonte: 'play', paises: paisesPorIdioma(await baixarDaPlay(cfg.balde_play, hoje), cfg.padrao) }
    } catch (e) {
      console.log(`::warning::Países pela lista guardada em paises.json (${cfg.conferido_em}): ${e.message ?? e}`)
    }
  }
  return { fonte: `paises.json de ${cfg.conferido_em}`, paises: paisesPorIdioma(Object.fromEntries(cfg.com_downloads.map((p, i) => [p, cfg.com_downloads.length - i])), cfg.padrao) }
}

if (process.argv[1]?.endsWith('paises.mjs')) console.log(JSON.stringify(await paisesDaSemana(), null, 2))
