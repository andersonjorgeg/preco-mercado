// Parses the text copied from an NFC-e consultation page. CPF and consumer name are never extracted.
const num = (s) => Number(s.replace(/\./g, '').replace(',', '.'))
const cents = (n) => Math.round(n * 100)

const ITEM = /^[ \t]*(.+?)\s*\(Código:\s*(\w+)\s*\)\s*Qtde\.:\s*([\d.,]+)\s*UN:\s*(\S+)\s*Vl\. Unit\.:\s*([\d.,]+)\s*Vl\. Total\s*([\d.,]+)/gm

export function parseNota(texto) {
  const t = texto.replace(/\r/g, '').replace(/\u00a0/g, ' ')
  const campo = (re, nome) => {
    const m = t.match(re)
    if (!m) throw new Error(`Não encontrei ${nome}. Copie a nota inteira.`)
    return m[1].trim()
  }

  const itens = [...t.matchAll(ITEM)].map(([, descricao, codigo, qtd, unidade, unit, total]) => ({
    descricao: descricao.replace(/\s+/g, ' ').trim(),
    codigo,
    quantidade: num(qtd),
    unidade: unidade.toUpperCase(),
    valor_unit: num(unit),
    valor_total: num(total),
  }))
  if (!itens.length) throw new Error('Nenhum item encontrado. Copie a nota inteira.')

  const chave = campo(/Chave de acesso:\s*((?:\d\s*){44})/i, 'a chave de acesso').replace(/\s/g, '')
  const [, d, m, a, hora, fuso] =
    t.match(/Emissão:\s*(\d\d)\/(\d\d)\/(\d{4}) (\d\d:\d\d:\d\d)([+-]\d\d:\d\d)?/) ??
    (() => { throw new Error('Não encontrei a data de emissão. Copie a nota inteira.') })()

  const total = num(campo(/Valor total R\$:\s*([\d.,]+)/i, 'o valor total'))
  const descontos = t.match(/Descontos R\$:\s*([\d.,]+)/i)

  // A partial paste or an unrecognized line shows up as a sum mismatch: refuse instead of saving half a receipt.
  const soma = itens.reduce((s, i) => s + cents(i.valor_total), 0)
  if (soma !== cents(total)) {
    throw new Error(
      `Li ${itens.length} itens somando R$ ${(soma / 100).toFixed(2)}, mas a nota diz R$ ${total.toFixed(2)}. Confira se copiou tudo.`,
    )
  }

  return {
    mercado: campo(/^[ \t]*(.+?)\s*\n\s*CNPJ:/m, 'o nome do mercado'),
    cnpj: campo(/CNPJ:\s*([\d./-]+)/, 'o CNPJ'),
    endereco: t.match(/CNPJ:.*\n\s*(.+)/)?.[1].replace(/(\s*,)+/g, ',').trim() ?? null,
    emitida_em: `${a}-${m}-${d}T${hora}${fuso ?? '-03:00'}`,
    chave,
    total,
    descontos: descontos ? num(descontos[1]) : 0,
    itens,
  }
}

// "3,99", "3.99" or "1.234,56" typed by hand; NaN when it isn't a positive price.
export function lerPreco(texto) {
  const t = texto.replace(/R\$|\s/g, '')
  const n = t.includes(',') ? num(t) : Number(t)
  return n > 0 ? n : NaN
}

// One entry per product description, history oldest first. Lines with `pesquisa` are prices the user saw, not paid.
export function agruparPrecos(linhas) {
  const produtos = new Map()
  for (const l of linhas) {
    const lista = produtos.get(l.descricao)
    if (lista) lista.push(l)
    else produtos.set(l.descricao, [l])
  }
  const dia = (l) => l.emitida_em.slice(0, 10)
  return [...produtos]
    .flatMap(([descricao, historico]) => {
      historico.sort((a, b) => Date.parse(a.emitida_em) - Date.parse(b.emitida_em))
      const compras = historico.filter((h) => !h.pesquisa)
      const ultima = compras.at(-1)
      if (!ultima) return []
      // Previous purchase, not another line of the same receipt.
      const anterior = compras.findLast((h) => h.emitida_em !== ultima.emitida_em)
      const comparar = (l) => (l.valor_unit / ultima.valor_unit - 1) * 100
      // Latest price seen in each market since the last purchase.
      // shortcut: compares calendar days as stored (receipts are in Brazil time).
      const vistos = new Map()
      for (const h of historico) {
        if (h.pesquisa && dia(h) >= dia(ultima)) vistos.set(h.mercado.toLowerCase(), { ...h, diferenca: comparar(h) })
      }
      return [{
        descricao,
        historico,
        atual: ultima.valor_unit,
        menor: Math.min(...compras.map((h) => h.valor_unit)),
        variacao: anterior ? (ultima.valor_unit / anterior.valor_unit - 1) * 100 : null,
        vistos: [...vistos.values()],
      }]
    })
    .sort((a, b) => a.descricao.localeCompare(b.descricao, 'pt-BR'))
}

const simples = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

// Market name shown in the dashboard: the receipt says "CASAS GUANABARA COMESTIVEIS LTDA-FL06" and the user
// types "Guanabara Itaguaí", so a typed name wins when all its words are in the receipt's name or address.
export function nomeMercado(nome, digitados, endereco = '') {
  const palavras = (s) => simples(s).split(/[^a-z0-9]+/).filter(Boolean)
  const doNome = palavras(nome)
  const todas = new Set([...doNome, ...palavras(endereco ?? '')])
  const [achado] = digitados
    .filter((d) => palavras(d).every((p) => todas.has(p)) && palavras(d).some((p) => doNome.includes(p)))
    .sort((a, b) => palavras(b).length - palavras(a).length)
  if (achado) return achado.trim()
  return nome.replace(/(\s+COMESTIVEIS)?\s+(LTDA|EIRELI|S\/?\.?A\.?(?=\s|-|$)).*$/i, '').trim()
}

export function separarMercados(historico, digitados) {
  const mercados = new Map()
  for (const h of historico) {
    const nome = nomeMercado(h.mercado, digitados, h.endereco)
    const chave = simples(nome)
    if (!mercados.has(chave)) mercados.set(chave, { nome, linhas: [] })
    mercados.get(chave).linhas.push(h)
  }
  return [...mercados.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
}

// Change from the first to the latest price of each product inside one market, biggest first.
export function evolucao(produtos, digitados) {
  return produtos
    .flatMap(({ descricao, historico }) => separarMercados(historico, digitados).flatMap(({ nome, linhas }) => {
      const primeiro = linhas[0]
      const ultimo = linhas.at(-1)
      if (Date.parse(ultimo.emitida_em) <= Date.parse(primeiro.emitida_em)) return []
      return [{ descricao, mercado: nome, primeiro, ultimo, variacao: (ultimo.valor_unit / primeiro.valor_unit - 1) * 100 }]
    }))
    .sort((a, b) => Math.abs(b.variacao) - Math.abs(a.variacao))
}

// Latest price seen in each market against the last price paid, biggest increase first.
export function resumoPesquisas(produtos, digitados) {
  const vistos = produtos.flatMap((p) => p.vistos.map((v) => ({ ...v, descricao: p.descricao, pago: p.atual })))
  return separarMercados(vistos, digitados).map(({ nome, linhas }) => ({
    nome,
    itens: linhas.sort((a, b) => b.diferenca - a.diferenca),
    // One of each, summed in cents.
    pago: linhas.reduce((s, l) => s + Math.round(l.pago * 100), 0) / 100,
    visto: linhas.reduce((s, l) => s + Math.round(l.valor_unit * 100), 0) / 100,
  }))
}

// "2026-12" in Brazil time: a purchase late on the 31st is still that month.
export const mesDe = (s) => new Date(s).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }).slice(0, 7)

// Paid prices of two months. A product's price in a month is what was spent on it divided by the quantity.
export function compararMeses(produtos, antes, depois) {
  const cents = (n) => Math.round(n * 100)
  const total = { antes: 0, depois: 0 }
  const itens = []
  let soAntes = 0
  let soDepois = 0
  for (const { descricao, historico } of produtos) {
    const [a, d] = [antes, depois].map((mes) => {
      const linhas = historico.filter((h) => !h.pesquisa && mesDe(h.emitida_em) === mes)
      if (!linhas.length) return null
      const gasto = linhas.reduce((s, l) => s + cents(l.valor_total), 0)
      const quantidade = linhas.reduce((s, l) => s + l.quantidade, 0)
      return { gasto, quantidade, preco: cents(gasto / 100 / quantidade) / 100 }
    })
    total.antes += a?.gasto ?? 0
    total.depois += d?.gasto ?? 0
    if (a && d) itens.push({ descricao, antes: a.preco, depois: d.preco, quantidade: d.quantidade, gasto: d.gasto, diferenca: (d.preco / a.preco - 1) * 100 })
    else if (a) soAntes++
    else if (d) soDepois++
  }
  // The later month's quantities at both months' prices, so buying more or less doesn't count as a price change.
  const cesta = {
    antes: itens.reduce((s, i) => s + cents(i.antes * i.quantidade), 0) / 100,
    depois: itens.reduce((s, i) => s + i.gasto, 0) / 100,
  }
  return {
    total: { antes: total.antes / 100, depois: total.depois / 100 },
    cesta,
    itens: itens.sort((a, b) => b.diferenca - a.diferenca),
    soAntes,
    soDepois,
  }
}
