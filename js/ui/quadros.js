// Conteúdo dos 12 quadros do painel. Cada um se arruma no tamanho que tem (w x h casinhas).
// `juntarDados` faz as contas uma vez por desenho; os quadros só mostram.
import { el } from './comum.js';
import { hojeISO } from './hoje.js';
import { miniSilo, proporcao, escalaDe } from './desenho-silo.js';
import { previsao, toneladas, alturas } from './silos.js';
import { mandarCopia } from './copia.js';
import * as A from '../andamento.js';
import * as R from '../racao.js';
import { linhaDoDia, minutosDeEscuro } from '../luz.js';
import { horasDeEscuro } from './luz.js';
import { pesoIdeal } from '../tabelas.js';
import { formatar } from '../numeros.js';
import { indicadores } from '../lancamento.js';
import { listarLotes, proximoNumero } from '../estado.js';
import { ranking, resumo } from '../estatisticas.js';
import { diasDesde } from '../backup.js';
import { notasDe, pendentes, alternarTarefa, emOrdem } from '../notas.js';

const LINHAGEM = { COBB: 'Cobb', ROSS: 'Ross', HUBBARD: 'Hubbard' };

export function juntarDados(estado, agora = new Date()) {
  const { aberto } = estado;
  const hoje = hojeISO(agora);
  const p = previsao(estado, agora);
  const lidos = R.todosLidos(p.silos);
  const s = aberto ? A.situacaoAberto(aberto, hoje) : null;
  const ultimo = listarLotes(estado, 'todos')[0] ?? null;
  const melhor = ranking(estado.lotes, 'iep')[0] ?? null;
  return {
    estado, agora, aberto, p, lidos, s, ultimo, melhor,
    aviario: aberto ? estado.aviarios.find((a) => a.id === aberto.aviarioId)?.nome ?? '' : '',
    numero: aberto ? proximoNumero(estado, aberto.aviarioId) : '',
    est: aberto ? A.estimativas(aberto, hoje, lidos ? p.totalKg : null) : null,
    peso: aberto ? A.ultimoPeso(aberto) : null,
    luz: aberto ? linhaDoDia(aberto.luz, s.dia) : null,
    medias: resumo(estado.lotes),
    backup: diasDesde(estado.ultimoBackup, agora),
    notas: notasDe(estado),
  };
}

// ---------- Peças ----------
const ICONES = {
  silo: 'M12 2l6 4v9l-4 5h-4l-4-5V6z',
  cruz: 'M12 2a7 7 0 00-7 7v12h14V9a7 7 0 00-7-7zm-1 5h2v3h3v2h-3v5h-2v-5H8v-2h3z',
  gauge: 'M12 3a9 9 0 019 9h-2a7 7 0 00-14 0H3a9 9 0 019-9zm1 9.3l4-5.3 1.4 1.1-4 5.5A2 2 0 1113 12.3z',
  luz: 'M12 2a7 7 0 014 12.7V17H8v-2.3A7 7 0 0112 2zM9 19h6v2H9z',
  nuvem: 'M12 4a6 6 0 015.7 4.1A4.5 4.5 0 0117.5 17H7a5 5 0 01-.6-10A6 6 0 0112 4zm-1 5v4H8l4 4 4-4h-3V9z',
  check: 'M9 16l-4-4 1.4-1.4L9 13.2l8.6-8.6L19 6z',
  gota: 'M12 3l5 3v7l-3 4h-4l-3-4V6zM8 20h8v2H8z',
};
function icone(nome) {
  const c = el('span', { class: 'ic', 'aria-hidden': 'true' });
  c.innerHTML = `<svg viewBox="0 0 24 24"><path d="${ICONES[nome]}"/></svg>`;
  return c;
}
const svg = (html, rotulo) => { const c = el('div', { class: 'q-graf', role: 'img', 'aria-label': rotulo }); c.innerHTML = html; return c; };
const pequeno = (ic, valor, texto, alerta) => [icone(ic), el('b', { class: `n${String(valor).length > 7 ? ' curto' : ''}${alerta ? ' ruim' : ''}` }, valor), el('span', { class: `m${alerta ? ' ruim' : ''}` }, texto)];
const rot = (texto, direita, classe = '') => el('div', { class: 'lb' }, el('span', {}, texto), direita ? el('i', { class: classe }, direita) : null);
const grande = (texto, unidade, tam = 23) => el('div', { class: 'n big', style: `font-size:${tam}px` }, texto, unidade ? el('small', {}, ` ${unidade}`) : null);
const lin = (texto, classe = '') => el('div', { class: `ln ${classe}` }, texto);
const texto = (t, classe = '') => el('p', { class: `q-texto ${classe}` }, t);
/** Linhas "nome ... valor", só quantas couberem em `alto` pontos. */
const linhas = (lista, alto) => lista.filter(Boolean).slice(0, Math.max(0, Math.floor(alto / 22)))
  .map(([a, b, classe]) => el('div', { class: 'rw' }, el('span', {}, a), el('b', { class: classe ?? '' }, b)));
const coluna = (valor, nome, classe = '') => el('div', {}, el('b', { class: `n ${classe}` }, valor), el('span', { class: 'm' }, nome));
const colunas = (...c) => el('div', { class: 'q-cols', style: `--n:${c.filter(Boolean).length}` }, c.filter(Boolean));
const semLote = (w) => (w === 1 ? pequeno('cruz', '—', 'sem lote') : [rot('Sem lote aberto'), texto('Toque para iniciar um lote.')]);
const pct = (n, casas = 1) => `${formatar(n, casas)}%`;
/** Nome que cabe num quadro pequeno: S1, S2... ou o nome que ele deu, se for curto. */
const curto = (d, x) => { const n = R.nomeProprio(x); return n && n.length <= 6 ? n : `S${d.p.silos.lista.findIndex((y) => y.id === x.id) + 1}`; };
const dias = (n) => `${n} ${n === 1 ? 'dia' : 'dias'}`;

// ---------- Gráficos ----------
/** Barras: `itens` = [{ v (null = sem lançar), nome }]. Marca o valor da maior e o da última. */
function barras(W, H, itens, rotulo) {
  const topo = 15, base = 16, passo = W / itens.length, larg = Math.min(24, passo * 0.62);
  const maior = Math.max(1, ...itens.map((i) => i.v ?? 0));
  const iMaior = itens.findIndex((i) => i.v === maior);
  const pula = Math.ceil(25 / passo);
  const chao = H - base;
  const o = itens.map((i, k) => {
    const x = passo * k + (passo - larg) / 2, meio = x + larg / 2;
    const nome = (itens.length - 1 - k) % pula === 0 ? `<text class="g-t" x="${meio}" y="${H - 3}" text-anchor="middle">${i.nome}</text>` : '';
    if (i.v == null) return `<rect class="g-falta" x="${x + 0.5}" y="${chao - 9}" width="${larg - 1}" height="8" rx="2"/>${nome}`;
    const h = i.v === 0 ? 1.5 : Math.max(3, (i.v / maior) * (chao - topo)), r = Math.min(4, h / 2, larg / 2);
    const valor = k === itens.length - 1 || (k === iMaior && itens.length - 1 - k >= pula) ? `<text class="g-k" x="${meio}" y="${chao - h - 4}" text-anchor="middle">${i.v}</text>` : '';
    return `<path class="g-b" d="M${x} ${chao}V${chao - h + r}Q${x} ${chao - h} ${x + r} ${chao - h}H${x + larg - r}Q${x + larg} ${chao - h} ${x + larg} ${chao - h + r}V${chao}Z"/>${valor}${nome}`;
  }).join('');
  return svg(`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><line class="g-a" x1="0" x2="${W}" y1="${chao}" y2="${chao}"/>${o}</svg>`, rotulo);
}

/** Pesagens (linha cheia) contra a tabela da linhagem (tracejada). */
function curvaPeso(d, W, H) {
  const { aberto, s } = d;
  const ideal = pesoIdeal(aberto.linhagem, aberto.sexo, 0) == null ? [] : Array.from({ length: 43 }, (_, i) => [i, pesoIdeal(aberto.linhagem, aberto.sexo, i)]);
  const meus = A.SEMANAS.filter((w) => aberto.pesagens?.[w]).map((w) => [w, aberto.pesagens[w].g]);
  const maior = Math.max(...ideal.map((q) => q[1]), ...meus.map((q) => q[1] * 1.15), 500);
  const E = 8, D = 8, T = 12, B = 16;
  const X = (dia) => (E + (dia / 42) * (W - E - D)).toFixed(1), Y = (g) => (H - B - (g / maior) * (H - T - B)).toFixed(1);
  const linha = (pts) => pts.map((q, i) => `${i ? 'L' : 'M'}${X(q[0])} ${Y(q[1])}`).join('');
  let o = [T, (T + H - B) / 2].map((y) => `<line class="g-g" x1="${E}" x2="${W - D}" y1="${y}" y2="${y}"/>`).join('') + `<line class="g-a" x1="${E}" x2="${W - D}" y1="${H - B}" y2="${H - B}"/>`;
  if (ideal.length) o += `<path class="g-i" d="${linha(ideal)}"/>`;
  if (s.idade <= 42) o += `<line class="g-h" x1="${X(s.idade)}" x2="${X(s.idade)}" y1="${T - 4}" y2="${H - B}"/>`;
  if (s.idade <= 33) o += `<text class="g-t" x="${Number(X(s.idade)) + 4}" y="${T}">hoje</text>`;
  o += `<path class="g-r" d="${linha(meus)}"/>${meus.map((q) => `<circle class="g-d" cx="${X(q[0])}" cy="${Y(q[1])}" r="4"/>`).join('')}`;
  o += [0, 14, 28, 42].map((n) => `<text class="g-t" x="${Math.min(W - 10, Math.max(6, X(n)))}" y="${H - 3}" text-anchor="middle">${n}</text>`).join('');
  return svg(`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${o}</svg>`, 'Peso das pesagens contra o ideal da linhagem, por dia de idade');
}

// ---------- Silos ----------
/** Desenho do silo com no máximo W x H pontos, sem perder a proporção. */
function desenho(x, W, H, aberto, escala = escalaDe([x])) {
  const alto = Math.floor(Math.min(H, W / proporcao(x, escala)));
  const [h1, h2] = alturas(x);
  const caixa = miniSilo(x, h1, h2, !x.real, escala);
  caixa.classList.add('no-quadro');
  if (aberto) caixa.classList.add('aberto');
  const s = caixa.querySelector('svg');
  s.style.height = `${alto}px`;
  s.style.width = `${alto * proporcao(x, escala)}px`;
  return caixa;
}
const siloAberto = (d) => (d.p.parado ? null : R.acharSilo(d.p.silos, d.p.silos.aberto));
const ton = (d, x) => (x.quando ? toneladas(R.kgDo(d.p.silos, x)) : '—');
const kgs = (d, x) => (x.quando ? formatar(R.kgDo(d.p.silos, x), 0) : '—');

/** Frase da seca: "seca entre 36 e 44 h", com ou sem o nome do silo. */
function fraseSeca(d, comNome) {
  const a = d.p.aberto;
  if (d.p.parado) return 'Aves carregadas, silos parados';
  if (!a) return !d.aberto ? 'Sem lote aberto' : siloAberto(d) ? 'Sem previsão ainda' : 'Marque o silo aberto';
  if (a.secou) return comNome ? `${a.silo.nome} deve ter secado` : 'Deve ter secado';
  const t = R.textoFaixa(d.agora, a.inicio, a.fim);
  return comNome ? `${a.silo.nome} ${t}` : t[0].toUpperCase() + t.slice(1);
}

/** A frase mais completa que cabe numa linha de `W` pontos. */
function fraseSecaCurta(d, comNome, W) {
  const a = d.p.aberto;
  const frases = [comNome && fraseSeca(d, true), fraseSeca(d, false), a && !a.secou && `Seca ${R.quandoSeca(d.agora, a.inicio)}`].filter(Boolean);
  return frases.find((f) => f.length * 6.7 <= W - 16) ?? frases.at(-1);
}

function silos({ w, h, W, H, d }) {
  const { lista } = d.p.silos;
  if (!lista.some((x) => x.quando)) return w === 1 ? pequeno('silo', 'Ler', 'os silos') : [rot('Silos'), texto('Leia o nível dos silos para ver aqui.')];
  const ab = siloAberto(d);
  if (w === 1) {
    const total = pequeno('silo', toneladas(d.p.totalKg), 'de ração');
    if (h === 1) return total;
    const x = ab ?? lista[0];
    return [...total, desenho(x, W, H - 112, true), el('b', { class: 'n' }, ton(d, x)), el('span', { class: 'm' }, ab ? `${curto(d, x)} aberto` : curto(d, x))];
  }
  if (h === 1) {
    return [rot(w === 2 ? 'Silos (t)' : 'Silos', w > 2 ? `${toneladas(d.p.totalKg)} no total` : ''),
      colunas(...lista.map((x) => coluna(w === 2 ? ton(d, x).replace(' t', '') : ton(d, x), w >= 4 && x === ab ? `${curto(d, x)} aberto` : curto(d, x), x === ab ? 'ab' : '')))];
  }
  if (w === 2) {
    const x = ab ?? lista[0];
    const alto = H - 18 - 40;
    return [rot('Silos', toneladas(d.p.totalKg)),
      el('div', { class: 'q-silo', style: `height:${alto}px` }, desenho(x, W * 0.45, alto, true),
        el('div', {}, el('span', { class: 'm' }, ab ? `${curto(d, x)} aberto` : curto(d, x)), el('b', { class: 'n' }, ton(d, x)),
          lista.filter((y) => y !== x).map((y) => el('span', { class: 'm' }, `${curto(d, y)} ${ton(d, y)}`)))),
      el('p', { class: 'q-alerta duas-linhas' }, fraseSeca(d, false))];
  }
  const alto = H - 18 - 28 - 34;
  return [rot('Silos', `${toneladas(d.p.totalKg)} no total`),
    el('div', { class: 'q-tres' }, lista.map((x) => el('div', { class: x === ab ? 'ab' : '' }, desenho(x, W / 3 - 6, alto, x === ab, escalaDe(lista)),
      el('b', { class: 'n' }, kgs(d, x)), el('span', { class: 'm' }, x === ab ? `${curto(d, x)} aberto` : curto(d, x))))),
    el('p', { class: 'q-alerta' }, fraseSecaCurta(d, w > 3, W))];
}

function silo({ w, h, W, H, d, q }) {
  const x = R.acharSilo(d.p.silos, q.silo) ?? d.p.silos.lista[0];
  const aberto = siloAberto(d) === x;
  if (!x.quando) return w === 1 ? pequeno('silo', 'Ler', curto(d, x)) : [rot(x.nome), texto('Leia o nível deste silo.')];
  const kg = R.kgDo(d.p.silos, x);
  const cabe = R.cabeKg(d.p.silos, x);
  const parte = Math.min(100, (kg / cabe) * 100);
  const marca = aberto ? 'aberto' : '';
  if (w === 1) {
    if (h === 1) return pequeno('silo', kg < 10000 ? `${formatar(kg, 0)} kg` : toneladas(kg), aberto ? `${curto(d, x)} aberto` : curto(d, x));
    return [el('span', { class: 'm' }, aberto ? `${curto(d, x)} aberto` : x.nome), desenho(x, W, H - 54, aberto), el('b', { class: 'n' }, toneladas(kg)), el('span', { class: 'm' }, R.TIPOS[x.tipo])];
  }
  if (h === 1) {
    return [rot(x.nome, marca), grande(formatar(kg, 0), 'kg', 21),
      el('div', { class: 'bar', role: 'img', 'aria-label': `${formatar(parte, 0)}% cheio` }, el('u', { style: `width:${parte}%` }))];
  }
  const alto = H - 20;
  return [rot(x.nome, marca), el('div', { class: 'q-silo', style: `height:${alto}px` }, desenho(x, W * 0.45, alto, aberto),
    el('div', {}, el('b', { class: 'n' }, w > 2 ? `${formatar(kg, 0)} kg` : toneladas(kg)),
      el('span', { class: 'm' }, `${R.TIPOS[x.tipo]}, ${formatar(parte, 0)}%`),
      el('span', { class: 'm' }, `cabe ${toneladas(cabe)}`),
      aberto ? el('span', { class: 'm forte' }, fraseSeca(d, false)) : null))];
}

function seca({ w, h, H, d }) {
  const a = d.p.aberto;
  if (!a || a.secou) {
    if (w === 1) return pequeno('gota', a ? 'Secou?' : '—', a ? curto(d, a.silo) : 'p/ secar', Boolean(a));
    return [rot('Próximo a secar'), texto(d.lidos || a ? fraseSeca(d, true) : 'Leia os silos para saber.', a ? 'ruim' : '')];
  }
  const { h1, h2 } = R.horasDaFaixa(d.agora, a.inicio, a.fim);
  const urgente = h1 < 48 ? 'ruim' : '';
  if (w === 1) {
    const base = pequeno('gota', h1 >= 100 ? dias(Math.floor(h1 / 24)) : `${h1}-${h2} h`, `${curto(d, a.silo)} seca`, h1 < 48);
    return h === 1 ? base : [...base, el('span', { class: 'm q-livre' }, R.quandoSeca(d.agora, a.inicio))];
  }
  const lembrete = R.horaDoLembrete(a.inicio, d.p.sono, d.agora, a.fim);
  const hora = `${String(lembrete.getHours()).padStart(2, '0')}:${String(lembrete.getMinutes()).padStart(2, '0')}`;
  const resto = H - 18 - 28 - 18;
  return [rot(`${a.silo.nome} seca`), grande(`entre ${h1} e ${h2} h`, '', w === 2 ? 17 : 23), lin(R.quandoSeca(d.agora, a.inicio), urgente),
    h > 1 ? el('div', { class: 'q-fundo' },
      resto > 60 ? el('p', { class: 'ln' }, `Lembrete: ${String(lembrete.getDate()).padStart(2, '0')}/${String(lembrete.getMonth() + 1).padStart(2, '0')} ${hora}`) : null,
      el('a', { class: 'q-botao q-acao', href: R.linkAgenda(a.silo.nome, lembrete), target: '_blank', rel: 'noopener' }, 'Pôr na agenda')) : null];
}

// ---------- Lote ----------
function lote({ w, h, H, d }) {
  if (!d.aberto) return semLote(w);
  const { s, aberto } = d;
  const vivas = formatar(s.vivas, 0);
  const nome = d.numero ? `Lote ${d.numero}` : 'Lote atual';
  if (w === 2 && h === 1) return [rot(nome), grande(`Dia ${s.dia}`), lin(`${vivas} aves vivas`)];
  const extras = [
    ['Mortes hoje', s.mortesHoje == null ? 'não lançou' : formatar(s.mortesHoje, 0), s.mortesHoje == null ? 'ruim' : ''],
    ['Alojadas', formatar(aberto.pintos, 0)],
    d.peso && ['Peso', `${formatar(d.peso.g / 1000, 3)} kg`],
    d.est.ca && ['Conversão est.', formatar(d.est.ca, 2)],
    s.pendentes.length && ['Sem lançar', dias(s.pendentes.length), 'ruim'],
    ['Linhagem', LINHAGEM[aberto.linhagem] ?? '—'],
    d.p.diasTotal && d.lidos && ['Ração dura', dias(Math.floor(d.p.diasTotal))],
    ['Mortes no total', formatar(s.mortes, 0)],
  ];
  if (w === 2) return [rot(nome), ...linhas([['Dia', String(s.dia)], ['Aves vivas', vivas], ['Mortalidade', pct(s.pct)], ...extras], H - 18)];
  return [rot(nome, aberto.carregadoEm ? 'aves carregadas' : ''),
    colunas(coluna(String(s.dia), 'dia'), coluna(vivas, 'aves vivas'), coluna(pct(s.pct), w === 3 ? 'mortal.' : 'mortalidade')),
    h > 1 ? el('div', { class: 'q-linhas' }, linhas(extras, H - 18 - 52)) : null];
}

function peso({ w, h, W, H, d }) {
  if (!d.aberto) return semLote(w);
  const u = d.peso;
  if (!u) return [rot('Peso x ideal'), texto(d.s.idade < 7 ? 'A primeira pesagem é no dia 7.' : 'Nenhuma pesagem lançada.')];
  const classe = u.pctIdeal != null && u.pctIdeal < 97 ? 'ruim' : '';
  const ideal = u.pctIdeal == null ? 'sem tabela da linhagem' : `${formatar(u.pctIdeal, 0)}% do ideal`;
  const kg = `${formatar(u.g / 1000, 3)}`;
  if (h === 1) {
    if (w === 2) return [rot(`Peso dia ${u.semana}`), grande(kg, 'kg'), lin(ideal, classe)];
    return [rot(`Peso no dia ${u.semana}`), colunas(coluna(`${kg} kg`, 'pesou'), u.ideal ? coluna(`${formatar(u.ideal / 1000, 3)} kg`, 'ideal') : null, u.pctIdeal && w > 3 ? coluna(pct(u.pctIdeal, 0), 'do ideal', classe) : null)];
  }
  return [rot('Peso x ideal', u.pctIdeal == null ? '' : pct(u.pctIdeal, 0), classe), lin(`dia ${u.semana}: ${kg} kg`),
    curvaPeso(d, W, H - 18 - 18 - 18),
    el('div', { class: 'q-leg' }, el('i'), 'lote', u.ideal ? [el('i', { class: 'tr' }), `ideal${w > 2 ? ` ${LINHAGEM[d.aberto.linhagem] ?? ''}` : ''}`] : null)];
}

function mort({ w, h, W, H, d }) {
  if (!d.aberto) return semLote(w);
  const { s, aberto } = d;
  const hoje = s.mortesHoje == null ? 'hoje: falta lançar' : `${formatar(s.mortesHoje, 0)} hoje`;
  const falta = s.mortesHoje == null && !aberto.carregadoEm ? 'ruim' : '';
  if (w === 1) {
    const base = pequeno('cruz', pct(s.pct), 'mortalidade');
    return h === 1 ? base : [...base, el('span', { class: `m q-livre ${falta}` }, s.mortesHoje == null ? 'falta hoje' : hoje), el('span', { class: 'm q-livre' }, `${formatar(s.mortes, 0)} no total`)];
  }
  if (h === 1) {
    if (w === 2) return [rot('Mortalidade'), grande(pct(s.pct)), lin(hoje, falta)];
    return [rot('Mortalidade'), colunas(coluna(pct(s.pct), 'do lote'), coluna(s.mortesHoje == null ? '—' : formatar(s.mortesHoje, 0), s.mortesHoje == null ? 'falta hoje' : 'hoje', falta), coluna(formatar(s.mortes, 0), 'no total'))];
  }
  const porDia = (larg, alto) => barras(larg, alto, s.dias.slice(-Math.max(4, Math.min(14, Math.floor(larg / 20)))).map((x) => ({ v: x.mortes, nome: x.dia })), 'Mortes por dia do lote');
  const cabeca = [rot('Mortalidade', pct(s.pct)), lin(hoje, falta)];
  const util = H - 36;
  if (w < 4) return [...cabeca, porDia(W, util)];
  const semanas = [];
  for (const x of s.dias) {
    const i = Math.ceil(x.dia / 7);
    const sem = semanas.find((y) => y.i === i) ?? (semanas.push({ i, v: null, nome: i }), semanas.at(-1));
    if (x.mortes != null) sem.v = (sem.v ?? 0) + x.mortes;
  }
  const bloco = (nome, graf) => el('div', {}, el('span', { class: 'm' }, nome), graf);
  if (h === 2) {
    const meio = Math.floor((W - 12) / 2);
    return [...cabeca, el('div', { class: 'q-dois' }, bloco('por dia do lote', porDia(meio, util - 16)), bloco('por semana', barras(meio, util - 16, semanas, 'Mortes por semana do lote')))];
  }
  const cada = Math.floor((util - 40) / 2);
  return [...cabeca, bloco('por dia do lote', porDia(W, cada)), bloco('por semana', barras(W, cada, semanas, 'Mortes por semana do lote'))];
}

function iep({ w, h, H, d }) {
  if (!d.aberto) return semLote(w);
  const { est, s, medias } = d;
  const m = [medias.iepMedio && formatar(medias.iepMedio, 0), medias.caMedia && formatar(medias.caMedia, 2)];
  if (est.motivo) {
    if (w === 1) return pequeno('gauge', '—', s.dia < 21 ? 'IEP dia 21' : 'IEP est.');
    return [rot('IEP estimado'), texto(s.dia < 21 ? 'Aparece a partir do dia 21.' : `${est.motivo}.`),
      h > 1 ? el('div', { class: 'q-linhas' }, linhas([m[0] && ['Média Aurora', m[0]], m[1] && ['Conv. média', m[1]]], H - 90)) : null];
  }
  const valor = formatar(est.iep, 0), ca = formatar(est.ca, 2);
  if (w === 1) {
    const base = pequeno('gauge', valor, 'IEP est.');
    return h === 1 ? base : [...base, el('b', { class: 'n q-livre' }, ca), el('span', { class: 'm' }, 'conversão')];
  }
  if (h === 1) return w === 2 ? [rot('IEP estimado'), grande(valor), lin(`conversão ${ca}`)]
    : [rot('Estimado hoje'), colunas(coluna(valor, 'IEP'), coluna(ca, 'conversão'), m[0] ? coluna(m[0], 'IEP médio') : null)];
  return [rot('Estimado hoje'), colunas(coluna(valor, 'IEP'), coluna(ca, 'conversão')),
    el('div', { class: 'q-linhas' }, linhas([
      m[0] && ['Média Aurora', m[0]], m[1] && ['Conv. média', m[1]],
      ['Peso de hoje', `${formatar(est.pesoHoje / 1000, 3)} kg`], ['Ração comida', toneladas(est.consumo)], ['Viabilidade', pct(100 - s.pct)], ['Idade', dias(s.idade)],
    ], H - 18 - 52))];
}

function luz({ w, h, H, d }) {
  if (!d.aberto) return semLote(w);
  const l = d.luz;
  if (!l) return w === 1 ? pequeno('luz', '24 h', 'sem progr.') : [rot('Luz de hoje'), texto('Sem programa: conta luz o dia todo.')];
  const escuro = minutosDeEscuro(l);
  if (w === 1) return h === 1 ? pequeno('luz', escuro ? l.apaga : '24 h', escuro ? 'apaga' : 'de luz')
    : [...pequeno('luz', escuro ? l.apaga : '24 h', escuro ? 'apaga' : 'de luz'), escuro ? [el('b', { class: 'n q-livre' }, l.acende), el('span', { class: 'm' }, 'acende')] : null];
  const cols = escuro
    ? colunas(coluna(l.apaga, 'apaga'), coluna(l.acende, 'acende'), w > 2 && l.pct != null ? coluna(pct(l.pct, 0), 'de luz') : null)
    : colunas(coluna('24 h', 'sem escuro'), w > 2 && l.pct != null ? coluna(pct(l.pct, 0), 'de luz') : null);
  return [rot('Luz de hoje', w > 2 ? `dia ${d.s.dia}` : ''), cols, h > 1 ? el('div', { class: 'q-linhas' }, linhas([
    w === 2 && l.pct != null && ['Luz', pct(l.pct, 0)],
    ['Escuro', escuro ? horasDeEscuro(l).replace(' de escuro', '') : 'não tem'],
    ['Vale até', l.ate === null ? 'o fim' : `dia ${l.ate}`],
  ], H - 18 - 52)) : null];
}

// ---------- Dia a dia ----------
export const LANCAR = [
  ['mortes', 'Mortes', (app) => app.abrirNoLote('mortes')],
  ['peso', 'Peso', (app) => app.abrirNoLote('peso')],
  ['racao', 'Ração', (app) => app.irPara('silos', { tela: 'chegou' })],
  ['silos', 'Ler silos', (app) => app.irPara('silos', { tela: 'ler' })],
];
function lancar({ w, h, app }) {
  if (w === 1 && h === 1) return [el('span', { class: 'mais', 'aria-hidden': 'true' }, '+'), el('span', { class: 'm' }, 'Lançar')];
  const cols = w === 1 ? 1 : w === 4 && h === 1 ? 4 : 2;
  return [w > 2 || (w === 2 && h > 1) || (w === 1 && h > 2) ? rot('Lançar') : null,
    el('div', { class: 'q-lancar', style: `--n:${cols}` }, LANCAR.map(([, nome, ir]) => el('button', { type: 'button', class: 'q-botao q-acao cheio', onclick: () => ir(app) }, nome)))];
}

/** Sobrando altura, cada tarefa ganha duas linhas; senão, uma. */
function listaTarefas(tarefas, alto, app) {
  const duas = tarefas.length * 40 <= alto;
  return tarefas.slice(0, Math.max(1, Math.floor(alto / (duas ? 40 : 32)))).map((t) => el('label', { class: `q-tarefa q-acao${t.feita ? ' feita' : ''}${duas ? ' duas' : ''}` },
    el('input', { type: 'checkbox', checked: t.feita, onchange: () => app.alterar((e) => alternarTarefa(e, t.id)) }), el('span', {}, t.dia && !t.feita ? el('b', {}, `${t.dia.slice(8)}/${t.dia.slice(5, 7)}${t.hora ? ` ${t.hora}` : ''} `) : null, t.texto)));
}

function notas({ w, h, H, d, app }) {
  const { tarefas, texto: anotado } = d.notas;
  const falta = pendentes(d.notas);
  const ordem = emOrdem(tarefas).filter((t) => !t.naoDeu);
  if (w === 1) {
    const base = pequeno('check', String(falta.length), falta.length === 1 ? 'pendente' : 'pendentes');
    return h > 1 && falta.length ? [...base, el('span', { class: 'm q-livre cortar', style: `--l:${(h - 1) * 5}` }, ordem[0].texto)] : base;
  }
  const vazio = 'Nenhuma tarefa. Toque para escrever.';
  if (w === 4 && h >= 3) {
    return [el('div', { class: 'q-dois cheio' },
      el('div', {}, rot('Tarefas', `${falta.length} ${falta.length === 1 ? 'falta' : 'faltam'}`), ordem.length ? listaTarefas(ordem, H - 18, app) : texto(vazio)),
      el('div', {}, rot('Notas'), el('p', { class: 'q-nota' }, anotado.trim() || 'Nada anotado.')))];
  }
  return [rot('Tarefas', tarefas.length ? `${falta.length} ${falta.length === 1 ? 'falta' : 'faltam'}` : ''), ordem.length ? listaTarefas(ordem, H - 18, app) : texto(vazio)];
}

function backup({ w, h, app, d }) {
  const n = d.backup;
  const velho = n == null || n > 7;
  const quando = n == null ? 'nunca' : n === 0 ? 'hoje' : `há ${dias(n)}`;
  if (w === 1) return pequeno('nuvem', quando, 'backup', velho);
  return [rot('Backup', h === 1 ? quando : '', velho ? 'ruim' : ''),
    h === 1 ? null : el('div', { class: velho ? 'ruim' : '' }, grande(quando, '', 21)),
    el('div', { class: 'q-fundo' }, el('button', { type: 'button', class: 'q-botao q-acao cheio', onclick: () => mandarCopia(app) }, 'Mandar cópia'))];
}

function ultimo({ w, h, H, d }) {
  if (!d.ultimo) return [rot('Último e melhor lote'), texto('Lance um lote para ver aqui.')];
  const dados = (l) => { const i = indicadores(l); return { nome: `Lote ${l.numero ?? '?'}`, iep: formatar(i.iep, 0), est: i.iepCalculado, ca: formatar(i.ca, 2), peso: formatar(l.pesoMedio, 2), mort: pct(i.mortalidade), idade: formatar(l.idade, 0) }; };
  const u = dados(d.ultimo), m = d.melhor && dados(d.melhor);
  const nada = { iep: '—', ca: '—', peso: '—', mort: '—', idade: '—' };
  const agora = d.aberto && {
    nome: 'Agora', est: true, iep: d.est.iep ? formatar(d.est.iep, 0) : '—', ca: d.est.ca ? formatar(d.est.ca, 2) : '—',
    peso: d.est.pesoHoje ? formatar(d.est.pesoHoje / 1000, 2) : d.peso ? formatar(d.peso.g / 1000, 2) : '—', mort: pct(d.s.pct), idade: String(d.s.idade),
  };
  if (h === 1) return [rot('IEP dos lotes', w > 2 && u.est ? 'último é estimado' : ''), colunas(coluna(u.iep, `último${d.ultimo.numero ? ` ${d.ultimo.numero}` : ''}`), coluna(m?.iep ?? '—', m && d.melhor.numero ? `melhor ${d.melhor.numero}` : 'melhor'), w > 3 && agora ? coluna(agora.iep, 'agora, est.') : null)];
  const cols = [['Último', u], ['Melhor', m ?? { ...nada, nome: '' }], w > 3 && agora && ['Agora', agora]].filter(Boolean);
  const medidas = [['IEP', 'iep'], [w > 2 ? 'Conversão' : 'Conv.', 'ca'], [w > 2 ? 'Peso (kg)' : 'Peso', 'peso'], [w > 2 ? 'Mortalidade' : 'Mort.', 'mort'], ['Idade', 'idade']];
  const cabem = Math.min(medidas.length, Math.floor((H - 18 - 34) / 22));
  const sobra = H - 18 - 34 - cabem * 22;
  return [rot('Último e melhor lote'),
    el('div', { class: 'q-tabela', style: `--n:${cols.length}` },
      el('span'), cols.map(([titulo, x]) => el('span', { class: 'tit' }, titulo, el('small', {}, titulo === 'Agora' ? 'estimado' : x.nome || '—'))),
      medidas.slice(0, cabem).map(([nome, k]) => [el('span', {}, nome), cols.map(([, x]) => el('b', {}, x[k]))])),
    sobra > 34 ? el('p', { class: 'q-texto' }, m ? `Melhor pelo IEP da Aurora.${u.est ? ' O do último é estimado.' : ''}` : 'O melhor aparece quando houver lote com o IEP da Aurora.') : !m && sobra >= 18 ? lin('Falta o IEP da Aurora') : null];
}

const DESENHOS = { silos, silo, lote, peso, mort, iep, seca, luz, lancar, notas, ultimo, backup };

/** Preenche `caixa` com o conteúdo do quadro. `coluna` é a largura de uma casinha, em pontos. */
export function preencher(caixa, q, d, app, coluna_) {
  const { w, h } = q;
  const W = Math.floor(w * coluna_ + (w - 1) * 8 - 20), H = h * 84 + (h - 1) * 8 - 18;
  caixa.className = `miolo${w === 1 ? ' P' : ''}`;
  caixa.replaceChildren(...DESENHOS[q.k]({ w, h, W: w === 1 ? W + 14 : W, H, d, q, app }).flat(3).filter(Boolean));
}

/** Abre a tela do quadro (fora do Editar). */
export function abrirQuadro(q, app) {
  const { aberto } = app.estado;
  const noLote = (tela) => app.abrirNoLote(aberto ? tela : 'iniciar');
  const semNada = !app.estado.silos;
  ({
    silos: () => app.irPara('silos', { tela: semNada ? 'ler' : 'lista' }),
    silo: () => app.irPara('silos', { tela: 'um', silo: q.silo }),
    seca: () => app.irPara('silos', { tela: semNada ? 'ler' : 'lista' }),
    lote: () => noLote('lote'),
    peso: () => noLote(aberto?.pesagens && Object.keys(aberto.pesagens).length ? 'lote' : 'peso'),
    mort: () => noLote('mortes'),
    iep: () => noLote('iep'),
    luz: () => noLote('luz'),
    lancar: () => app.irPara('lancar'),
    notas: () => app.irPara('notas'),
    ultimo: () => app.irPara('estatisticas'),
    backup: () => app.irPara('configuracoes'),
  })[q.k]();
}
