import { createClient } from '@supabase/supabase-js'
import { parseNota, agruparPrecos } from './parser.js'

const $ = (id) => document.getElementById(id)
const brl = (n) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const data = (s) => new Date(s).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })
const avisar = (texto) => { $('msg').textContent = texto }

// textContent only: receipt text is untrusted input.
function el(tag, texto, classe) {
  const e = document.createElement(tag)
  if (texto != null) e.textContent = texto
  if (classe) e.className = classe
  return e
}
const linha = (celulas) => {
  const tr = el('tr')
  tr.append(...celulas.map((c) => el('td', c)))
  return tr
}

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
if (!url || !key) {
  avisar('Falta configurar VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY (veja o README).')
  throw new Error('Supabase not configured')
}
const db = createClient(url, key)

let nota = null
let produtos = []

async function carregar() {
  const linhas = []
  // Supabase caps each response (1000 rows by default): page until empty.
  for (;;) {
    const { data: pagina, error } = await db
      .from('itens')
      .select('descricao, valor_unit, compras(mercado, emitida_em)')
      .order('id')
      .range(linhas.length, linhas.length + 999)
    if (error) return avisar(`Erro ao carregar: ${error.message}`)
    if (!pagina.length) break
    linhas.push(...pagina)
  }
  produtos = agruparPrecos(linhas.map(({ compras, ...i }) => ({ ...i, ...compras })))
  listar()
}

function listar() {
  const busca = $('busca').value.trim().toLowerCase()
  const achados = produtos.filter((p) => p.descricao.toLowerCase().includes(busca))
  $('vazio').textContent = achados.length ? '' : produtos.length ? 'Nenhum produto com esse nome.' : 'Nenhuma compra gravada ainda.'
  $('produtos').replaceChildren(...achados.map((p) => {
    const d = el('details')
    const s = el('summary', `${p.descricao} — ${brl(p.atual)} `)
    if (p.variacao) {
      const subiu = p.variacao > 0
      s.append(el('strong', `${subiu ? '▲' : '▼'} ${Math.abs(p.variacao).toFixed(1).replace('.', ',')}%`, subiu ? 'subiu' : 'caiu'))
    }
    // The receipt's UN column says G for a 200g pack, so only weighed items ("ALHO kg") get a unit.
    const porKg = / kg$/i.test(p.descricao) ? ' / kg' : ''
    const tabela = el('table')
    tabela.append(...p.historico.toReversed().map((h) => linha([data(h.emitida_em), h.mercado, brl(h.valor_unit) + porKg])))
    d.append(s, el('p', `Menor preço: ${brl(p.menor)}`), tabela)
    return d
  }))
}

$('busca').oninput = listar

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
  $('texto').value = ''
  $('texto').oninput()
  // Deferred: calling Supabase inside this callback can deadlock the auth lock.
  if (id) setTimeout(carregar)
})
