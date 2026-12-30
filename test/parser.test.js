import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseNota, agruparPrecos, lerPreco, evolucao, nomeMercado, resumoPesquisas, compararMeses, mesDe } from '../src/parser.js'

const nota = `NFC-e
MERCADO EXEMPLO LTDA
CNPJ: 00.000.000/0001-00
RUA A , 1 , , CENTRO , ITAGUAI , RJ
FILE COXA 1kg (Código: 2198057 )
Qtde.:2  UN: KG  Vl. Unit.:   12,98 \tVl. Total
25,96
ALHO kg (Código: 26192 )
Qtde.:0,283  UN: kg  Vl. Unit.:   19,98 \tVl. Total
5,65
TV (Código: 1 )
Qtde.:1  UN: UN  Vl. Unit.:   1.010,00 \tVl. Total
1.010,00
Valor total R$:1.041,61
Descontos R$:1,00
Número: 1 Série: 1 Emissão: 30/11/2026 17:27:49-03:00 - Via Consumidor 2
Chave de acesso:
1111 1111 1111 1111 1111 1111 1111 1111 1111 1111 1111
CPF: 000.000.000-00
`

test('parses receipt without personal data', () => {
  const r = parseNota(nota.replace(/\n/g, '\r\n'))
  assert.equal(r.mercado, 'MERCADO EXEMPLO LTDA')
  assert.equal(r.emitida_em, '2026-11-30T17:27:49-03:00')
  assert.equal(r.chave, '1'.repeat(44))
  assert.equal(r.total, 1041.61)
  assert.equal(r.descontos, 1)
  assert.equal(r.itens.length, 3)
  assert.deepEqual(r.itens[1], { descricao: 'ALHO kg', codigo: '26192', quantidade: 0.283, unidade: 'KG', valor_unit: 19.98, valor_total: 5.65 })
  assert.ok(!JSON.stringify(r).includes('000.000.000-00'))
})

test('rejects a partial paste', () => {
  assert.throws(() => parseNota(nota.replace(/ALHO[\s\S]*?5,65\n/, '')), /Confira se copiou tudo/)
  assert.throws(() => parseNota('oi'), /Nenhum item/)
})

test('compares against the previous receipt', () => {
  const h = (emitida_em, valor_unit) => ({ descricao: 'ALHO', emitida_em, valor_unit })
  const [p] = agruparPrecos([h('2026-02-01', 12), h('2026-01-01', 10), h('2026-02-01', 12)])
  assert.equal(Math.round(p.variacao), 20)
  assert.equal(p.atual, 12)
  assert.equal(p.menor, 10)
})

test('compares prices seen at markets with the last price paid', () => {
  const l = (emitida_em, valor_unit, extra) => ({ descricao: 'ALHO', mercado: 'Guanabara', emitida_em, valor_unit, ...extra })
  const [p] = agruparPrecos([
    l('2026-01-10', 10),
    l('2026-01-05', 7, { pesquisa: true }), // before the purchase: history only
    l('2026-01-20', 9, { pesquisa: true }),
    l('2026-01-21', 8, { pesquisa: true }),
    l('2026-01-21', 12, { pesquisa: true, mercado: 'Outro' }),
  ])
  assert.equal(p.atual, 10)
  assert.equal(p.menor, 10)
  assert.equal(p.variacao, null)
  assert.deepEqual(p.vistos.map((v) => [v.mercado, Math.round(v.diferenca)]), [['Guanabara', -20], ['Outro', 20]])
})

test('reads typed prices', () => {
  assert.equal(lerPreco('R$ 3,99'), 3.99)
  assert.equal(lerPreco('3.99'), 3.99)
  assert.equal(lerPreco('1.234,50'), 1234.5)
  assert.ok(Number.isNaN(lerPreco('abc')))
  assert.ok(Number.isNaN(lerPreco('0')))
})

test('groups the receipt name with the typed market name', () => {
  const nota = 'CASAS GUANABARA COMESTIVEIS LTDA-FL06'
  assert.equal(nomeMercado(nota, ['guanabara ']), 'guanabara')
  assert.equal(nomeMercado(nota, []), 'CASAS GUANABARA')
  assert.equal(nomeMercado('SUPERMERCADOS MUNDIAL LTDA', ['Guanabara']), 'SUPERMERCADOS MUNDIAL')
  assert.equal(nomeMercado('Extrabom', ['Extra']), 'Extrabom')
})

test('ranks price changes inside each market', () => {
  const l = (descricao, emitida_em, valor_unit, extra) => ({ descricao, mercado: 'MERCADO G LTDA', emitida_em, valor_unit, ...extra })
  const r = evolucao(agruparPrecos([
    l('A', '2026-01-01', 10), l('A', '2026-02-01', 11),
    l('A', '2026-03-01', 2, { pesquisa: true, mercado: 'Outro' }), // other market: not compared
    l('B', '2026-01-01', 10), l('B', '2026-02-01', 7, { pesquisa: true, mercado: 'G' }),
  ]), ['Outro', 'G'])
  assert.deepEqual(r.map((c) => [c.descricao, c.mercado, Math.round(c.variacao)]), [['B', 'G', -30], ['A', 'G', 10]])
})

test('matches a typed branch name by the receipt address', () => {
  const nota = 'CASAS GUANABARA COMESTIVEIS LTDA-FL06'
  const endereco = 'RUA X, 758, CENTRO, ITAGUAI, RJ'
  assert.equal(nomeMercado(nota, ['Rio Sul Itaguaí', 'Guanabara Itaguaí'], endereco), 'Guanabara Itaguaí')
  assert.equal(nomeMercado(nota, ['Itaguaí'], endereco), 'CASAS GUANABARA') // city alone is not a market
})

test('sums what was seen against what was paid, per market', () => {
  const l = (descricao, emitida_em, valor_unit, extra) => ({ descricao, mercado: 'M', emitida_em, valor_unit, ...extra })
  const [m] = resumoPesquisas(agruparPrecos([
    l('A', '2026-01-01', 10), l('A', '2026-02-01', 12, { pesquisa: true }),
    l('B', '2026-01-01', 5), l('B', '2026-02-01', 4, { pesquisa: true }),
  ]), ['M'])
  assert.deepEqual([m.nome, m.pago, m.visto, m.itens.map((i) => i.descricao)], ['M', 15, 16, ['A', 'B']])
})

test('compares two months at the later quantities', () => {
  const l = (descricao, emitida_em, quantidade, valor_unit, extra) =>
    ({ descricao, mercado: 'M', emitida_em, quantidade, valor_unit, valor_total: quantidade * valor_unit, ...extra })
  const r = compararMeses(agruparPrecos([
    l('A', '2026-11-30T20:00:00Z', 1, 10), l('A', '2026-12-29T20:00:00Z', 3, 12),
    l('A', '2026-12-29T12:00:00-03:00', 1, 99, { pesquisa: true }),
    l('B', '2026-11-30T20:00:00Z', 2, 5), l('B', '2026-12-29T20:00:00Z', 1, 4),
    l('C', '2026-11-30T20:00:00Z', 1, 7),
  ]), '2026-11', '2026-12')
  assert.deepEqual(r.total, { antes: 27, depois: 40 })
  assert.deepEqual(r.cesta, { antes: 35, depois: 40 })
  assert.deepEqual(r.itens.map((i) => [i.descricao, Math.round(i.diferenca)]), [['A', 20], ['B', -20]])
  assert.deepEqual([r.soAntes, r.soDepois], [1, 0])
  assert.equal(mesDe('2027-01-01T01:00:00+00:00'), '2026-12')
})
