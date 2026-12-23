export const $ = (id) => document.getElementById(id)
export const brl = (n) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
export const data = (s) => new Date(s).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })
export const pct = (n) => `${Math.abs(n).toFixed(1).replace('.', ',')}%`

// textContent only: receipt text is untrusted input.
export function el(tag, texto, classe) {
  const e = document.createElement(tag)
  if (texto != null) e.textContent = texto
  if (classe) e.className = classe
  return e
}
export const linha = (celulas) => {
  const tr = el('tr')
  tr.append(...celulas.map((c) => el('td', c)))
  return tr
}
