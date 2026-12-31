// Aba Lotes: lista dos lotes lançados, aviso de lote faltando e lançamento/edição.
import { el, campo, confirmar, dataBR, diaLocal, piscar, recolher } from './comum.js';
import { desenharFormulario } from './formulario-lote.js';
import {
  importacaoEmAndamento, importacaoVisivel, iniciarImportacao, desenharImportacao, pausarImportacao, continuarImportacao,
  resumoImportacao, descartarImportacao,
} from './importacao.js';
import { rascunhoVazio, loteParaRascunho, indicadores, rascunhoDeDefeituoso } from '../lancamento.js';
import { cartaoAndamento, desenharAndamento, telaAndamento, fecharTelaAndamento, abrirTelaAndamento } from './andamento.js';
import { mandarCopia } from './copia.js';
import { desenharResumo } from './resumo-lote.js';
import { apagarFoto } from '../fotos.js';
import { diasDesde } from '../backup.js';
import { listarLotes, excluirLote, marcarNaoExiste, proximoNumero } from '../estado.js';
import { lotesFaltando } from '../estatisticas.js';
import { compararComMedia } from '../classificacao.js';
import { formatar } from '../numeros.js';

// Ficam fora da função para não se perderem ao redesenhar ou trocar de aba.
import { hojeISO } from './hoje.js';

let formulario = null; // { rascunho, loteId } enquanto o formulário está aberto
let resumido = null; // id do lote no "Resumo completo"
let ultimoResumido = null; // para o gesto de voltar cair no mesmo resumo
let recemSalvo = null; // id do lote que acabou de ser salvo, para destacar na lista

const reais = (n) => `R$ ${formatar(n, 2)}`;
const reaisCurto = (n) => `R$ ${formatar(n, 0)}`;

/** Em que tela da aba Lotes o produtor está (para o gesto de voltar do celular). */
export function subtela() {
  if (importacaoVisivel()) return 'importacao';
  if (formulario) return 'formulario';
  if (resumido) return 'resumo';
  return telaAndamento() ? `and-${telaAndamento()}` : 'lista';
}

const temDigitado = (r) => ['numero', 'dataAlojamento', 'dataCarregamento', 'pintos', 'entregues', 'pesoDigitos', 'racaoKg', 'valorRecebido'].some((k) => String(r[k] ?? '').trim());

/**
 * Leva a aba Lotes para a tela pedida pelo gesto de voltar/avançar. Devolve false se o produtor
 * preferiu ficar (ex.: não quis descartar o lote que estava digitando).
 */
export function irParaSubtela(destino) {
  if (destino === 'importacao') { continuarImportacao(); return true; }
  if (importacaoVisivel()) pausarImportacao(); // a importação fica guardada; um aviso na lista deixa continuar
  if (destino === 'formulario') return true;
  if (destino === 'resumo') { if (ultimoResumido) resumido = ultimoResumido; destino = 'lista'; } else resumido = null;
  if (destino?.startsWith('and-')) { formulario = null; abrirTelaAndamento(destino.slice(4)); return true; }
  fecharTelaAndamento();
  if (formulario) {
    if (formulario.loteId == null && !temDigitado(formulario.rascunho)) { formulario = null; return true; }
    if (!confirmar(formulario.loteId ? 'Sair sem salvar as alterações?' : 'Sair e descartar o lote que você está lançando?')) return false;
    formulario = null;
  }
  return true;
}

export function desenhar(container, app, opcoes = {}) {
  const { estado } = app;
  const umAviario = estado.aviarios.length === 1;
  const filtro = estado.aviarios.some((a) => a.id === estado.prefs.aviarioLotes) ? estado.prefs.aviarioLotes : 'todos';
  const nomeAviario = (id) => estado.aviarios.find((a) => a.id === id)?.nome ?? '—';

  if (opcoes.tela !== undefined) {
    resumido = null; if (opcoes.tela) abrirTelaAndamento(opcoes.tela); else fecharTelaAndamento(); }
  if (importacaoVisivel()) { desenharImportacao(container, app); return; }
  if (opcoes.resumo) { fecharTelaAndamento(); resumido = opcoes.resumo; ultimoResumido = opcoes.resumo; }
  if (opcoes.lancar) {
    resumido = null;
    const aviarioId = opcoes.aviarioId ?? (filtro !== 'todos' ? filtro : estado.aviarios[0].id);
    formulario = { rascunho: rascunhoVazio(aviarioId, opcoes.numero ?? proximoNumero(estado, aviarioId)), loteId: null };
  }
  if (formulario) {
    desenharFormulario(container, app, {
      ...formulario,
      aoMudar: () => {},
      aoTerminar: (salvoId, proximo) => {
        if (salvoId) fecharTelaAndamento();
        if (proximo) {
          const { aviarioId } = formulario.rascunho;
          formulario = { rascunho: rascunhoVazio(aviarioId, proximoNumero(app.estado, aviarioId)), loteId: null };
        } else {
          formulario = null;
          recemSalvo = salvoId ?? null;
          if (resumido) { if (salvoId) resumido = ultimoResumido = salvoId; app.voltar('lotes'); return; }
        }
        app.irPara('lotes');
      },
    });
    return;
  }

  const seletor = el('input', {
    type: 'file', accept: '.pdf,application/pdf,image/*', multiple: true, hidden: true, 'aria-label': 'Escolher acertos',
    onchange: (e) => { if (e.target.files.length) { fecharTelaAndamento(); iniciarImportacao(e.target.files, app); } },
  });
  const abrirFormulario = (rascunho, loteId = null, extra = {}) => { formulario = { rascunho, loteId, ...extra }; app.irPara('lotes'); };
  const loteResumido = resumido && estado.lotes.find((l) => l.id === resumido);
  if (!loteResumido) resumido = null;
  if (loteResumido) {
    const { mortalidadeAjustada: _fora, ...outrosNumeros } = loteResumido.extras;
    desenharResumo(container, app, loteResumido, {
      voltar: () => app.voltar('lotes', { tela: null }),
      editar: () => abrirFormulario(loteParaRascunho(loteResumido), loteResumido.id),
      excluir: () => excluir(loteResumido, () => { resumido = null; app.voltar('lotes', { tela: null }); }),
      extras: extrasPreenchidos(outrosNumeros),
    });
    return;
  }
  if (telaAndamento()) {
    container.replaceChildren();
    desenharAndamento(container, app, {
      importar: () => seletor.click(),
      lancar: () => {
        const { aberto } = app.estado;
        const r = rascunhoVazio(aberto.aviarioId, proximoNumero(app.estado, aberto.aviarioId));
        const dataCarregamento = aberto.carregadoEm ? hojeISO(new Date(aberto.carregadoEm)) : r.dataCarregamento;
        abrirFormulario({ ...r, dataCarregamento, dataAlojamento: aberto.dataAlojamento, pintos: formatar(aberto.pintos, 0), linhagem: aberto.linhagem ?? '', sexo: aberto.sexo ?? '' }, null, { fechaAberto: true });
      },
    });
    container.append(seletor);
    return;
  }
  const dias = diasDesde(estado.ultimoBackup);
  const comAurora = estado.lotes.map((l) => l.extras.iepAurora).filter((v) => v != null);
  const mediaAurora = comAurora.reduce((a, b) => a + b, 0) / comAurora.length;
  const lotes = listarLotes(estado, filtro);
  const avisos = estado.aviarios
    .filter((a) => filtro === 'todos' || a.id === filtro)
    .map((a) => ({ aviario: a, faltam: lotesFaltando(estado.lotes, estado.naoExistem, a.id) }))
    .filter((x) => x.faltam.length);

  // replaceChildren não aceita listas nem null: achata e tira os vazios.
  container.replaceChildren(...[
    el('h1', {}, 'Lotes'),
    // Importar: o seletor de arquivos do celular (PDF ou imagem, vários de uma vez; o Google Drive aparece ali).
    el('div', { class: 'botoes botoes-lotes' },
      el('button', { type: 'button', onclick: () => seletor.click() }, 'Importar acertos'),
      el('button', { type: 'button', class: 'primario', onclick: () => app.irPara('lotes', { lancar: true }) }, '+ Lançar lote')),
    seletor,
    estado.lotes.length ? el('button', { type: 'button', class: 'largo ver-estatisticas', onclick: () => app.irPara('estatisticas') }, 'Estatísticas e valores dos lotes') : null,
    estado.lotes.length || estado.aberto ? el('div', { class: `backup-linha${dias == null || dias > 7 ? ' atrasado' : ''}` },
      el('span', {}, dias == null ? 'Ainda sem cópia de segurança' : dias === 0 ? 'Último backup: hoje' : `Último backup há ${dias} ${dias === 1 ? 'dia' : 'dias'}`),
      el('button', { type: 'button', class: 'pequeno', onclick: () => mandarCopia(app) }, 'Mandar cópia')) : null,
    (estado.defeituosos ?? []).map(avisoDefeituoso),
    cartaoAndamento(app),
    importacaoEmAndamento() ? avisoImportacao() : null,
    avisos.map(avisoFaltando),
    umAviario ? null : el('section', { class: 'card filtro' },
      campo('Aviário', el('select', {
        id: 'c-filtro-lotes',
        onchange: (e) => app.alterar((s) => ({ ...s, prefs: { ...s.prefs, aviarioLotes: e.target.value } })),
      },
      el('option', { value: 'todos', selected: filtro === 'todos' }, 'Todos os aviários'),
      estado.aviarios.map((a) => el('option', { value: a.id, selected: a.id === filtro }, a.nome))))),
    lotes.length
      ? el('ul', { class: 'lotes' }, lotes.map((l) => el('li', {}, item(l))))
      : el('section', { class: 'card vazio-lotes' },
        el('p', {}, 'Nenhum lote lançado ainda.'),
        el('p', { class: 'dica' }, 'Pegue o acerto da Aurora de um lote e toque em "Lançar lote". Com 2 lotes ou mais, a aba Estatísticas mostra os gráficos.')),

  ].flat().filter(Boolean));

  if (recemSalvo) {
    const novo = container.querySelector(`[data-lote="${recemSalvo}"]`);
    recemSalvo = null;
    if (novo) { novo.scrollIntoView({ block: 'nearest' }); piscar(novo); }
  }

  /** Importação guardada (o produtor voltou ou fechou o app): continuar ou descartar. */
  function avisoImportacao() {
    const r = resumoImportacao();
    const texto = r.interrompida ? 'A leitura foi interrompida. Continuar ou descartar?'
      : r.fase === 'lendo' ? `Lendo os acertos: ${(r.lendo?.i ?? 0) + 1} de ${r.total}…`
      : r.fase === 'conferindo' ? `Você tem ${r.faltam} ${r.faltam === 1 ? 'acerto' : 'acertos'} para conferir.`
        : 'A importação de acertos terminou. Veja o resumo.';
    return el('section', { class: 'card faltando importacao-guardada', role: 'status' },
      el('p', {}, el('strong', {}, 'Importação de acertos. '), texto),
      el('div', { class: 'botoes' },
        el('button', { type: 'button', class: 'pequeno primario', onclick: () => { continuarImportacao(); app.irPara('lotes'); } }, 'Continuar'),
        el('button', {
          type: 'button', class: 'pequeno',
          onclick: () => { if (confirmar('Descartar a importação? Os acertos que ainda não foram salvos se perdem; os já salvos continuam.')) descartarImportacao(); app.irPara('lotes'); },
        }, 'Descartar')));
  }

  function avisoDefeituoso(bruto, indice) {
    return el('section', { class: 'card faltando', role: 'alert' },
      el('p', {}, el('strong', {}, `Lote ${bruto?.numero ?? '?'} com defeito. `), 'Ele está guardado à parte; os outros estão normais.'),
      el('div', { class: 'botoes' },
        el('button', {
          type: 'button', class: 'pequeno primario',
          onclick: () => abrirFormulario(rascunhoDeDefeituoso(bruto, estado.aviarios), null, { defeituoso: bruto }),
        }, 'Recuperar'),
        el('button', {
          type: 'button', class: 'pequeno perigo',
          onclick: () => {
            if (confirmar('Apagar de vez este lote com defeito?')) app.alterar((e) => ({ ...e, defeituosos: (e.defeituosos ?? []).filter((_, i) => i !== indice) }));
          },
        }, 'Apagar')));
  }

  function avisoFaltando({ aviario, faltam }) {
    const primeiro = faltam[0];
    const texto = faltam.length === 1
      ? [el('strong', {}, `Falta o lote ${primeiro}`), ` do ${aviario.nome}. Ele existiu?`]
      : [el('strong', {}, `Faltam ${faltam.length} lotes`), ` no ${aviario.nome}: ${listaNumeros(faltam)}. O lote ${primeiro} existiu?`];
    const cartao = el('section', { class: 'card faltando', role: 'status' },
      el('p', {}, texto),
      el('div', { class: 'botoes' },
        el('button', { type: 'button', class: 'pequeno primario', onclick: () => app.irPara('lotes', { lancar: true, aviarioId: aviario.id, numero: primeiro }) }, `Lançar o lote ${primeiro}`),
        el('button', {
          type: 'button', class: 'pequeno',
          onclick: () => {
            if (!confirmar(`Confirmar que o lote ${primeiro} do ${aviario.nome} não existe? O aviso dele não volta mais.`)) return;
            recolher(cartao, () => app.alterar((e) => marcarNaoExiste(e, aviario.id, primeiro)));
          },
        }, 'Não existe')));
    return cartao;
  }

  function excluir(l, depois) {
    const nome = l.numero ? `o lote ${l.numero}` : 'este lote';
    if (!confirmar(`Excluir ${nome} do ${nomeAviario(l.aviarioId)}, com a foto do acerto? Não dá para desfazer.`)) return;
    app.alterar((e) => excluirLote(e, l.id), !depois);
    apagarFoto(l.id);
    app.avisar(`${nome[0].toUpperCase()}${nome.slice(1)} foi excluído.`);
    depois?.();
  }

  function item(l) {
    const i = indicadores(l);
    const c = !i.iepCalculado && comAurora.length >= 3 ? compararComMedia(i.iep, mediaAurora) : null;
    const antigo = l.origem === 'calculadora-antiga';
    const semValor = l.valorRecebido == null;
    const { mortalidadeAjustada: _fora, ...extras } = l.extras;
    const linhas = [
      [i.iepCalculado ? 'IEP estimado' : 'IEP da Aurora', formatar(i.iep, 0)],
      ['Conversão alimentar', formatar(i.ca, 3)],
      ['Peso médio', `${formatar(l.pesoMedio, 3)} kg`],
      ['Idade de carregamento', `${formatar(l.idade, Number.isInteger(l.idade) ? 0 : 2)} dias`],
      ['Valor recebido', semValor ? '—' : reais(l.valorRecebido)],
      ...(i.iepCalculado ? [] : [['IEP estimado pelo app', formatar(i.iepApp, 0)]]),
      ['Aviário', nomeAviario(l.aviarioId)],
      ['Alojamento', dataBR(l.dataAlojamento) || '—'],
      ['Início do carregamento', dataBR(l.dataCarregamento) || '—'],
      ['Pintos alojados', formatar(l.pintos, 0)],
      ['Frangos entregues', formatar(l.entregues, 0)],
      ['Ração consumida', `${formatar(l.racaoKg, 0)} kg`],
      ['Ganho médio diário', `${formatar(i.gmd, 1)} g/dia`],
      ...extrasPreenchidos(extras),
    ];

    return el('details', { class: `lote${semValor ? ' incompleto' : ''}`, 'data-lote': l.id },
      el('summary', {},
        el('div', { class: 'num' }, l.numero ?? '?', el('small', {}, nomeAviario(l.aviarioId))),
        el('div', { class: 'meio' },
          el('span', {}, l.dataCarregamento ? `Carregado em ${dataBR(l.dataCarregamento)}` : `Finalizado em ${diaLocal(l.lancadoEm)}`),
          el('b', {}, semValor ? 'Falta o valor recebido' : reaisCurto(l.valorRecebido))),
        el('div', { class: 'dir' },
          el('b', {}, formatar(i.iep, 0)),
          i.iepCalculado ? el('span', { class: 'marca' }, 'IEP estimado') : c ? el('span', { class: `marca n-${c.nivel}` }, c.nome) : null)),
      el('div', { class: 'corpo' },
        antigo ? el('p', { class: 'dica' }, 'Este lote veio da calculadora antiga. Toque em Editar para completar com os dados do acerto.') : null,
        el('button', { type: 'button', class: 'primario largo abrir-resumo', onclick: () => app.irPara('lotes', { resumo: l.id }) }, 'Resumo completo do lote'),
        el('dl', { class: 'dados' }, linhas.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)])),
        el('div', { class: 'botoes' },
          el('button', { type: 'button', onclick: () => abrirFormulario(loteParaRascunho(l), l.id) }, 'Editar'),
          el('button', {
            type: 'button', class: 'perigo',
            onclick: () => excluir(l),
          }, 'Excluir'))));
  }
}

const listaNumeros = (nums) => (nums.length > 5 ? `${nums.slice(0, 5).join(', ')}…` : `${nums.slice(0, -1).join(', ')} e ${nums.at(-1)}`);

const ROTULOS_EXTRAS = {
  // mortalidade fica fora do lote fechado (pedido do produtor)
  linhagem: 'Linhagem', sexo: 'Sexo', caAjustada: 'Conversão ajustada',
  condenacaoTotalPct: 'Condenação total (%)', condenacaoParcialPct: 'Condenação parcial (%)', pesoBrutoKg: 'Peso bruto (kg)',
  valorPorAve: 'Valor por ave (R$)', precoKgBonif: 'Preço por kg c/ bonif. (R$)', trocaCama: 'Troca de cama', observacoes: 'Observações',
};

function extrasPreenchidos(extras) {
  return Object.entries(ROTULOS_EXTRAS)
    .filter(([k]) => extras[k] != null && extras[k] !== '')
    .map(([k, rotulo]) => [rotulo, typeof extras[k] === 'number' ? formatar(extras[k], Number.isInteger(extras[k]) ? 0 : 3) : extras[k]]);
}
