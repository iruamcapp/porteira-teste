// Lote em andamento, dentro da aba Lotes: cartão, página do lote, iniciar, mortalidade, peso e finalizar.
import { ranking, resumo } from '../estatisticas.js';
import { el, campo, confirmar, dataBR, formatarEnquantoDigita } from './comum.js';
import * as A from '../andamento.js';
import * as R from '../racao.js';
import { pesoIdeal, FONTES } from '../tabelas.js';
import { lerValor, diasEntre, indicadores } from '../lancamento.js';
import { formatar, mascaraPeso } from '../numeros.js';
import { previsao, contexto, linhaPrevisao, toneladas } from './silos.js';
import { hojeISO } from './hoje.js';
import { editorLuz, resumoDeHoje } from './luz.js';
import { copiarPrograma } from '../luz.js';

let tela = null; // 'lote' | 'iniciar' | 'mortes' | 'peso' | 'finalizar' | 'luz' | 'carregar'
/** Mortes e pesos digitados e ainda não salvos. Sair da tela sem querer não perde. */
let digitado = { lote: null, mortes: {}, peso: {} };
const digitadoDe = (aberto) => { if (digitado.lote !== aberto.dataAlojamento) digitado = { lote: aberto.dataAlojamento, mortes: {}, peso: {} }; return digitado; };
/** Aviso para quem saiu da tela `lugar` sem tocar em Salvar. */
export function semSalvar(lugar) {
  if (lugar === 'lotes:and-mortes' && Object.keys(digitado.mortes).length) return 'Faltou salvar as mortes. O que você digitou está guardado na tela Mortalidade.';
  if (lugar === 'lotes:and-peso' && Object.keys(digitado.peso).length) return 'Faltou salvar o peso. O que você digitou está guardado na tela Peso.';
  return null;
}
let rascunhoLuz = null; // programa de luz do lote sendo editado, ainda não salvo
export const telaAndamento = () => tela;
export const fecharTelaAndamento = () => { tela = null; rascunhoLuz = null; };
export const abrirTelaAndamento = (qual) => { tela = qual; if (qual !== 'luz') rascunhoLuz = null; };

/** "2026-10-01T22:30" no horário do celular (formato do campo de data e hora). */
const dataHoraCampo = (d) => `${hojeISO(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const dataHoraBR = (iso) => { const d = new Date(iso); return `${dataBR(hojeISO(d))} às ${dataHoraCampo(d).slice(11)}`; };

export const LINHAGENS = [['', '—'], ['COBB', 'Cobb'], ['ROSS', 'Ross'], ['HUBBARD', 'Hubbard'], ['OUTRA', 'Outra']];
export const SEXOS = [['', '—'], ['MACHO', 'Macho'], ['FEMEA', 'Fêmea'], ['MISTO', 'Misto']];
const nomeDe = (lista, v) => (v ? lista.find(([x]) => x === v)?.[1] : null) ?? '—';

const ir = (app, qual) => () => { tela = qual; app.irPara('lotes'); };
const voltarAoLote = (app) => () => app.voltar('lotes', { tela: app.estado.aberto ? 'lote' : null });
const kgPeso = (g) => `${formatar(g / 1000, 3)} kg`;
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/** Os três números grandes: dia do lote, aves vivas, ração dura. */
function numerosGrandes(app, s, p) {
  const d = p.diasTotal;
  const lidos = R.todosLidos(p.silos);
  const dura = !lidos ? '—' : d == null ? '90+' : d < 1 ? '<1' : String(R.diasQueDura(new Date(), d));
  // Aves carregadas: em vez de "quantos dias dura", mostra o que sobrou.
  const terceiro = p.parado && lidos
    ? el('div', {}, el('strong', {}, toneladas(p.totalKg)), el('span', {}, 'sobrou nos silos'))
    : el('div', { class: lidos && d != null && d < 2 ? 'alerta' : '' }, el('strong', {}, dura),
      el('span', {}, !lidos ? 'leia os silos' : dura === '1' ? 'dia de ração' : 'dias de ração'));
  return el('div', { class: 'grandes' },
    el('div', {}, el('strong', {}, String(s.dia)), el('span', {}, 'dia do lote')),
    el('div', {}, el('strong', {}, formatar(s.vivas, 0)), el('span', {}, 'aves vivas')),
    terceiro);
}

export function cartaoAndamento(app) {
  const { aberto, aviarios } = app.estado;
  if (!aberto) return el('button', { type: 'button', class: 'largo iniciar-lote', onclick: ir(app, 'iniciar') }, 'Iniciar novo lote');
  const s = A.situacaoAberto(aberto, hojeISO());
  const nome = aviarios.find((a) => a.id === aberto.aviarioId)?.nome ?? '';
  const p = previsao(app.estado);
  return el('section', { class: 'card andamento' },
    el('h2', {}, `Lote em andamento${aviarios.length > 1 ? `, ${nome}` : ''}`),
    numerosGrandes(app, s, p),
    aberto.carregadoEm ? el('p', { class: 'aviso-silo' }, `Aves carregadas em ${dataHoraBR(aberto.carregadoEm)}. Falta finalizar com o acerto.`) : null,
    s.pendentes.length ? el('p', { class: 'pendente' }, plural(s.pendentes.length, 'dia sem mortalidade', 'dias sem mortalidade')) : null,
    linhaPrevisao(p),
    el('button', { type: 'button', class: 'primario largo', onclick: ir(app, 'lote') }, 'Abrir o lote'),
    el('button', { type: 'button', class: 'largo', onclick: ir(app, 'mortes') }, 'Lançar mortalidade'));
}

/** `importar()` abre o seletor de acertos; `lancar()` abre o formulário para fechar o lote. */
export function desenharAndamento(container, app, { importar, lancar }) {
  const topo = (titulo, voltar = voltarAoLote(app)) => el('div', { class: 'topo' }, el('h1', {}, titulo),
    el('button', { type: 'button', class: 'pequeno', onclick: voltar }, 'Voltar'));
  const sairDaPagina = () => app.voltar('lotes', { tela: null });
  const { aberto } = app.estado;
  if (tela === 'iniciar') return desenharInicio(container, app, topo);
  if (!aberto) { tela = null; app.irPara('lotes'); return; }
  if (tela === 'mortes') return desenharMortes(container, app, topo);
  if (tela === 'peso') return desenharPeso(container, app, topo);
  if (tela === 'finalizar') return desenharFinalizar(container, app, topo, { importar, lancar });
  if (tela === 'luz') return desenharLuz(container, app, topo);
  if (tela === 'iep') return desenharIep(container, app, topo, sairDaPagina);
  if (tela === 'carregar') return desenharCarregar(container, app, topo);
  return desenharLote(container, app, topo, sairDaPagina);
}

function desenharLote(container, app, topo, sair) {
  const { aberto, aviarios } = app.estado;
  const s = A.situacaoAberto(aberto, hojeISO());
  const p = previsao(app.estado);
  const u = A.ultimoPeso(aberto);
  const est = A.estimativas(aberto, hojeISO(), R.todosLidos(p.silos) ? p.totalKg : null, R.semLeitura(p.silos));
  const semPeso = A.pesagensPendentes(aberto, s.idade);
  const nome = aviarios.find((a) => a.id === aberto.aviarioId)?.nome ?? '';
  const irSilos = (qual) => () => app.irPara('silos', { tela: qual });

  const dados = [
    ['Data de alojamento', dataBR(aberto.dataAlojamento)],
    ['Aves alojadas', formatar(aberto.pintos, 0)],
    ['Linhagem e sexo', `${nomeDe(LINHAGENS, aberto.linhagem)}, ${nomeDe(SEXOS, aberto.sexo).toLowerCase()}`],
    ['Mortalidade de hoje', s.mortesHoje == null ? 'não lançada' : formatar(s.mortesHoje, 0)],
    ['Mortalidade total', `${formatar(s.mortes, 0)} (${formatar(s.pct, 2)} %)`],
    ['Dias sem lançar', String(s.pendentes.length)],
    ['Último peso médio', u ? `${kgPeso(u.g)} (dia ${u.semana})` : '—'],
    ...(u?.ideal ? [[`Ideal da linhagem no dia ${u.semana}`, `${kgPeso(u.ideal)} (${formatar(u.pctIdeal, 0)} %)`]] : []),
    ['Conversão estimada', est.ca ? formatar(est.ca, 2) : '—'],
    ['IEP estimado', est.iep ? formatar(est.iep, 0) : '—'],
  ];
  const leituraVelha = R.silosDe(app.estado).lista.some((x) => !x.lidoEm || diasEntre(hojeISO(new Date(x.lidoEm)), hojeISO()) > 7);

  container.replaceChildren(
    topo(`Lote atual${aviarios.length > 1 ? `, ${nome}` : ''}`, sair),
    numerosGrandes(app, s, p),
    ...[
      aberto.carregadoEm ? el('section', { class: 'card carregado' },
        el('p', {}, el('strong', {}, `Aves carregadas em ${dataHoraBR(aberto.carregadoEm)}.`), ' Os silos estão parados.'),
        el('button', { type: 'button', class: 'pequeno', onclick: ir(app, 'carregar') }, 'Mudar ou desmarcar')) : null,
      linhaPrevisao(p),
      !aberto.carregadoEm && R.todosLidos(p.silos) && !p.silos.aberto ? el('p', { class: 'aviso-silo' }, 'Marque na aba Silos de qual estão comendo.') : null,
      s.pendentes.length ? el('p', { class: 'pendente' }, `Mortalidade sem lançar: ${plural(s.pendentes.length, 'dia', 'dias')}.`) : null,
      semPeso.length ? el('p', { class: 'pendente' }, `Peso pendente: ${semPeso.join(', ')} dias de idade.`) : null,
      el('div', { class: 'acoes-lote' },
        el('button', { type: 'button', class: 'primario', onclick: ir(app, 'mortes') }, 'Lançar mortalidade'),
        el('button', { type: 'button', class: 'primario', onclick: ir(app, 'peso') }, 'Lançar peso'),
        el('button', { type: 'button', onclick: irSilos('ler') }, 'Ler silos'),
        el('button', { type: 'button', onclick: irSilos('chegou') }, 'Chegou ração')),
      el('section', { class: 'card' },
        el('dl', { class: 'dados' }, dados.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)])),
        el('p', { class: 'dica' }, est.motivo ? `${est.motivo}.` : `Estimativas: ${formatar(est.consumo, 0)} kg de ração consumida e peso de hoje calculado em ${kgPeso(est.pesoHoje)}, a partir da pesagem de ${est.semana} dias. O número oficial é o do acerto.`),
        est.ca && est.semSobra ? el('p', { class: 'pendente' }, 'A sobra de ração de quando alojou não foi informada: se tinha, a conversão está parecendo melhor do que é.') : null,
        leituraVelha && est.ca ? el('p', { class: 'pendente' }, 'Há silo sem leitura há mais de 7 dias.') : null,
        FONTES[aberto.linhagem] ? el('p', { class: 'dica fonte' }, `Peso ideal: tabela ${FONTES[aberto.linhagem]}.`) : null),
      el('section', { class: 'card' },
        el('h2', {}, 'Programa de luz'),
        el('p', {}, resumoDeHoje(aberto.luz, s.dia)),
        el('button', { type: 'button', class: 'largo', onclick: ir(app, 'luz') }, aberto.luz?.length ? 'Mudar só neste lote' : 'Montar o programa deste lote')),
      aberto.carregadoEm ? null : el('button', { type: 'button', class: 'largo', onclick: ir(app, 'carregar') }, 'Aves carregadas'),
      el('button', { type: 'button', class: 'largo separado', onclick: ir(app, 'iniciar') }, 'Corrigir dados do lote'),
      el('button', { type: 'button', class: 'largo finalizar', onclick: ir(app, 'finalizar') }, 'Finalizar lote'),
    ].filter(Boolean));
}

/** Tela do quadro "IEP e conversão": o número de agora, de onde ele sai e como está contra os lotes fechados. */
function desenharIep(container, app, topo, sair) {
  const { aberto, lotes } = app.estado;
  const s = A.situacaoAberto(aberto, hojeISO());
  const p = previsao(app.estado);
  const est = A.estimativas(aberto, hojeISO(), R.todosLidos(p.silos) ? p.totalKg : null, R.semLeitura(p.silos));
  const medias = resumo(lotes);
  const melhor = ranking(lotes, 'iep')[0];
  const vale = (n, casas) => (n == null ? '—' : formatar(n, casas));
  const linhas = (lista) => el('dl', { class: 'dados' }, lista.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]));
  const melhorCa = melhor ? indicadores(melhor) : null;
  container.replaceChildren(...[topo('IEP e conversão', sair),
    est.motivo
      ? el('section', { class: 'card' }, el('p', {}, el('strong', {}, `${est.motivo}.`)),
        s.dia < 21 ? el('p', { class: 'dica' }, `Hoje é o dia ${s.dia}. Antes da terceira semana a conta erra demais.`)
          : el('div', { class: 'botoes' }, el('button', { type: 'button', class: 'primario', onclick: ir(app, 'peso') }, 'Lançar peso'), el('button', { type: 'button', class: 'primario', onclick: () => app.irPara('silos', { tela: 'ler' }) }, 'Ler silos')))
      : el('div', { class: 'grandes dois' },
        el('div', {}, el('strong', {}, formatar(est.iep, 0)), el('span', {}, 'IEP estimado')),
        el('div', {}, el('strong', {}, formatar(est.ca, 2)), el('span', {}, 'conversão estimada'))),
    est.motivo ? null : el('section', { class: 'card' }, el('h2', {}, 'De onde sai a conta'), linhas([
      ['Ração consumida', `${formatar(est.consumo, 0)} kg`],
      ['Aves vivas', formatar(s.vivas, 0)],
      ['Peso de hoje, calculado', kgPeso(est.pesoHoje)],
      ['A partir da pesagem de', `${est.semana} dias`],
      ['Viabilidade', `${formatar(100 - s.pct, 1)} %`],
      ['Idade', `${s.idade} dias`],
    ]), est.semSobra ? el('p', { class: 'pendente' }, 'A sobra de ração de quando alojou não foi informada: se tinha, a conversão está parecendo melhor do que é.') : null,
    el('p', { class: 'dica' }, 'É só estimativa. O número oficial é o do acerto da Aurora.')),
    lotes.length ? el('section', { class: 'card' }, el('h2', {}, 'Contra os lotes fechados'),
      el('div', { class: 'tabela-iep' }, ...['', 'IEP', 'Conversão'].map((t) => el('b', {}, t)),
        ...[['Agora, estimado', vale(est.iep, 0), vale(est.ca, 2)], ['Sua média', vale(medias.iepMedio, 0), vale(medias.caMedia, 2)],
          melhor && [`Melhor, lote ${melhor.numero ?? '?'}`, vale(melhorCa.iep, 0), vale(melhorCa.ca, 2)]].filter(Boolean).flat().map((t) => el('span', {}, t))),
      el('p', { class: 'dica' }, 'O IEP da média e do melhor é o da Aurora.')) : null,
    el('button', { type: 'button', class: 'largo', onclick: ir(app, 'lote') }, 'Abrir o lote atual'),
  ].filter(Boolean));
}

function desenharFinalizar(container, app, topo, { importar, lancar }) {
  const s = A.situacaoAberto(app.estado.aberto, hojeISO());
  container.replaceChildren(topo('Finalizar lote'),
    el('section', { class: 'card' },
      s.pendentes.length
        ? el('p', { class: 'pendente', role: 'alert' }, `Atenção: ${plural(s.pendentes.length, 'dia está', 'dias estão')} sem mortalidade anotada. Dá para finalizar assim mesmo.`)
        : null,
      el('p', {}, 'Mande o acerto da Aurora. O app compara com o que você anotou e põe o lote na lista. O acerto é o número oficial.'),
      el('button', { type: 'button', class: 'primario largo', onclick: importar }, 'Mandar o acerto'),
      el('button', { type: 'button', class: 'largo', onclick: lancar }, 'Digitar o acerto à mão'),
      s.pendentes.length ? el('button', { type: 'button', class: 'largo', onclick: ir(app, 'mortes') }, 'Preencher os dias pendentes') : null));
}

/**
 * Põe o programa de luz no lote em andamento. O que já passou fica contado com o programa antigo; o novo vale daqui
 * para a frente. Se o lote não tinha programa, a conta desde a última leitura é refeita: a noite não gastou ração.
 */
export function usarLuz(e, linhas, agora = new Date()) {
  const silos = e.silos && e.aberto.luz?.length ? R.consolidar(e.silos, contexto(e), agora) : e.silos;
  return A.mudarLuz(silos ? { ...e, silos: { ...silos, desfazer: null } } : e, linhas);
}

function desenharLuz(container, app, topo) {
  const { aberto, luz: modelo } = app.estado;
  rascunhoLuz ??= copiarPrograma(aberto.luz);
  const redesenhar = () => desenharLuz(container, app, topo);
  container.replaceChildren(...[topo('Luz deste lote'),
    el('p', { class: 'dica' }, 'Muda só este lote. O modelo para os próximos fica em Ajustes. Dia 1 é o dia do alojamento.'),
    !rascunhoLuz.length && modelo?.length ? el('button', {
      type: 'button', class: 'largo', onclick: () => { rascunhoLuz = copiarPrograma(modelo); redesenhar(); },
    }, 'Copiar o modelo de Ajustes') : null,
    editorLuz(rascunhoLuz, aberto.luz, redesenhar, (linhas) => {
      app.alterar((e) => usarLuz(e, linhas), false);
      rascunhoLuz = null;
      app.avisar('Programa de luz salvo.');
      voltarAoLote(app)();
    })].filter(Boolean));
}

function desenharCarregar(container, app, topo) {
  const { aberto } = app.estado;
  const agora = new Date();
  const quando = el('input', {
    type: 'datetime-local', id: 'cg-quando', min: `${aberto.dataAlojamento}T00:00`, max: dataHoraCampo(agora),
    value: dataHoraCampo(aberto.carregadoEm ? new Date(aberto.carregadoEm) : agora),
  });
  const erro = el('p', { class: 'erro', role: 'alert' });
  const gravar = (iso, mensagem) => {
    app.alterar((e) => {
      if (!e.silos || !iso) return A.marcarCarregamento(e, iso);
      const solto = A.marcarCarregamento(e, null);
      const antiga = e.aberto.carregadoEm ? new Date(e.aberto.carregadoEm) : null;
      const silos = R.devolverDepoisDaCarga(e.silos, contexto(solto), new Date(iso), new Date(), antiga);
      return A.marcarCarregamento({ ...e, silos }, iso);
    }, false);
    app.avisar(mensagem);
    voltarAoLote(app)();
  };
  container.replaceChildren(topo('Aves carregadas'),
    el('section', { class: 'card' },
      el('p', { class: 'dica' }, 'A partir desta hora os silos param de descer. O que sobrar fica neles para o próximo lote. O lote continua aberto até você mandar o acerto.'),
      campo('Quando saiu o último caminhão', quando, { dica: 'Se cortaram a ração antes da apanha, coloque a hora do corte: é quando o silo parou de descer.' }), erro,
      el('button', {
        type: 'button', class: 'primario largo',
        onclick: () => {
          const d = new Date(quando.value);
          if (Number.isNaN(d.getTime()) || d > new Date() || hojeISO(d) < aberto.dataAlojamento) { erro.textContent = 'Escolha um dia e hora entre o alojamento e agora.'; return; }
          gravar(d.toISOString(), 'Aves carregadas. Silos parados.');
        },
      }, 'Marcar aves carregadas'),
      aberto.carregadoEm ? el('button', { type: 'button', class: 'largo perigo separado', onclick: () => gravar(null, 'Marca de carregamento tirada.') }, 'Desmarcar (ainda não carregaram)') : null));
}

/** Campo de peso em gramas, mostrado em kg: 187 → 0,187. */
function campoPeso(id, gramas) {
  const entrada = el('input', {
    type: 'text', id, inputmode: 'numeric', autocomplete: 'off', placeholder: '0,000', value: mascaraPeso(gramas ? String(gramas) : ''),
    oninput: (e) => { e.target.value = mascaraPeso(e.target.value); },
  });
  return { entrada, gramas: () => Number(entrada.value.replace(/\D/g, '')) || 0 };
}
const pesoAbsurdo = (semana, g, aberto) => {
  const ref = pesoIdeal(aberto.linhagem || 'COBB', aberto.sexo, semana) ?? pesoIdeal('COBB', aberto.sexo, semana);
  return g > 0 && (g < ref * 0.5 || g > ref * 1.5);
};
const confirmarPesos = (valores, aberto) => {
  const ruins = Object.entries(valores).filter(([w, g]) => pesoAbsurdo(Number(w), g, aberto));
  return !ruins.length || confirmar(`${ruins.map(([w, g]) => `Dia ${w}: ${kgPeso(g)} está muito fora do esperado.`).join('\n')}\n\nSalvar assim mesmo?`);
};

function desenharPeso(container, app, topo) {
  const { aberto } = app.estado;
  const s = A.situacaoAberto(aberto, hojeISO());
  const campos = A.SEMANAS.map((semana) => [semana, campoPeso(`p-${semana}`, aberto.pesagens?.[semana]?.g)]);
  const guardado = digitadoDe(aberto).peso;
  for (const [semana, c] of campos) {
    if (guardado[semana] != null) c.entrada.value = guardado[semana];
    c.entrada.addEventListener('input', () => { guardado[semana] = c.entrada.value; });
  }
  container.replaceChildren(topo('Peso médio'),
    Object.keys(guardado).length ? el('p', { class: 'aviso-silo', role: 'status' }, 'Tem peso digitado que ainda não foi salvo.') : '',
    el('p', { class: 'dica' }, 'Peso médio de uma ave, em kg. Semana sem peso fica pendente. O peso final vem do acerto.'),
    el('ul', { class: 'dias' }, campos.map(([semana, c]) => {
      const ideal = pesoIdeal(aberto.linhagem, aberto.sexo, semana);
      const chegou = s.idade >= semana;
      c.entrada.disabled = !chegou && !aberto.pesagens?.[semana];
      return el('li', {}, el('label', { for: c.entrada.id }, `${semana} dias`,
        el('span', { class: 'opcional bloco' }, !chegou ? 'ainda não chegou' : ideal ? `ideal ${kgPeso(ideal)}` : 'sem tabela da linhagem')), c.entrada);
    })),
    el('div', { class: 'salvar-fixo' }, el('button', {
      type: 'button', class: 'primario largo',
      onclick: () => {
        const valores = Object.fromEntries(campos.filter(([, c]) => !c.entrada.disabled).map(([w, c]) => [w, c.gramas()]));
        if (!confirmarPesos(valores, aberto)) return;
        app.alterar((e) => A.registrarPesos(e, valores, hojeISO()), false);
        digitado.peso = {};
        app.avisar('Peso salvo.');
        voltarAoLote(app)();
      },
    }, 'Salvar')));
}

function desenharInicio(container, app, topo) {
  const { aberto, aviarios } = app.estado;
  const sair = () => app.voltar('lotes', { tela: aberto ? 'lote' : null });
  const data = el('input', { type: 'date', id: 'i-data', max: hojeISO(), value: aberto?.dataAlojamento ?? hojeISO() });
  const inteiro = (id, valor, exemplo) => el('input', {
    type: 'text', id, inputmode: 'numeric', autocomplete: 'off', placeholder: exemplo,
    value: valor != null ? formatar(valor, 0) : '', oninput: (e) => formatarEnquantoDigita(e.target, 0, e),
  });
  const aves = inteiro('i-aves', aberto?.pintos, 'Ex.: 39.000');
  const lista = (id, opcoes, atual) => el('select', { id }, opcoes.map(([v, r]) => el('option', { value: v, selected: v === (atual ?? '') }, r)));
  const aviario = lista('i-aviario', aviarios.map((a) => [a.id, a.nome]), aberto?.aviarioId ?? aviarios[0].id);
  const linhagem = lista('i-linhagem', LINHAGENS, aberto?.linhagem);
  const sexo = lista('i-sexo', SEXOS, aberto?.sexo);

  const andamento = el('input', { type: 'checkbox', id: 'i-andamento', onchange: (e) => { extras.hidden = !e.target.checked; botao.textContent = e.target.checked ? 'Iniciar e ler os silos' : 'Iniciar lote'; } });
  const mortes = inteiro('i-mortes', null, 'Ex.: 850');
  const racao = inteiro('i-racao', null, 'Ex.: 72.000');
  const sobra = inteiro('i-sobra', null, '0');
  const pesos = A.SEMANAS.map((w) => [w, campoPeso(`i-peso-${w}`)]);
  const extras = el('div', { hidden: true },
    campo('Mortalidade até hoje (total)', mortes),
    campo('Ração já entregue neste lote (kg)', racao, { dica: 'Some as notas. Depois, lance só as que chegarem de agora em diante.' }),
    campo('Sobra nos silos quando alojou (kg)', sobra, { opcional: true, dica: 'Ração do lote anterior. Se não sabe, deixe em branco.' }),
    el('fieldset', { class: 'conflito' }, el('legend', {}, 'Pesagens que já tem (kg)'),
      el('div', { class: 'grade' }, pesos.map(([w, c]) => campo(`Dia ${w}`, c.entrada)))));
  const erro = el('p', { class: 'erro', role: 'alert' });
  const totais = aberto ? [
    ['mortesAntes', 'Mortalidade somada ao começar a usar', aberto.mortesAntes],
    ['racaoAntes', 'Ração já entregue ao começar a usar (kg)', aberto.racaoAntes],
    ['sobraInicial', 'Sobra nos silos quando alojou (kg)', aberto.sobraInicial],
  ].filter(([k]) => k === 'sobraInicial' || aberto[k] != null).map(([k, rotulo, v]) => [k, rotulo, inteiro(`i-${k}`, v, '')]) : [];
  const entregas = (aberto?.entregas ?? []).map((x) => el('li', {},
    el('span', {}, `${dataBR(x.data)}: ${formatar(x.kg, 0)} kg${A.ehDoProximo(aberto, x) ? ' (próximo lote)' : ''}`),
    el('button', {
      type: 'button', class: 'pequeno perigo',
      onclick: () => {
        if (!confirmar(`Apagar a entrega de ${formatar(x.kg, 0)} kg deste lote? Depois leia os silos para acertar o nível.`)) return;
        app.alterar((e) => A.apagarEntrega(e, x.id));
      },
    }, 'Apagar')));

  const botao = el('button', {
    type: 'button', class: 'primario largo',
    onclick: () => {
      const pintos = lerValor(aves.value);
      if (!data.value || data.value > hojeISO()) { erro.textContent = 'Escolha a data do alojamento (não pode ser no futuro).'; return; }
      if (!(Number.isInteger(pintos) && pintos > 0)) { erro.textContent = 'Digite quantas aves foram alojadas.'; return; }
      const dados = { aviarioId: aviario.value, dataAlojamento: data.value, pintos, linhagem: linhagem.value, sexo: sexo.value };
      const emAndamento = !aberto && andamento.checked;
      let valores = {};
      if (emAndamento) {
        const total = lerValor(mortes.value);
        if (!(Number.isInteger(total) && total >= 0 && total < pintos)) { erro.textContent = 'Digite a mortalidade até hoje (0 se não teve).'; return; }
        const entregue = lerValor(racao.value);
        if (!(entregue > 0)) { erro.textContent = 'Digite quantos kg de ração já chegaram neste lote.'; return; }
        const { idade } = A.situacaoAberto({ ...dados, mortes: {} }, hojeISO());
        valores = Object.fromEntries(pesos.map(([w, c]) => [w, c.gramas()]).filter(([w, g]) => g > 0 && w <= idade));
        if (!confirmarPesos(valores, dados)) return;
        Object.assign(dados, { mortesAntes: total, antesAte: hojeISO(), racaoAntes: entregue });
        if (sobra.value.trim()) dados.sobraInicial = lerValor(sobra.value) || 0;
      }
      for (const [k, , entrada] of totais) dados[k] = entrada.value.trim() ? lerValor(entrada.value) : undefined;
      app.alterar((e) => {
        let novo = e;
        if (!aberto) {
          dados.luz = copiarPrograma(e.luz); // cada lote guarda o seu programa
          // O consumo passa a contar agora; a sobra do lote anterior entra na conta deste.
          const agora = new Date();
          const silos = R.consolidar(R.silosDe(e), { aberto: null }, agora);
          if (!emAndamento && silos.lista.some((x) => x.quando)) dados.sobraInicial = Math.round(R.totalKg(silos));
          if (e.silos) novo = { ...e, silos: { ...silos, desfazer: null } };
        }
        return A.registrarPesos(A.iniciarLote(novo, dados), valores, hojeISO());
      }, false);
      if (emAndamento) { tela = 'lote'; app.trocar('lotes'); app.irPara('silos', { tela: 'ler' }); app.avisar('Agora leia os três silos e marque de qual estão comendo.'); return; }
      if (aberto) { sair(); return; }
      tela = 'lote';
      app.trocar('lotes');
    },
  }, aberto ? 'Salvar' : 'Iniciar lote');

  container.replaceChildren(topo(aberto ? 'Corrigir dados do lote' : 'Iniciar novo lote', sair),
    el('section', { class: 'card' },
      campo('Data do alojamento', data), campo('Aves alojadas', aves),
      el('div', { class: 'grade' }, campo('Linhagem', linhagem), campo('Sexo', sexo)),
      campo('Aviário', aviario),
      aberto ? null : el('label', { class: 'opcao', for: 'i-andamento' }, andamento, el('span', {}, 'Lote já em andamento (começar a usar no meio)')),
      aberto ? null : extras,
      totais.map(([, rotulo, entrada]) => campo(rotulo, entrada)),
      entregas.length ? [el('h2', {}, 'Entregas lançadas'), el('ul', { class: 'fila' }, entregas)] : null,
      erro, botao,
      aberto ? el('button', {
        type: 'button', class: 'largo perigo',
        onclick: () => {
          if (!confirmar('Cancelar o lote em andamento? Mortalidade, pesos e entregas anotados serão apagados.')) return;
          app.alterar((e) => A.encerrarAberto(e.silos ? { ...e, silos: R.fecharConsumo(e.silos, contexto(e), new Date(), new Date(), { soltar: false }) } : e), false);
          tela = null;
          app.irPara('lotes');
        },
      }, 'Cancelar este lote') : null));
}

function desenharMortes(container, app, topo) {
  const { aberto } = app.estado;
  const s = A.situacaoAberto(aberto, hojeISO());
  const mudados = digitadoDe(aberto).mortes;
  const linhas = [...s.dias].reverse().map((d) => {
    const jaSomado = d.data === aberto.antesAte;
    const entrada = el('input', {
      type: 'text', id: `m-${d.data}`, inputmode: 'numeric', autocomplete: 'off', placeholder: jaSomado ? 'a mais' : 'pendente',
      value: mudados[d.data] ?? (d.mortes == null ? '' : String(d.mortes)),
      oninput: (e) => { e.target.value = e.target.value.replace(/\D/g, ''); mudados[d.data] = e.target.value; },
    });
    return el('li', {}, el('label', { for: entrada.id }, `Dia ${d.dia}`, el('span', { class: 'opcional' }, ` ${dataBR(d.data).slice(0, 5)}`),
      jaSomado ? el('span', { class: 'opcional bloco' }, 'só as que não entraram no total') : null), entrada);
  });
  const salvar = () => {
    const c = A.conferirMortes(aberto, mudados);
    if (c.demais) { app.avisar('São mais mortes do que aves no lote. Confira os números.'); return; }
    if (c.dias.length && !confirmar(`${c.dias.map((d) => `${dataBR(d.data).slice(0, 5)}: ${formatar(d.mortes, 0)} mortes num dia é muito.`).join('\n')}\n\nSalvar assim mesmo?`)) return;
    app.alterar((e) => A.registrarMortes(e, mudados), false);
    digitado.mortes = {};
    app.avisar('Mortalidade salva.');
    voltarAoLote(app)();
  };
  container.replaceChildren(topo('Mortalidade'),
    Object.keys(mudados).length ? el('p', { class: 'aviso-silo', role: 'status' }, 'Tem mortes digitadas que ainda não foram salvas.') : '',
    el('p', { class: 'dica' }, 'Anote um dia ou vários. Dia em branco fica pendente e dá para preencher depois. Sem mortes, digite 0.'),
    aberto.mortesAntes != null ? el('p', { class: 'dica' }, `Total anotado até ${dataBR(aberto.antesAte)}: ${formatar(aberto.mortesAntes, 0)}.`) : '',
    el('ul', { class: 'dias' }, linhas),
    el('div', { class: 'salvar-fixo' }, el('button', {
      type: 'button', class: 'primario largo',
      onclick: salvar,
    }, 'Salvar')));
}
