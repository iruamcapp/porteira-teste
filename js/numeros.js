// Leitura e formatação de números no padrão brasileiro.

/** Lê "1.234,5", "95.200" ou "1234.5". Devolve NaN se vazio ou inválido. */
export function lerNumero(texto) {
  let s = String(texto ?? '').trim().replace(/\s/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  return Number(s);
}

export function formatar(n, casas) {
  return n.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
}

/** Mantém só os dígitos (gramas) e mostra em kg: "2850" → "2,850". */
export function mascaraPeso(texto) {
  const digitos = String(texto ?? '').replace(/\D/g, '').replace(/^0+/, '');
  if (!digitos) return '';
  const p = digitos.padStart(4, '0');
  return `${p.slice(0, -3)},${p.slice(-3)}`;
}

export function pesoEmKg(digitos) {
  return digitos ? Number(digitos) / 1000 : NaN;
}

/**
 * Coloca os pontos de milhar enquanto a pessoa digita: "80000" → "80.000", "80000,5" → "80.000,5".
 * Aceita uma vírgula com até `casas` dígitos depois dela (com casas = 0, a vírgula é ignorada).
 */
export function mascaraMilhar(texto, casas) {
  let s = String(texto ?? '');
  // "64633.75" (ponto como vírgula): a máscara nunca deixa 4 dígitos antes de um ponto.
  if (casas > 0 && /^\d{4,}\.\d{1,2}$/.test(s)) s = s.replace('.', ',');
  const i = casas > 0 ? s.indexOf(',') : -1;
  const inteira = (i < 0 ? s : s.slice(0, i)).replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  const decimal = i < 0 ? null : s.slice(i + 1).replace(/\D/g, '').slice(0, casas);
  if (!inteira && decimal == null) return '';
  const agrupada = (inteira || '0').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return decimal == null ? agrupada : `${agrupada},${decimal}`;
}

/**
 * Quem digita ou cola ponto como se fosse vírgula: troca por vírgula antes de formatar,
 * para "64633.75" não virar 6.463.375.
 */
export function converterPontoDigitado(valor, cursor, tipo, dado) {
  if (tipo === 'insertText' && dado === '.' && valor[cursor - 1] === '.') return `${valor.slice(0, cursor - 1)},${valor.slice(cursor)}`;
  if ((tipo === 'insertFromPaste' || tipo === 'insertReplacementText') && !valor.includes(',')) return valor.replace(/\.(\d{1,2})\s*$/, ',$1');
  return valor;
}

/** Posição do cursor logo depois do n-ésimo dígito/vírgula do texto (para o cursor não pular ao formatar). */
export function posicaoCursor(texto, n) {
  if (n <= 0) return 0;
  let contados = 0;
  for (let i = 0; i < texto.length; i++) {
    if (/[\d,]/.test(texto[i]) && ++contados === n) return i + 1;
  }
  return texto.length;
}
