// Formulário de lançamento/edição de um lote. Os campos seguem a ordem do acerto da Aurora.
import { el, campo, confirmar, revelar, mostrarErro, formatarEnquantoDigita } from './comum.js';
import {
  idadeSugerida, validarRascunho, avisosRascunho, rascunhoParaLote, previaRascunho, numerosForaDoNormal,
} from '../lancamento.js';
import { fechaOAberto, compararComAcerto, anotacoesDoLote } from '../andamento.js';
import { fecharConsumo } from '../racao.js';
import { LINHAGENS, SEXOS } from './andamento.js';
import { contexto } from './silos.js';
import { oferecerCopia } from './copia.js';
import { salvarLote, acharDuplicado, excluirLote, novoId } from '../estado.js';
import { formatar, mascaraPeso } from '../numeros.js';
import { moverFoto } from '../fotos.js';

const EXTRAS = [
  ['caAjustada', 'Conversão alim. ajustada', 'decimal'],
  ['mortalidadeAjustada', 'Mortalidade ajustada (%)', 'decimal'],
  ['condenacaoTotalPct', 'Condenação total (%)', 'decimal'],
  ['condenacaoParcialPct', 'Condenação parcial (%)', 'decimal'],
  ['pesoBrutoKg', 'Peso bruto (kg)', 'decimal'],
  ['valorPorAve', 'Valor por ave entregue (R$)', 'decimal'],
  ['precoKgBonif', 'Preço por kg c/ bonificação (R$)', 'decimal'],
  ['trocaCama', 'Troca de cama', 'numeric'],
];

/**
 * @param {{ rascunho: object, loteId?: string, aoMudar: (r: object) => void, aoTerminar: (salvoId?: string) => void,
 *   importacao?: { titulo: string, nomeArquivo: string, imagemURL?: string, naoLidos: string[], suspeitos: string[], aoPular: () => void, aoParar: () => void } }} opcoes
 * O rascunho é alterado no lugar (é do dono da tela), e aoMudar avisa a cada tecla.
 * Com , é a conferência de um acerto lido: mostra o acerto, marca os campos e troca os botões.
 */
export function desenharFormulario(container, app, { rascunho: r, loteId, aoMudar, aoTerminar, importacao, fechaAberto, defeituoso }) {
  const { estado } = app;
  let mostrarVazios = false;

  const mudar = (campoNome, valor) => { r[campoNome] = valor; aoMudar(r); atualizar(); };
  const entrada = (nome, attrs = {}) => el('input', {
    type: 'text', id: `f-${nome}`, value: r[nome], autocomplete: 'off',
    oninput: (e) => mudar(nome, e.target.value),
    ...attrs, // vem por último para um oninput próprio (datas, idade) substituir o padrão
  });

  // Pontos de milhar automáticos (ex.: 80000 → 80.000); casas = quantos números depois da vírgula.
  const milhar = (nome, casas) => (e) => mudar(nome, formatarEnquantoDigita(e.target, casas, e));
  // Lotes já lançados, menos o que está sendo editado: base para comparar.
  const outros = estado.lotes.filter((l) => l.id !== loteId);
  const fechando = () => !loteId && !defeituoso && estado.aberto && (fechaAberto ? r.aviarioId === estado.aberto.aviarioId : fechaOAberto(estado.aberto, r));

  const idade = entrada('idade', {
    inputmode: 'decimal',
    oninput: (e) => { r.idadeEditada = true; mudar('idade', e.target.value); },
  });
  const data = (nome) => entrada(nome, {
    type: 'date',
    oninput: (e) => {
      r[nome] = e.target.value;
      if (!r.idadeEditada) { r.idade = idadeSugerida(r); idade.value = r.idade; }
      aoMudar(r); atualizar();
    },
  });
  const opcoes = (nome, lista) => el('select', { id: `f-${nome}`, onchange: (e) => mudar(nome, e.target.value) },
    lista.map(([valor, rotulo]) => el('option', { value: valor, selected: r[nome] === valor }, rotulo)));

  const peso = el('input', {
    type: 'text', id: 'f-peso', inputmode: 'numeric', autocomplete: 'off', placeholder: '0,000', value: mascaraPeso(r.pesoDigitos),
    oninput: (e) => {
      const digitos = e.target.value.replace(/\D/g, '').replace(/^0+/, '');
      e.target.value = mascaraPeso(digitos);
      mudar('pesoDigitos', digitos);
    },
  });

  const miolo = el('div', { class: 'miolo' },
    campo('Índice eficiência da Aurora', entrada('iepAurora', { inputmode: 'decimal', placeholder: 'Ex.: 530' }),
      { dica: 'Se preencher, é este que vale nas estatísticas.', erro: 'iepAurora' }),
    el('div', { class: 'grade' },
      campo('Linhagem', opcoes('linhagem', LINHAGENS)),
      campo('Sexo', opcoes('sexo', SEXOS))),
    el('div', { class: 'grade' }, EXTRAS.map(([nome, rotulo, modo]) => campo(rotulo, entrada(nome, { inputmode: modo, ...(nome === 'pesoBrutoKg' ? { oninput: milhar(nome, 2) } : {}) }), { erro: nome }))),
    campo('Observações', el('textarea', { id: 'f-observacoes', rows: 3, oninput: (e) => mudar('observacoes', e.target.value) }, r.observacoes)),
  );
  const temExtras = ['iepAurora', 'linhagem', 'sexo', 'observacoes', ...EXTRAS.map(([n]) => n)].some((k) => String(r[k] ?? '').trim());
  const mais = el('details', { class: 'mais', open: temExtras }, el('summary', {}, 'Mais detalhes do acerto (opcional)'), miolo);
  revelar(mais);

  const editando = Boolean(loteId);
  const topo = importacao
    ? [el('div', { class: 'cabeca-conf' }, el('h1', {}, importacao.titulo), el('small', {}, importacao.nomeArquivo)),
      el('p', { class: 'legenda-conf' }, 'Confira os números e salve. Os marcados precisam de atenção.')]
    : [el('div', { class: 'topo' },
      el('h1', {}, editando ? 'Editar lote' : 'Lançar lote'),
      el('button', { type: 'button', class: 'pequeno', onclick: cancelar }, 'Cancelar'))];
  // Na conferência, a imagem do acerto fica em cima (celular) ou ao lado (tela deitada larga).
  const verAcerto = importacao?.imagemURL
    ? el('section', { class: 'card ver-acerto' }, el('details', { open: true }, el('summary', {}, 'Ver o acerto'),
      el('a', { href: importacao.imagemURL, target: '_blank', rel: 'noopener', title: 'Abrir o acerto em tamanho grande' },
        el('img', { src: importacao.imagemURL, alt: `Acerto ${importacao.nomeArquivo}` }))))
    : null;
  const formulario = (
    // Na tela deitada: campos à esquerda; prévia, mais detalhes e Salvar à direita.
    el('div', { class: 'colunas' }, el('div', { class: 'col-principal' },
    el('section', { class: 'card' },
      el('div', { class: 'grade' },
        campo('Aviário', el('select', { id: 'f-aviario', onchange: (e) => mudar('aviarioId', e.target.value) },
          estado.aviarios.map((a) => el('option', { value: a.id, selected: a.id === r.aviarioId }, a.nome))), { erro: 'aviarioId' }),
        campo('Número do lote', entrada('numero', { inputmode: 'numeric', placeholder: 'Ex.: 12' }), { erro: 'numero' })),
      el('div', { class: 'grade' },
        campo('Data de alojamento', data('dataAlojamento'), { erro: 'dataAlojamento' }),
        campo('Início do carregamento', data('dataCarregamento'), { erro: 'dataCarregamento' })),
      campo('Idade do lote (dias)', idade, { dica: 'Calculada pelas datas. Pode corrigir pela do acerto (ex.: 39,68).', erro: 'idade' }),
      el('div', { class: 'grade' },
        campo('Pintos alojados', entrada('pintos', { inputmode: 'numeric', placeholder: 'Ex.: 39.000', oninput: milhar('pintos', 0) }), { erro: 'pintos' }),
        campo('Frangos entregues', entrada('entregues', { inputmode: 'numeric', placeholder: 'Ex.: 37.800', oninput: milhar('entregues', 0) }), { erro: 'entregues' })),
      el('div', { class: 'grade' },
        campo('Peso médio (kg)', peso, { erro: 'pesoDigitos' }),
        campo('Ração consumida (kg)', entrada('racaoKg', { inputmode: 'decimal', placeholder: 'Ex.: 175.300', oninput: milhar('racaoKg', 2) }), { erro: 'racaoKg' })),
      campo('Valor recebido (R$)', entrada('valorRecebido', { inputmode: 'decimal', placeholder: 'Ex.: 65.432,10', oninput: milhar('valorRecebido', 2) }),
        { dica: 'O "Total pagar c/ contribuições" do acerto.', erro: 'valorRecebido' }),
    )),
    el('div', { class: 'col-lateral' },
    el('section', { class: 'card', 'aria-live': 'polite' }, el('h2', {}, 'Como ficou o lote'), el('div', { id: 'f-previa' }), el('ul', { class: 'avisos', id: 'f-avisos' })),
    el('section', { class: 'card' }, mais),
    el('div', { class: 'acoes-form' },
      el('button', { type: 'button', class: 'primario largo', onclick: () => salvar(false) }, editando ? 'Salvar alterações' : 'Salvar lote'),
      // Para quem vai lançar vários lotes antigos de uma vez: salva e já abre o próximo número.
      ...(importacao ? [
        el('button', { type: 'button', class: 'largo', onclick: importacao.aoPular }, 'Pular este acerto'),
        el('button', { type: 'button', class: 'largo perigo', onclick: () => { if (confirmar('Parar a importação? Os acertos que faltam conferir não serão salvos.')) importacao.aoParar(); } }, 'Parar a importação'),
      ] : [editando ? null : el('button', { type: 'button', class: 'largo', onclick: () => salvar(true) }, 'Salvar e lançar o próximo')])))));
  container.replaceChildren(...[...topo, verAcerto ? el('div', { class: 'com-acerto' }, verAcerto, formulario) : formulario].filter(Boolean));
  if (importacao) {
    container.querySelector('.acoes-form .primario').textContent = 'Salvar e ir para o próximo';
    marcarCampos(importacao.naoLidos, 'naolido', 'Não consegui ler, confira no acerto');
    marcarCampos(importacao.suspeitos, 'suspeito', 'Confira este número');
  }
  atualizar();

  /** Marca os campos (borda e aviso). A marca some quando o produtor mexe no campo. */
  function marcarCampos(nomes, classe, texto) {
    const ids = { pesoDigitos: 'f-peso', aviarioId: 'f-aviario' };
    for (const nome of nomes) {
      const entradaCampo = container.querySelector(`#${ids[nome] ?? `f-${nome}`}`);
      const bloco = entradaCampo?.closest('.campo');
      if (!bloco || bloco.classList.contains(classe)) continue;
      if (bloco.closest('details.mais')) mais.open = true;
      const nota = el('p', { class: 'nota-campo' }, texto);
      bloco.classList.add(classe);
      entradaCampo.after(nota);
      entradaCampo.addEventListener('input', () => { bloco.classList.remove(classe); nota.remove(); }, { once: true });
    }
  }

  function atualizar() {
    const erros = validarRascunho(r);
    container.querySelectorAll('[data-erro]').forEach((p) => {
      const e = erros.find((x) => x.campo === p.dataset.erro && (x.tipo === 'invalido' || mostrarVazios));
      mostrarErro(p, e ? e.mensagem : '');
    });
    const previa = container.querySelector('#f-previa');
    const i = previaRascunho(r);
    if (i) {
      previa.replaceChildren(el('div', { class: 'previa' },
        el('div', { class: 'indice' }, el('span', {}, 'Mortalidade'), el('strong', {}, `${formatar(i.mortalidade, 2)} %`)),
        el('div', { class: 'indice' }, el('span', {}, 'Conversão'), el('strong', {}, formatar(i.ca, 3))),
        el('div', { class: 'indice' }, el('span', {}, i.iepCalculado ? 'IEP do app' : 'IEP da Aurora'), el('strong', {}, formatar(i.iep, 0)))));
    } else {
      previa.replaceChildren(el('p', { class: 'vazio' }, 'Preencha pintos, entregues, peso, ração e idade para ver a conta.'));
    }
    const avisos = avisosRascunho(r, outros);
    if (fechando()) avisos.unshift('Ao salvar, o lote em andamento é finalizado.', ...compararComAcerto(estado.aberto, r));
    if (importacao?.aviarioLido) {
      // Compara com o número de aviário dos acertos já salvos neste aviário.
      const antes = outros.find((l) => l.aviarioId === r.aviarioId && l.aviarioAcerto)?.aviarioAcerto;
      if (antes && Number(antes) !== Number(importacao.aviarioLido)) avisos.unshift(`O acerto diz aviário ${importacao.aviarioLido}, mas os anteriores daqui diziam ${antes}. Confira o aviário.`);
    }
    container.querySelector('#f-avisos').replaceChildren(...avisos.map((a) => el('li', {}, a)));
  }

  function cancelar() {
    if (!confirmar(editando ? 'Sair sem salvar as alterações?' : 'Sair e descartar o lote que você está lançando?')) return;
    aoTerminar();
  }

  function salvar(proximo) {
    mostrarVazios = true;
    atualizar();
    const primeiroErro = [...container.querySelectorAll('[data-erro]')].find((p) => p.textContent);
    if (primeiroErro) {
      if (primeiroErro.closest('details') && !mais.open) mais.open = true;
      (primeiroErro.closest('.campo') ?? primeiroErro).scrollIntoView({ behavior: 'smooth', block: 'center' });
      app.avisar('Confira os campos marcados.');
      return;
    }
    const numero = Number(r.numero);
    const aviario = estado.aviarios.find((a) => a.id === r.aviarioId);
    const repetido = acharDuplicado(estado, r.aviarioId, numero, loteId);
    if (repetido && !confirmar(`Já existe o lote ${numero} no ${aviario.nome}. Substituir pelo que você digitou?`)) return;
    const estranhos = numerosForaDoNormal(r, outros);
    if (estranhos.length && !confirmar(`${estranhos.join('\n')}\n\nSalvar assim mesmo?`)) return;
    const id = repetido?.id ?? loteId ?? novoId();
    const lote = rascunhoParaLote(r, { id, origem: importacao ? 'acerto' : 'manual', lancadoEm: new Date().toISOString() });
    if (importacao?.aviarioLido) lote.aviarioAcerto = importacao.aviarioLido;
    const fecha = fechando();
    if (fecha) {
      lote.anotado = anotacoesDoLote(estado.aberto);
      // Linhagem e sexo informados ao iniciar o lote vão para o acerto, se ele não disser outra coisa.
      for (const k of ['linhagem', 'sexo']) lote.extras[k] ||= estado.aberto[k] ?? '';
      if (!importacao) lote.origem = 'manual';
    }
    app.alterar((e) => {
      let s = salvarLote(repetido && loteId ? excluirLote(e, loteId) : e, lote);
      if (fecha) {
        if (s.silos) {
          const [a, m, d] = lote.dataCarregamento.split('-').map(Number);
          s = { ...s, silos: fecharConsumo(s.silos, contexto(e), new Date(a, m - 1, d, 12), new Date()) };
        }
        s = { ...s, aberto: null };
      }
      if (defeituoso) s = { ...s, defeituosos: (s.defeituosos ?? []).filter((d) => JSON.stringify(d) !== JSON.stringify(defeituoso)) };
      return s;
    }, false);
    if (repetido && loteId) moverFoto(loteId, id);
    app.avisar(`Lote ${numero} salvo.`);
    aoTerminar(id, proximo);
    // Na importação e no "salvar e lançar o próximo", a pergunta vem só no fim.
    if (!importacao && !proximo) oferecerCopia(app);
  }
}
