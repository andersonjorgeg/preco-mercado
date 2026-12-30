import { evolucao, separarMercados, resumoPesquisas, compararMeses, mesDe, nomeMercado } from './parser.js'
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

const variacaoEm = (n) => n > 0 ? el('strong', `▲ ${pct(n)}`, 'subiu') : n < 0 ? el('strong', `▼ ${pct(n)}`, 'caiu') : el('strong', 'igual', 'igual')

const nomeMes = (mes) => new Date(`${mes}-15T12:00:00Z`).toLocaleDateString('pt-BR', { month: 'short', year: 'numeric', timeZone: 'UTC' }).replace('.', '').replace(' de ', '/')

function par(antes, depois, mesAntes, mesDepois) {
  const lista = el('ul', null, 'barras')
  const maximo = Math.max(antes, depois)
  lista.append(barra(nomeMes(mesAntes), antes, maximo, 'pago antes'), barra(nomeMes(mesDepois), depois, maximo, 'pago'))
  return lista
}

function produtoComparado(i, mesAntes, mesDepois) {
  const bloco = el('div')
  const titulo = el('p', `${i.descricao} `, 'produto')
  titulo.append(variacaoEm(i.diferenca))
  bloco.append(titulo, par(i.antes, i.depois, mesAntes, mesDepois))
  return bloco
}

function mostrarComparacao() {
  const [antes, depois] = [$('mes-antes').value, $('mes-depois').value]
  if (antes === depois) return $('comparacao').replaceChildren(el('p', 'Escolha dois meses diferentes.'))
  const r = compararMeses(produtos, antes, depois)
  const partes = []

  if (r.itens.length) {
    const variacao = (r.cesta.depois / r.cesta.antes - 1) * 100
    const dif = Math.round((r.cesta.depois - r.cesta.antes) * 100) / 100
    const destaque = el('div', null, 'destaque')
    destaque.append(
      el('span', `Seus preços de ${nomeMes(antes)} para ${nomeMes(depois)}`),
      el('b', dif ? `${dif > 0 ? '▲' : '▼'} ${pct(variacao)}` : 'Iguais'),
      el('span', dif ? `${brl(Math.abs(dif))} mais ${dif > 0 ? 'caro' : 'barato'} nos ${r.itens.length} produtos comprados nos dois meses` : `${r.itens.length} produtos comprados nos dois meses`),
    )
    partes.push(destaque, el('h3', 'Os mesmos produtos'), par(r.cesta.antes, r.cesta.depois, antes, depois),
      el('p', `Nas quantidades de ${nomeMes(depois)}.`, 'nota'))
  } else {
    partes.push(el('p', 'Nenhum produto aparece nos dois meses.'))
  }

  const totais = el('div', null, 'totais')
  for (const [mes, valor] of [[antes, r.total.antes], [depois, r.total.depois]]) {
    const bloco = el('div', null, 'total')
    bloco.append(el('span', nomeMes(mes)), el('b', brl(valor)))
    totais.append(bloco)
  }
  partes.push(el('h3', 'Total das compras'), totais)

  const grupos = [
    ['Subiram', r.itens.filter((i) => i.diferenca > 0)],
    ['Baixaram', r.itens.filter((i) => i.diferenca < 0).reverse()],
    ['Sem mudança', r.itens.filter((i) => i.diferenca === 0)],
  ]
  for (const [nome, itens] of grupos) {
    if (!itens.length) continue
    const d = el('details')
    d.open = nome === 'Subiram'
    d.append(el('summary', `${nome} (${itens.length})`), ...itens.map((i) => produtoComparado(i, antes, depois)))
    partes.push(d)
  }
  partes.push(el('p', `Fora da comparação: ${r.soAntes} produtos só em ${nomeMes(antes)} e ${r.soDepois} só em ${nomeMes(depois)}. Preços antes dos descontos.`, 'nota'))
  $('comparacao').replaceChildren(...partes)
}

function prepararComparacao() {
  const meses = [...new Set(produtos.flatMap((p) => p.historico.filter((h) => !h.pesquisa).map((h) => mesDe(h.emitida_em))))].sort()
  const suficientes = meses.length > 1
  $('um-mes').hidden = suficientes
  $('dois-meses').hidden = !suficientes
  if (!suficientes) return
  // Keep the user's choice across redraws; default to the two latest months.
  for (const [id, padrao] of [['mes-antes', meses.at(-2)], ['mes-depois', meses.at(-1)]]) {
    const atual = meses.includes($(id).value) ? $(id).value : padrao
    $(id).replaceChildren(...meses.map((m) => new Option(nomeMes(m), m, false, m === atual)))
  }
  mostrarComparacao()
}

// Each product has its own scale here: the point is paid against seen, not product against product.
// Collapsed by market so the tab stays short.
function resumo({ nome, itens, pago, visto }) {
  const bloco = el('details')
  const titulo = el('summary', null, 'item')
  const preco = el('span', brl(visto), 'preco')
  preco.append(variacaoEm((visto / pago - 1) * 100))
  const quem = el('span', nome, 'nome')
  quem.append(el('small', `${itens.length} ${itens.length > 1 ? 'produtos' : 'produto'}, 1 de cada · paguei ${brl(pago)}`))
  titulo.append(quem, preco)
  bloco.append(titulo)
  for (const i of itens) {
    const produto = el('p', `${i.descricao} `, 'produto')
    produto.append(variacaoEm(i.diferenca))
    const lista = el('ul', null, 'barras')
    const maximo = Math.max(i.pago, i.valor_unit)
    lista.append(barra('paguei', i.pago, maximo, 'pago'), barra(data(i.emitida_em), i.valor_unit, maximo, 'visto'))
    bloco.append(produto, lista)
  }
  return bloco
}

// Names the user typed, from every product, so receipts group the same way everywhere.
const nomesDigitados = () => [...new Set(produtos.flatMap((p) => p.historico.filter((h) => h.pesquisa).map((h) => h.mercado)))]

export function desenharResumo(novos) {
  produtos = novos
  const pesquisados = resumoPesquisas(produtos, nomesDigitados())
  $('sem-pesquisas').hidden = pesquisados.length > 0
  // Redraws keep the markets the user had open.
  const abertos = new Set([...$('resumo-pesquisas').querySelectorAll('details[open]')].map((d) => d.dataset.mercado))
  $('resumo-pesquisas').replaceChildren(...pesquisados.map((m) => {
    const bloco = resumo(m)
    bloco.dataset.mercado = m.nome
    bloco.open = abertos.has(m.nome)
    return bloco
  }))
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
    linha([data(h.emitida_em), brl(h.valor_unit), h.pesquisa ? 'pesquisei' : 'paguei', nomeMercado(h.mercado, [])])))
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

  digitados = nomesDigitados()
  prepararComparacao()

  const mudancas = evolucao(produtos, digitados).filter((c) => c.variacao)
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

$('mes-antes').onchange = $('mes-depois').onchange = mostrarComparacao
$('produto').onchange = () => {
  escolhido = $('produto').value
  mostrarProduto()
}
