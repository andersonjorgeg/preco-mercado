import { evolucao } from './parser.js'
import { $, brl, data, pct, el, linha } from './dom.js'

let produtos = []
let escolhido

function svg(tag, atributos, texto) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v)
  if (texto != null) e.textContent = texto
  return e
}

const descrever = (h) => `${data(h.emitida_em)} · ${brl(h.valor_unit)} · ${h.pesquisa ? 'pesquisei' : 'paguei'} · ${h.mercado}`

// Line = prices paid; loose dots = prices seen. One price axis, x proportional to time.
function grafico(historico) {
  const L = Math.max($('grafico').clientWidth, 280)
  const A = 240
  const m = { e: 64, d: 12, c: 12, b: 28 }
  const tempos = historico.map((h) => Date.parse(h.emitida_em))
  const precos = historico.map((h) => h.valor_unit)
  const [t0, t1] = [Math.min(...tempos), Math.max(...tempos)]
  const folga = (Math.max(...precos) - Math.min(...precos)) * 0.15 || precos[0] * 0.1
  const [p0, p1] = [Math.max(0, Math.min(...precos) - folga), Math.max(...precos) + folga]
  const x = (t) => (t1 === t0 ? (m.e + L - m.d) / 2 : m.e + 6 + ((t - t0) / (t1 - t0)) * (L - m.e - m.d - 12))
  const y = (p) => m.c + (1 - (p - p0) / (p1 - p0)) * (A - m.c - m.b)

  const g = svg('svg', { width: L, height: A, role: 'group', 'aria-label': 'Evolução do preço ao longo do tempo' })
  for (const p of [p0, (p0 + p1) / 2, p1]) {
    g.append(
      svg('line', { x1: m.e, x2: L - m.d, y1: y(p), y2: y(p), class: 'grade' }),
      svg('text', { x: m.e - 6, y: y(p) + 4, 'text-anchor': 'end' }, brl(p)),
    )
  }
  g.append(svg('text', { x: x(t0), y: A - 8, 'text-anchor': t1 === t0 ? 'middle' : 'start' }, data(t0)))
  if (t1 !== t0) g.append(svg('text', { x: x(t1), y: A - 8, 'text-anchor': 'end' }, data(t1)))

  const pagos = historico.filter((h) => !h.pesquisa)
  g.append(svg('polyline', { class: 'serie', points: pagos.map((h) => `${x(Date.parse(h.emitida_em))},${y(h.valor_unit)}`).join(' ') }))
  for (const h of historico) {
    const centro = { cx: x(Date.parse(h.emitida_em)), cy: y(h.valor_unit) }
    const ponto = svg('g', { tabindex: 0, role: 'img', 'aria-label': descrever(h) })
    ponto.append(
      svg('circle', { ...centro, r: 5, class: h.pesquisa ? 'visto' : 'pago' }),
      svg('circle', { ...centro, r: 14, fill: 'transparent' }),
    )
    // Hover, tap and keyboard focus all write to the same readout line.
    const mostrar = () => { $('leitura').textContent = descrever(h) }
    ponto.onpointerenter = ponto.onclick = ponto.onfocus = mostrar
    g.append(ponto)
  }
  return g
}

function mostrarProduto() {
  const p = produtos.find((x) => x.descricao === escolhido)
  $('leitura').textContent = descrever(p.historico.at(-1))
  $('grafico').replaceChildren(grafico(p.historico))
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

  const mudancas = evolucao(produtos)
  $('sem-mudancas').hidden = mudancas.length > 0
  $('mudancas').replaceChildren(...mudancas.map((c) => {
    const botao = el('button', c.descricao, 'link')
    botao.onclick = () => {
      escolhido = $('produto').value = c.descricao
      mostrarProduto()
      $('produto').scrollIntoView({ behavior: 'smooth' })
    }
    const nome = el('td')
    nome.append(botao)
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
window.addEventListener('resize', () => desenharDashboard())
