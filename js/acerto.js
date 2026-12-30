// Interpreta o texto do acerto da Aurora ("Fechamento do lote campo") vindo da leitura de PDF ou imagem.
// A leitura de imagem erra de jeitos conhecidos (letras no lugar de números, pontilhados virando "111000",
// "%" virando "4", rótulos com uma letra trocada); estas regras toleram esses erros.
// Na dúvida, o campo fica em branco: é melhor o produtor digitar do que salvar um número errado.
import { lerNumero, mascaraMilhar } from './numeros.js';

const OBRIGATORIOS = ['numero', 'dataAlojamento', 'dataCarregamento', 'pintos', 'entregues', 'pesoDigitos', 'racaoKg', 'idade', 'valorRecebido'];

/** Minúsculas e sem acento, para achar os rótulos mesmo com acento lido errado. */
const normal = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Corrige letras lidas no lugar de números dentro de um número: "Ol2" → "012". */
const corrigirDigitos = (t) => t.replace(/[Oo]/g, '0').replace(/[lI|]/g, '1');

/**
 * Números que aparecem depois de `inicio` na linha, já limpos. Descarta o pontilhado do rótulo
 * (qualquer pedaço com ".." ou começando com ":"), que a leitura de imagem costuma transformar em "111000",
 * e pedaços que começam com letra ("so6" não é número: é melhor deixar em branco).
 */
function numerosDepois(linha, inicio) {
  return linha.slice(inicio)
    .replace(/(\d), (\d{2})\b/g, '$1,$2') // "70.250, 40" → "70.250,40"
    .split(/\s+/)
    .filter((t) => t && !t.includes('..') && !/^[.:;]/.test(t))
    .map((t) => t.replace(/%.*$/, '').replace(/^[^\p{L}\d]+|[^\d]+$/gu, '')) // tira "—", "(", ":", ")" e o que vem depois do %
    .filter((t) => /^(\d|[Oo][\dOolI|])[\dOolI|.,]*$/.test(t) && /\d/.test(t))
    .map((t) => corrigirDigitos(t));
}

const RE_DATA = /(\d{2})\/(\d{2})\/(\d{4})/;

/** Rótulos da coluna da direita do acerto: onde termina a coluna da esquerda numa linha. */
const DIREITA = /idade do|dade do|bonificacao idade|tipo ave|sexo|troca c|peso medio|crescimento|conversao al|efici\w*ncia|indice|seguro|valor retencao|bonificacao apanhe|outros desc|total pagar|valor por ave|preco por kg/;

/**
 * Acha a linha e a posição logo depois do rótulo (texto ou expressão sobre o texto normalizado).
 * `exceto`: texto que, se vier logo depois, descarta (ex.: "ajust" para não confundir com "Mortalidade Ajustada").
 */
function acharRotulo(linhas, rotulo, exceto) {
  const re = rotulo instanceof RegExp ? new RegExp(rotulo.source, 'g') : null;
  for (const linha of linhas) {
    const n = normal(linha);
    const achados = re ? [...n.matchAll(re)].map((m) => [m.index, m.index + m[0].length])
      : [...n.matchAll(new RegExp(rotulo.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'), 'g'))].map((m) => [m.index, m.index + rotulo.length]);
    for (const [, fim] of achados) {
      if (!exceto || !n.slice(fim, fim + 12).includes(exceto)) return { linha, fim };
    }
  }
  return null;
}

/** Percentual: "1,3154" com 4 casas é "1,315%" com o "%" lido como "4". */
/** Percentual: sempre 3 casas no acerto; o que vier a mais é o "%" lido como número ("1,3154" → "1,315"). */
const percentual = (t) => (t ? t.replace('%', '').replace(/^(\d+,\d{3})\d+$/, '$1') : t);


export function lerAcerto(texto) {
  const linhas = String(texto ?? '').split(/\r?\n/);
  const campos = { idadeEditada: true };
  const impressos = { conversao: null, mortalidadePct: null, mortes: null, valorNota: null, valorPorAveNota: null, gmd: null, aviario: null };
  let rotulosAchados = 0;

  // O acerto tem duas colunas por linha (ex.: "Mortalidade ... 2000 5,000%   Troca cama ... 3").
  // Número da coluna da esquerda: procurado só antes do rótulo da direita.
  // Número da coluna da direita: o último da linha, achada pelo próprio rótulo ou pelo rótulo da esquerda da mesma linha.
  const esquerda = (rotulo, exceto) => {
    const a = acharRotulo(linhas, rotulo, exceto);
    if (!a) return [];
    rotulosAchados++;
    const resto = normal(a.linha).slice(a.fim);
    const corte = resto.search(DIREITA);
    return numerosDepois(a.linha.slice(0, corte >= 0 ? a.fim + corte : a.linha.length), a.fim);
  };
  const direita = (proprio, daLinha, aceitar) => {
    for (const par of [proprio, daLinha]) {
      if (!par) continue;
      const [rotulo, exceto] = par;
      const a = acharRotulo(linhas, rotulo, exceto);
      if (!a) continue;
      rotulosAchados++;
      const t = numerosDepois(a.linha, a.fim).filter(aceitar).at(-1);
      if (t) return t;
    }
    return '';
  };
  const data = (rotulo) => {
    const a = acharRotulo(linhas, rotulo);
    const m = a && a.linha.slice(a.fim).match(RE_DATA);
    if (a) rotulosAchados++;
    return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
  };
  // Inteiro: "38,000" (vírgula no lugar do ponto de milhar) também vale.
  const inteiro = (t) => (t ? mascaraMilhar(/^\d{1,3},\d{3}$/.test(t) ? t.replace(',', '') : t.split(',')[0], 0) : '');
  const decimal = (t) => (t ? mascaraMilhar(t, 2) : '');
  const entre = (min, max, exigirVirgula = false) => (t) => { const n = lerNumero(t); return (!exigirVirgula || t.includes(',')) && n >= min && n <= max; };
  const centavos = (t) => /\d,\d{2}$/.test(t);

  campos.dataAlojamento = data('data alojamento');
  campos.dataCarregamento = data('data inicio carregamento');
  // Pintos e entregues: o primeiro número possível (o pontilhado às vezes vira "111010008" antes do número certo).
  const aves = (rotulo) => esquerda(rotulo).map((t) => (/^\d{1,3},\d{3}$/.test(t) ? t.replace(',', '.') : t))
    .find((t) => { const n = lerNumero(t); return n >= 100 && n <= 200000; });
  campos.pintos = inteiro(aves('pintos fo'));
  campos.entregues = inteiro(aves('frangos entregues'));
  campos.racaoKg = decimal(esquerda('consumo total racao').find(entre(1000, 2e6)));
  // Peso bruto: o rótulo costuma sair embaralhado; a linha dele é a que tem o "Índice eficiência" à direita.
  const ehPesoBruto = (t) => centavos(t) && lerNumero(t) >= 1000;
  const linhaDoIndice = linhas.find((l) => /efici\w*ncia/.test(normal(l)));
  const antesDoIndice = linhaDoIndice ? numerosDepois(linhaDoIndice.slice(0, normal(linhaDoIndice).search(/indice|efici/)), 0) : [];
  campos.pesoBrutoKg = decimal(esquerda('peso bruto').find(ehPesoBruto) ?? antesDoIndice.find(ehPesoBruto));

  const mort = esquerda('mortalidade', 'ajust');
  const mortes = mort.find((t) => !t.includes(','));
  impressos.mortes = mortes ? lerNumero(mortes) : null;
  const mortPct = mort.find((t) => t.includes(','));
  impressos.mortalidadePct = mortPct ? lerNumero(percentual(mortPct)) : null;
  campos.mortalidadeAjustada = percentual(esquerda('mortalidade ajustada').find((t) => t.includes(','))) ?? '';
  campos.condenacaoTotalPct = percentual(esquerda('condenacao total').find((t) => t.includes(','))) ?? '';
  campos.condenacaoParcialPct = percentual(esquerda('condenacao parcial').find((t) => t.includes(','))) ?? '';

  campos.idade = direita(['dade do'], ['data alojamento'], entre(20, 80, true));
  campos.trocaCama = direita([/troca\s*c\w*/], ['mortalidade', 'ajust'], (t) => /^\d{1,2}$/.test(t));
  const peso = lerNumero(direita(['peso medio'], ['mortalidade ajustada'], entre(0.5, 6, true)));
  campos.pesoDigitos = Number.isFinite(peso) ? String(Math.round(peso * 1000)) : '';
  const gmd = direita(['crescimento'], ['condenacao total'], entre(20, 150, true));
  impressos.gmd = gmd ? lerNumero(gmd) : null;
  const ca = direita(['conversao alimentar'], ['condenacao parcial'], entre(0.8, 3, true));
  impressos.conversao = ca ? lerNumero(ca) : null;
  campos.caAjustada = direita([/alim\.? ajust/], ['contus'], entre(0.8, 3, true));
  campos.iepAurora = direita([/efici\w*ncia/], ['peso bruto'], (t) => /^\d{3}$/.test(t) && entre(100, 800)(t));
  campos.precoKgBonif = direita([/kg c\/ ?bonif/], null, entre(0.5, 20, true));

  // Linha da nota: "38.000 1,8453 70.123,45" (aves, valor por ave com 4 casas, valor total). Acha mesmo sem o cabeçalho.
  for (const linha of linhas) {
    const m = linha.replace(/(\d), (\d{2})\b/g, '$1,$2').match(/^\W*\d{1,3}(?:\.\d{3})+\s+(\d+,\d{4})\s+(\d{1,3}(?:\.\d{3})*,\d{2})\D*$/);
    if (m) { impressos.valorPorAveNota = lerNumero(m[1]); impressos.valorNota = lerNumero(m[2]); }
  }
  const total = direita(['total pagar'], null, (t) => centavos(t) && lerNumero(t) >= 0);
  campos.valorRecebido = decimal(total || (impressos.valorNota != null ? m2(impressos.valorNota) : ''));
  campos.valorPorAve = direita(['valor por ave entregue'], null, (t) => /^\d+,\d{2}$/.test(t) && entre(0.05, 10)(t))
    || (impressos.valorPorAveNota != null ? m2(impressos.valorPorAveNota) : '');

  // Cabeçalho: "Aviário.: 02 Lote.: 012" (a leitura pode trocar 0 por O).
  for (const linha of linhas) {
    const lote = linha.match(/\blote\s*\.?\s*:\s*([\dOolI|]+)\b/i);
    if (lote && !campos.numero) campos.numero = String(Number(corrigirDigitos(lote[1])) || '');
    const avi = linha.match(/avi.rio\s*\.?\s*:\s*([\dOolI|]+)\b/i);
    if (avi && !impressos.aviario) impressos.aviario = corrigirDigitos(avi[1]);
  }
  if (!campos.numero) campos.numero = '';

  const proc = acharRotulo(linhas, 'procedencia');
  const ultimaParte = proc ? (proc.linha.slice(proc.fim).match(/[A-Z0-9]+(?:-[A-Z0-9]+)+/i)?.[0].split('-').at(-1) ?? '') : '';
  campos.linhagem = linhagemParecida(ultimaParte);
  campos.sexo = sexoParecido(String(texto ?? ''));

  const fechamento = normal(String(texto ?? '')).includes('fechamento do lote');
  return {
    campos,
    naoLidos: OBRIGATORIOS.filter((k) => !campos[k]),
    impressos,
    ehAcerto: fechamento || rotulosAchados >= 3,
  };
}

/** Valor em reais no jeito do formulário: 70123.45 → "70123,45". */
const m2 = (n) => n.toFixed(2).replace('.', ',');

/** "COBE" → "COBB", "R0SS" → "ROSS": aceita até 1 letra diferente. */
function linhagemParecida(t) {
  const s = t.toUpperCase().replace(/0/g, 'O');
  return ['COBB', 'ROSS', 'HUBBARD'].find((nome) => distancia(s, nome) <= 1) ?? '';
}

/** Quantas letras precisam mudar (trocar, sobrar ou faltar) para um texto virar o outro. */
function distancia(a, b) {
  let ant = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const atual = [i];
    for (let j = 1; j <= b.length; j++) atual[j] = Math.min(ant[j] + 1, atual[j - 1] + 1, ant[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    ant = atual;
  }
  return ant[b.length];
}

/** MACHO, FEMEA ou MISTO, aceitando a primeira letra perdida ("ISTO" → MISTO). */
function sexoParecido(texto) {
  const m = texto.match(/\b[A-Za-z]?(ACHO|[EÊ]MEA|ISTO)\b/i);
  if (!m) return '';
  return { ACHO: 'MACHO', EMEA: 'FEMEA', ÊMEA: 'FEMEA', ISTO: 'MISTO' }[m[1].toUpperCase()] ?? '';
}

/** Dias inteiros entre "AAAA-MM-DD" (sem fuso). */
function dias(de, ate) {
  const utc = (s) => { const [a, m, d] = s.split('-').map(Number); return Date.UTC(a, m - 1, d); };
  return /^\d{4}-\d{2}-\d{2}$/.test(de) && /^\d{4}-\d{2}-\d{2}$/.test(ate) ? (utc(ate) - utc(de)) / 86400000 : NaN;
}

/**
 * Refaz as contas com os números lidos e compara com o que está impresso no acerto.
 * Devolve os campos que podem ter sido lidos errado ("Confira este número"). Conta sem algum número não marca nada.
 */
export function conferirAcerto(campos, impressos) {
  const suspeitos = new Set();
  const marcar = (...nomes) => nomes.forEach((n) => suspeitos.add(n));
  const pintos = lerNumero(campos.pintos), entregues = lerNumero(campos.entregues);
  const peso = Number(campos.pesoDigitos) / 1000, racao = lerNumero(campos.racaoKg);
  const ok = (...ns) => ns.every((n) => Number.isFinite(n) && n > 0);

  if (impressos.conversao != null && ok(racao, peso, entregues)
    && Math.abs(racao / (peso * entregues) - impressos.conversao) > 0.01) marcar('racaoKg', 'pesoDigitos', 'entregues');

  // Mortalidade: a porcentagem impressa é mais confiável que o número de mortes (que a leitura às vezes gruda num caractere).
  if (ok(pintos, entregues)) {
    if (impressos.mortalidadePct != null) {
      if (Math.abs(((pintos - entregues) / pintos) * 100 - impressos.mortalidadePct) > 0.05) marcar('pintos', 'entregues');
    } else if (impressos.mortes != null && Math.abs(pintos - entregues - impressos.mortes) > 0.5) marcar('pintos', 'entregues');
  }

  // Peso: peso bruto ≈ peso médio × entregues; crescimento diário ≈ peso ÷ idade.
  const bruto = lerNumero(campos.pesoBrutoKg);
  if (ok(bruto, peso, entregues) && Math.abs(bruto - peso * entregues) > bruto * 0.01) marcar('pesoDigitos', 'entregues', 'pesoBrutoKg');
  if (impressos.gmd != null && ok(peso, lerNumero(campos.idade)) && Math.abs((peso * 1000) / lerNumero(campos.idade) - impressos.gmd) > 1) marcar('pesoDigitos', 'idade');

  // Índice da Aurora: fica de 6 a 13 pontos acima do IEP do app (24 lotes reais); longe disso, foi lido errado.
  const iep = lerNumero(campos.iepAurora), idadeLote = lerNumero(campos.idade);
  const contaSuspeita = ['pintos', 'entregues', 'pesoDigitos', 'racaoKg', 'idade'].some((k) => suspeitos.has(k));
  if (!contaSuspeita && ok(iep, pintos, entregues, peso, racao, idadeLote)) {
    const viab = (entregues / pintos) * 100, conv = racao / (peso * entregues);
    const iepApp = ((viab * peso) / (idadeLote * conv)) * 100;
    // Não dá para saber qual número foi lido errado: marca os que entram na conta.
    if (Math.abs(iep - iepApp - 10) > 15) marcar('iepAurora', 'racaoKg', 'pesoDigitos', 'entregues');
  }

  const idade = lerNumero(campos.idade), d = dias(campos.dataAlojamento, campos.dataCarregamento);
  if (Number.isFinite(idade) && Number.isFinite(d) && Math.abs(idade - d) > 1.5) marcar('dataAlojamento', 'dataCarregamento', 'idade');

  // Valor: confere com o valor da nota e com "valor por ave × frangos entregues".
  const valor = lerNumero(campos.valorRecebido);
  if (Number.isFinite(valor)) {
    const porAve = lerNumero(campos.valorPorAve);
    if (impressos.valorNota != null && Math.abs(valor - impressos.valorNota) > 0.005) marcar('valorRecebido');
    if (impressos.valorPorAveNota != null && ok(entregues) && Math.abs(valor - impressos.valorPorAveNota * entregues) > Math.abs(valor) * 0.002 + 1) marcar('valorRecebido');
    if (Number.isFinite(porAve) && ok(entregues) && Math.abs(valor - porAve * entregues) > Math.abs(valor) * 0.01 + 1) marcar('valorRecebido');
  }
  return [...suspeitos];
}

/**
 * Junta duas leituras do mesmo acerto (a imagem lida de dois jeitos).
 * Igual nas duas: fica. Só uma leu: fica o que ela leu. Diferente: fica o da primeira e o campo é marcado
 * em `divergentes` ("Confira este número").
 */
export function juntarLeituras(a, b) {
  const campos = {};
  const divergentes = [];
  for (const k of new Set([...Object.keys(a.campos), ...Object.keys(b.campos)])) {
    const va = a.campos[k], vb = b.campos[k];
    campos[k] = va || vb || va;
    if (k !== 'idadeEditada' && va && vb && va !== vb) divergentes.push(k);
  }
  const impressos = {};
  for (const k of Object.keys(a.impressos)) impressos[k] = a.impressos[k] ?? b.impressos[k];
  return {
    campos,
    impressos,
    divergentes,
    naoLidos: OBRIGATORIOS.filter((k) => !campos[k]),
    ehAcerto: a.ehAcerto || b.ehAcerto,
  };
}
