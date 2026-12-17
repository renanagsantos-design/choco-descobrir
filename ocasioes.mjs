/**
 * Calendário das datas comemorativas de cada idioma.
 *
 * Cada data tem uma janela: a prateleira de época aparece a partir de `antes`
 * dias antes e some no dia seguinte à data (ou depois de `depois` dias). Fora
 * da janela, as receitas daquela data saem das prateleiras da semana, mas
 * continuam no arquivo geral (arquivo/<idioma>.json), que o app mostra no
 * filtro "Datas especiais".
 *
 * O app tem uma cópia desta lógica em src/lib/ocasioes.ts: mudou aqui, muda lá.
 */

function pascoa(ano) {
  // Algoritmo de Meeus/Jones/Butcher (calendário gregoriano).
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const mes = Math.floor((h + l - 7 * m + 114) / 31)
  const dia = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(ano, mes - 1, dia)
}

/** n-ésimo dia da semana (0 = domingo) do mês; n = -1 é o último. */
function nesimo(ano, mes0, dow, n) {
  if (n > 0) {
    const d = new Date(ano, mes0, 1)
    d.setDate(1 + ((dow - d.getDay() + 7) % 7) + (n - 1) * 7)
    return d
  }
  const d = new Date(ano, mes0 + 1, 0)
  d.setDate(d.getDate() - ((d.getDay() - dow + 7) % 7))
  return d
}

const dia = (mes, d) => (ano) => new Date(ano, mes - 1, d)
const somaDias = (dt, n) => new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + n)

/** id → como achar a data no ano. `antes`/`depois` em dias (padrão 35 / 1). */
const DEF = {
  natal:             { data: dia(12, 25) },
  ano_novo:          { data: dia(1, 1), antes: 14 },
  reis:              { data: dia(1, 6), antes: 10 },
  carnaval:          { data: (a) => somaDias(pascoa(a), -47), antes: 21 },
  chandeleur:        { data: dia(2, 2), antes: 14 },
  dia_namorados:     { data: dia(2, 14), antes: 21 },
  pascoa:            { data: pascoa },
  dia_maes:          { data: (a) => nesimo(a, 4, 0, 2), antes: 28 },
  junina:            { data: dia(6, 24), antes: 30, depois: 37 },
  dia_pais:          { data: (a) => nesimo(a, 7, 0, 2), antes: 28 },
  independencia_eua: { data: dia(7, 4), antes: 21 },
  dia_criancas:      { data: dia(10, 12), antes: 21 },
  halloween:         { data: dia(10, 31), antes: 28 },
  muertos:           { data: dia(11, 2), antes: 21 },
  thanksgiving:      { data: (a) => nesimo(a, 10, 4, 4) },
}

/** Datas de cada idioma, com os ajustes do país (Dia dos Namorados, Mães, Pais…). */
const POR_IDIOMA = {
  pt: { natal: {}, ano_novo: {}, carnaval: {}, pascoa: {}, dia_maes: {}, dia_namorados: { data: dia(6, 12) },
        junina: {}, dia_pais: {}, dia_criancas: {} },
  en: { natal: {}, ano_novo: {}, dia_namorados: {}, pascoa: {}, dia_maes: {},
        dia_pais: { data: (a) => nesimo(a, 5, 0, 3) }, independencia_eua: {}, halloween: {}, thanksgiving: {} },
  es: { natal: {}, ano_novo: {}, reis: {}, dia_namorados: {}, pascoa: {},
        dia_maes: { data: (a) => nesimo(a, 4, 0, 1) }, muertos: {} },
  fr: { natal: {}, ano_novo: {}, reis: { depois: 25 }, chandeleur: {}, dia_namorados: {}, pascoa: {},
        dia_maes: { data: (a) => nesimo(a, 4, 0, -1) } },
}

export function ocasioesDoIdioma(idioma) {
  return Object.keys(POR_IDIOMA[idioma] ?? POR_IDIOMA.pt)
}

function def(id, idioma) {
  const ajuste = (POR_IDIOMA[idioma] ?? POR_IDIOMA.pt)[id]
  if (!ajuste) return null
  return { antes: 35, depois: 1, ...DEF[id], ...ajuste }
}

/** Data da ocasião no ano dado (null se o idioma não tem essa data). */
export function dataOcasiao(id, idioma, ano) {
  const d = def(id, idioma)
  return d ? d.data(ano) : null
}

/** Janela [ini, fim) da ocasião mais próxima de `hoje` que ainda não acabou. */
export function janelaOcasiao(id, idioma, hoje = new Date()) {
  const d = def(id, idioma)
  if (!d) return null
  const h0 = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())
  for (const ano of [h0.getFullYear() - 1, h0.getFullYear(), h0.getFullYear() + 1]) {
    const data = d.data(ano)
    const fim = somaDias(data, d.depois)
    if (fim > h0) return { data, ini: somaDias(data, -d.antes), fim }
  }
  return null
}

/** A ocasião está na época (dentro da janela) hoje? */
export function ocasiaoAtiva(id, idioma, hoje = new Date()) {
  const j = janelaOcasiao(id, idioma, hoje)
  if (!j) return false
  const h0 = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())
  return j.ini <= h0 && h0 < j.fim
}

/** Ocasiões na época hoje, da mais próxima para a mais distante. */
export function ocasioesAtivas(idioma, hoje = new Date()) {
  return ocasioesDoIdioma(idioma)
    .filter((id) => ocasiaoAtiva(id, idioma, hoje))
    .map((id) => ({ id, ...janelaOcasiao(id, idioma, hoje) }))
    .sort((a, b) => a.data - b.data)
}

export function isoLocal(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
