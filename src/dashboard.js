import { evolucao, separarMercados, resumoPesquisas } from './parser.js'
import { $, brl, data, pct, el, linha } from './dom.js'

let produtos = []
let escolhido
let digitados = []

function barra(rotulo, valor, maximo, tipo) {
  const item = el('li')
  const trilho = el('span', null, 'trilho')
  const cor = el('span', null, `barra ${tipo}`)
  cor.style.width = `${(valor / maximo) * 100}%`
  trilho.append(cor)
  item.append(el('span', rotulo), trilho, el('span', brl(valor)))
  return item
}

const variacaoEm = (n) => n > 0 ? el('strong', `▲ ${pct(n)}`, 'subiu') : n < 0 ? el('strong', `▼ ${pct(n)}`, 'caiu') : el('strong', 'igual')

// Each product has its own scale here: the point is paid against seen, not product against product.
function resumo({ nome, itens, pago, visto }) {
  const figura = el('figure')
  const total = el('p', `${itens.length} ${itens.length > 1 ? 'produtos' : 'produto'}, 1 de cada: paguei ${brl(pago)}, pesquisei ${brl(visto)} `)
  total.append(variacaoEm((visto / pago - 1) * 100))
  figura.append(el('figcaption', nome), total)
  for (const i of itens) {
    const titulo = el('p', `${i.descricao} `, 'produto')
    titulo.append(variacaoEm(i.diferenca))
    const lista = el('ul', null, 'barras')
    const maximo = Math.max(i.pago, i.valor_unit)
    lista.append(barra('paguei', i.pago, maximo, 'pago'), barra(data(i.emitida_em), i.valor_unit, maximo, 'visto'))
    figura.append(titulo, lista)
  }
  return figura
}

// One horizontal bar chart per market, oldest first, all on the same zero-based scale.
function grafico({ nome, linhas }, maximo) {
  const figura = el('figure')
  const lista = el('ul', null, 'barras')
  lista.append(...linhas.map((h) => {
    const item = barra(data(h.emitida_em), h.valor_unit, maximo, h.pesquisa ? 'visto' : 'pago')
    // The bar color is not the only cue: screen readers get the type as text.
    item.append(el('span', h.pesquisa ? 'pesquisei' : 'paguei', 'so-leitor'))
    return item
  }))
  figura.append(el('figcaption', nome), lista)
  return figura
}

function mostrarProduto() {
  const p = produtos.find((x) => x.descricao === escolhido)
  const maximo = Math.max(...p.historico.map((h) => h.valor_unit))
  $('grafico').replaceChildren(...separarMercados(p.historico, digitados).map((m) => grafico(m, maximo)))
  $('dados').replaceChildren(...p.historico.toReversed().map((h) =>
    linha([data(h.emitida_em), brl(h.valor_unit), h.pesquisa ? 'pesquisei' : 'paguei', h.mercado])))
}

export function desenharDashboard(novos) {
  if (novos) produtos = novos
  if ($('dashboard').hidden) return
  $('sem-dados').hidden = produtos.length > 0
  $('com-dados').hidden = !produtos.length
  if (!produtos.length) return

  // Default to the product with the most history.
  if (!produtos.some((p) => p.descricao === escolhido)) {
    escolhido = produtos.reduce((a, b) => (b.historico.length > a.historico.length ? b : a)).descricao
  }
  $('produto').replaceChildren(...produtos.map((p) => new Option(p.descricao, p.descricao, false, p.descricao === escolhido)))

  // Names the user typed, from every product, so receipts group the same way everywhere.
  digitados = [...new Set(produtos.flatMap((p) => p.historico.filter((h) => h.pesquisa).map((h) => h.mercado)))]

  const pesquisados = resumoPesquisas(produtos, digitados)
  $('sem-pesquisas').hidden = pesquisados.length > 0
  $('resumo-pesquisas').replaceChildren(...pesquisados.map(resumo))

  const mudancas = evolucao(produtos, digitados)
  $('sem-mudancas').hidden = mudancas.length > 0
  $('mudancas').replaceChildren(...mudancas.map((c) => {
    const botao = el('button', c.descricao, 'link')
    botao.onclick = () => {
      escolhido = $('produto').value = c.descricao
      mostrarProduto()
      $('produto').scrollIntoView({ behavior: 'smooth' })
    }
    const nome = el('td')
    nome.append(botao, el('small', c.mercado))
    const variacao = el('td')
    variacao.append(variacaoEm(c.variacao))
    const tr = el('tr')
    tr.append(nome, el('td', `${brl(c.primeiro.valor_unit)} → ${brl(c.ultimo.valor_unit)}`), variacao)
    return tr
  }))
  mostrarProduto()
}

$('produto').onchange = () => {
  escolhido = $('produto').value
  mostrarProduto()
}
