import { evolucao, separarMercados } from './parser.js'
import { $, brl, data, pct, el, linha } from './dom.js'

let produtos = []
let escolhido
let digitados = []

// One horizontal bar chart per market, oldest first, all on the same zero-based scale.
function grafico({ nome, linhas }, maximo) {
  const figura = el('figure')
  const lista = el('ul', null, 'barras')
  lista.append(...linhas.map((h) => {
    const item = el('li')
    const trilho = el('span', null, 'trilho')
    const barra = el('span', null, `barra ${h.pesquisa ? 'visto' : 'pago'}`)
    barra.style.width = `${(h.valor_unit / maximo) * 100}%`
    trilho.append(barra)
    // The bar color is not the only cue: screen readers get the type as text.
    item.append(el('span', data(h.emitida_em)), trilho, el('span', brl(h.valor_unit)), el('span', h.pesquisa ? 'pesquisei' : 'paguei', 'so-leitor'))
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
    const [texto, classe] = c.variacao > 0 ? [`▲ ${pct(c.variacao)}`, 'subiu'] : c.variacao < 0 ? [`▼ ${pct(c.variacao)}`, 'caiu'] : ['igual', '']
    const variacao = el('td')
    variacao.append(el('strong', texto, classe))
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
