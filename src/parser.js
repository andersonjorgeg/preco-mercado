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

// One entry per product description, history oldest first.
export function agruparPrecos(linhas) {
  const produtos = new Map()
  for (const l of linhas) {
    const lista = produtos.get(l.descricao)
    if (lista) lista.push(l)
    else produtos.set(l.descricao, [l])
  }
  return [...produtos]
    .map(([descricao, historico]) => {
      historico.sort((a, b) => Date.parse(a.emitida_em) - Date.parse(b.emitida_em))
      const atual = historico.at(-1)
      // Previous purchase, not another line of the same receipt.
      const anterior = historico.findLast((h) => h.emitida_em !== atual.emitida_em)
      return {
        descricao,
        historico,
        atual: atual.valor_unit,
        menor: Math.min(...historico.map((h) => h.valor_unit)),
        variacao: anterior ? (atual.valor_unit / anterior.valor_unit - 1) * 100 : null,
      }
    })
    .sort((a, b) => a.descricao.localeCompare(b.descricao, 'pt-BR'))
}
