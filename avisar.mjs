#!/usr/bin/env node
/**
 * Aviso de receitas novas (roda no GitHub Actions logo depois que a rotina
 * publica os feeds, e de novo na segunda às 10h de Brasília como reserva).
 *
 * Para cada pessoa que ligou os avisos no app (`users/{uid}.avisos` no
 * Firestore), escolhe UMA receita que entrou no Descobrir nos últimos 7 dias,
 * que serve pro jeito de comer dela (dietas e alergias, mesma regra do app) e
 * que ela ainda não recebeu. Prefere as categorias que ela marcou como
 * "gosto de fazer"; entre elas, a mais vista. Manda um push pelo Firebase
 * Cloud Messaging; tocar no aviso abre o vídeo no app.
 *
 * No máximo 1 aviso a cada 6 dias por pessoa. Token que o Firebase diz que
 * morreu (app desinstalado) é desligado.
 *
 *   node avisar.mjs                         # de verdade (precisa de FIREBASE_SERVICE_ACCOUNT)
 *   node avisar.mjs --simular pessoas.json  # mostra o que mandaria, sem Firebase
 *   [--hoje aaaa-mm-dd]
 */
import fs from 'node:fs'
import { ocasiaoAtiva, isoLocal } from './ocasioes.mjs'

const IDIOMAS = ['pt', 'en', 'es', 'fr']
const DIAS_NOVA = 7
const DIAS_ENTRE_AVISOS = 6
const GUARDA_AVISADOS = 80
const TEXTOS = JSON.parse(fs.readFileSync(new URL('./avisos-textos.json', import.meta.url), 'utf8'))

const lerJson = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'))
const preenche = (s, vars) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''))

/** Mesma regra do app (src/lib/descobrir.ts → serveProPerfil). */
export function serve(v, p) {
  if (!(p.dietas ?? []).every((d) => v.dietas.includes(d))) return false
  if ((p.alergias ?? []).length) {
    if (!v.receita) return false
    if (p.alergias.some((a) => v.alergenos.includes(a))) return false
  }
  return true
}

/** Receitas que entraram nos últimos 7 dias e estão no feed atual e na época. */
export function receitasNovas(idioma, hoje) {
  const feed = lerJson(`./feed/${idioma}.json`)
  const arquivo = fs.existsSync(new URL(`./arquivo/${idioma}.json`, import.meta.url)) ? lerJson(`./arquivo/${idioma}.json`) : { videos: {} }
  const limite = isoLocal(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - DIAS_NOVA))
  return Object.values(feed.videos).filter((v) => {
    const entrou = arquivo.videos[v.id]?.entrou_em ?? v.entrou_em
    return entrou && entrou >= limite && (!v.ocasiao || ocasiaoAtiva(v.ocasiao, idioma, hoje))
  })
}

/** Escolhe a receita e monta o texto do aviso (ou null se não há nada pra ela). */
export function escolherAviso(pessoa, novasDoIdioma) {
  const idioma = IDIOMAS.includes(pessoa.idioma) ? pessoa.idioma : 'pt'
  const avisados = new Set(pessoa.avisados ?? [])
  const servem = novasDoIdioma
    .filter((v) => !avisados.has(v.id) && serve(v, pessoa))
    .sort((a, b) => b.visualizacoes - a.visualizacoes)
  if (!servem.length) return null
  const gostos = pessoa.gostos ?? []
  const combina = servem.find((v) => gostos.includes(v.categoria))
  const tx = TEXTOS[idioma]
  const v = combina ?? servem[0]
  const vars = { nome: v.nome, canal: v.canal, n: servem.length - 1, tipo: tx.tipo[v.categoria] ?? tx.tipo.refeicoes }
  const usarCombina = !!combina || (!gostos.length && (pessoa.dietas ?? []).length > 0)
  return {
    video: v,
    titulo: preenche(usarCombina || servem.length === 1 ? tx.titulo_combina : tx.titulo_semana, vars),
    corpo: preenche(usarCombina || servem.length === 1 ? tx.corpo_combina : tx.corpo_semana, vars),
  }
}

function args() {
  const a = process.argv.slice(2)
  const val = (n) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : undefined }
  const h = val('--hoje')
  return { simular: val('--simular'), hoje: h ? new Date(`${h}T12:00:00`) : new Date() }
}

async function principal() {
  const { simular, hoje } = args()
  const novas = Object.fromEntries(IDIOMAS.map((l) => [l, receitasNovas(l, hoje)]))
  console.log('Receitas novas (7 dias):', IDIOMAS.map((l) => `${l}=${novas[l].length}`).join(' '))

  if (simular) {
    const pessoas = JSON.parse(fs.readFileSync(simular, 'utf8'))
    for (const p of pessoas) {
      const av = escolherAviso(p, novas[p.idioma] ?? novas.pt)
      console.log(`- ${p.nome ?? '?'} (${p.idioma}, gosta: ${(p.gostos ?? []).join('/') || '—'}, dietas: ${(p.dietas ?? []).join('/') || '—'}, alergias: ${(p.alergias ?? []).join('/') || '—'})`)
      console.log(av ? `    «${av.titulo}» ${av.corpo}  [${av.video.id} · ${av.video.categoria}]` : '    (nada novo que sirva)')
    }
    return
  }

  if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
    console.log('Sem FIREBASE_SERVICE_ACCOUNT: nenhum aviso enviado. Veja o README para cadastrar a chave.')
    return
  }
  const { initializeApp, cert } = await import('firebase-admin/app')
  const { getFirestore, FieldValue } = await import('firebase-admin/firestore')
  const { getMessaging } = await import('firebase-admin/messaging')
  initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) })
  const db = getFirestore()
  const fcm = getMessaging()

  const snap = await db.collection('users').where('avisos.ativo', '==', true).get()
  const limite = Date.now() - DIAS_ENTRE_AVISOS * 24 * 3600 * 1000
  let enviados = 0, pulados = 0, desligados = 0
  for (const doc of snap.docs) {
    const p = doc.data().avisos ?? {}
    if (!p.token) { pulados++; continue }
    if (p.ultimo_em && p.ultimo_em.toMillis() > limite) { pulados++; continue }
    const av = escolherAviso(p, novas[p.idioma] ?? novas.pt)
    if (!av) { pulados++; continue }
    try {
      await fcm.send({
        token: p.token,
        notification: { title: av.titulo, body: av.corpo },
        data: { tipo: 'descobrir', video: av.video.id },
        android: { priority: 'normal', notification: { channelId: 'receitas', icon: 'ic_stat_receita', color: '#7A4A2B' } },
        apns: { payload: { aps: { sound: 'default' } } },
      })
      await doc.ref.update({
        'avisos.avisados': [...(p.avisados ?? []), av.video.id].slice(-GUARDA_AVISADOS),
        'avisos.ultimo_em': FieldValue.serverTimestamp(),
      })
      enviados++
    } catch (e) {
      const codigo = e?.errorInfo?.code ?? e?.code ?? ''
      if (codigo === 'messaging/registration-token-not-registered' || codigo === 'messaging/invalid-registration-token') {
        await doc.ref.update({ 'avisos.ativo': false, 'avisos.token': FieldValue.delete() })
        desligados++
      } else {
        console.error(`Falhou para ${doc.id}: ${codigo || e}`)
      }
    }
  }
  console.log(`Avisos: ${enviados} enviados, ${pulados} pulados, ${desligados} aparelhos desligados (de ${snap.size} com aviso ligado).`)
}

if (process.argv[1]?.endsWith('avisar.mjs')) {
  principal().catch((e) => { console.error(e); process.exit(1) })
}
