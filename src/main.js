import { createClient } from '@supabase/supabase-js'
import { parseNota, agruparPrecos, lerPreco, nomeMercado } from './parser.js'
import { $, brl, data, pct, el, linha } from './dom.js'
import { desenharDashboard, desenharResumo } from './dashboard.js'

const avisar = (texto) => { $('msg').textContent = texto }

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
if (!url || !key) {
  avisar('Falta configurar VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY (veja o README).')
  throw new Error('Supabase not configured')
}
const db = createClient(url, key)

let nota = null
let produtos = []
let mercadoPesquisa = 'Guanabara'
const abertos = new Set()

// Supabase caps each response (1000 rows by default): page until empty.
async function buscarTudo(tabela, colunas) {
  const linhas = []
  for (;;) {
    const { data: pagina, error } = await db.from(tabela).select(colunas).order('id').range(linhas.length, linhas.length + 999)
    if (error) throw error
    if (!pagina.length) return linhas
    linhas.push(...pagina)
  }
}

async function carregar() {
  try {
    const [itens, pesquisas] = await Promise.all([
      buscarTudo('itens', 'descricao, quantidade, valor_unit, valor_total, compras(mercado, emitida_em, endereco)'),
      buscarTudo('pesquisas', 'id, descricao, mercado, valor_unit, data'),
    ])
    produtos = agruparPrecos([
      ...itens.map(({ compras, ...i }) => ({ ...i, ...compras })),
      ...pesquisas.map(({ data, ...p }) => ({ ...p, pesquisa: true, emitida_em: `${data}T12:00:00-03:00` })),
    ])
  } catch (e) {
    return avisar(`Erro ao carregar: ${e.message}`)
  }
  listar()
  desenharResumo(produtos)
  desenharDashboard(produtos)
}

const hoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })

function campo(rotulo, atributos) {
  const l = el('label', rotulo)
  l.append(Object.assign(el('input'), { required: true }, atributos))
  return l
}

function formPesquisa(descricao) {
  const f = el('form')
  f.append(
    campo('Preço que vi', { name: 'preco', inputMode: 'decimal', placeholder: '0,00' }),
    campo('Mercado', { name: 'mercado', value: mercadoPesquisa }),
    campo('Data', { name: 'data', type: 'date', value: hoje(), max: hoje() }),
    el('button', 'Lançar preço'),
  )
  f.onsubmit = async (ev) => {
    ev.preventDefault()
    const { preco, mercado, data } = Object.fromEntries(new FormData(f))
    const valor_unit = lerPreco(preco)
    if (!valor_unit || !mercado.trim()) return avisar('Informe o mercado e um preço válido, como 3,99.')
    const botao = f.querySelector('button')
    botao.disabled = true
    const { error } = await db.from('pesquisas').insert({ descricao, mercado: mercado.trim(), valor_unit, data })
    botao.disabled = false
    if (error) return avisar(`Erro ao lançar: ${error.message}`)
    mercadoPesquisa = mercado.trim()
    avisar('')
    await carregar()
  }
  return f
}

function linhaHistorico(h, porKg) {
  const tr = linha([data(h.emitida_em), nomeMercado(h.mercado, []) + (h.pesquisa ? ' (pesquisa)' : ''), brl(h.valor_unit) + porKg])
  const acao = el('td', null, 'acao')
  if (h.pesquisa) {
    const apagar = el('button', 'Apagar', 'sec')
    apagar.onclick = async () => {
      if (!confirm('Apagar este preço pesquisado?')) return
      const { error } = await db.from('pesquisas').delete().eq('id', h.id)
      if (error) return avisar(`Erro ao apagar: ${error.message}`)
      await carregar()
    }
    acao.append(apagar)
  }
  tr.append(acao)
  return tr
}

function listar() {
  const busca = $('busca').value.trim().toLowerCase()
  const achados = produtos.filter((p) => p.descricao.toLowerCase().includes(busca))
  $('vazio').textContent = achados.length ? '' : produtos.length ? 'Nenhum produto com esse nome.' : 'Nenhuma compra gravada ainda.'
  $('produtos').replaceChildren(...achados.map((p) => {
    const d = el('details')
    d.open = abertos.has(p.descricao)
    d.ontoggle = () => abertos[d.open ? 'add' : 'delete'](p.descricao)
    const s = el('summary', null, 'item')
    const preco = el('span', brl(p.atual), 'preco')
    if (p.variacao) {
      const subiu = p.variacao > 0
      preco.append(el('strong', `${subiu ? '▲' : '▼'} ${pct(p.variacao)}`, subiu ? 'subiu' : 'caiu'))
    }
    s.append(el('span', p.descricao, 'nome'), preco)
    for (const v of p.vistos) {
      const [texto, classe] = v.diferenca > 0 ? [`▲ ${pct(v.diferenca)} mais caro`, 'subiu']
        : v.diferenca < 0 ? [`▼ ${pct(v.diferenca)} mais barato`, 'caiu'] : ['mesmo preço', 'igual']
      const aviso = el('span', `${v.mercado} em ${data(v.emitida_em)}: ${brl(v.valor_unit)} `, 'aviso')
      aviso.append(el('strong', texto, classe))
      s.append(aviso)
    }
    // The receipt's UN column says G for a 200g pack, so only weighed items ("ALHO kg") get a unit.
    const porKg = / kg$/i.test(p.descricao) ? ' / kg' : ''
    const tabela = el('table')
    tabela.append(...p.historico.toReversed().map((h) => linhaHistorico(h, porKg)))
    d.append(s, formPesquisa(p.descricao), el('p', `Menor preço pago: ${brl(p.menor)}`), tabela)
    return d
  }))
}

$('busca').oninput = listar

function abrirAba(aba) {
  for (const nome of ['compras', 'pesquisa', 'dashboard']) {
    $(nome).hidden = nome !== aba
    $(`aba-${nome}`).setAttribute('aria-pressed', nome === aba)
  }
  desenharDashboard()
}
$('aba-compras').onclick = () => abrirAba('compras')
$('aba-pesquisa').onclick = () => abrirAba('pesquisa')
$('aba-dashboard').onclick = () => abrirAba('dashboard')

$('texto').oninput = () => {
  nota = null
  $('previa').hidden = true
  avisar('')
}

$('ler').onclick = () => {
  try {
    nota = parseNota($('texto').value)
  } catch (e) {
    $('previa').hidden = true
    return avisar(e.message)
  }
  avisar('')
  $('resumo').textContent = `${nota.mercado} · ${data(nota.emitida_em)} · ${nota.itens.length} itens · total ${brl(nota.total)} (descontos ${brl(nota.descontos)})`
  $('itens').replaceChildren(...nota.itens.map((i) =>
    linha([i.descricao, `${i.quantidade.toLocaleString('pt-BR')} ${i.unidade}`, brl(i.valor_unit), brl(i.valor_total)])))
  $('previa').hidden = false
}

$('gravar').onclick = async () => {
  if (!nota) return
  $('gravar').disabled = true
  const { error } = await db.rpc('salvar_compra', { nota })
  $('gravar').disabled = false
  if (error) return avisar(error.code === '23505' ? 'Essa nota já foi gravada.' : `Erro ao gravar: ${error.message}`)
  $('texto').value = ''
  $('texto').oninput()
  avisar('Compra gravada!')
  await carregar()
}

$('login').onsubmit = async (ev) => {
  ev.preventDefault()
  const { email, senha } = Object.fromEntries(new FormData(ev.target))
  const { error } = await db.auth.signInWithPassword({ email, password: senha })
  avisar(error ? `Não foi possível entrar: ${error.message}` : '')
}

$('sair').onclick = () => db.auth.signOut()

let usuario
db.auth.onAuthStateChange((_evento, sessao) => {
  const id = sessao?.user.id ?? null
  if (id === usuario) return
  usuario = id
  $('login').hidden = !!id
  $('app').hidden = $('sair').hidden = !id
  produtos = []
  abertos.clear()
  listar()
  desenharResumo(produtos)
  desenharDashboard(produtos)
  abrirAba('compras')
  $('texto').value = ''
  $('texto').oninput()
  // Deferred: calling Supabase inside this callback can deadlock the auth lock.
  if (id) setTimeout(carregar)
})
