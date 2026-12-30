// Aba Calculadora: faz a conta de IEP na hora. Nada fica guardado (os números somem ao fechar o app).
import { el, campo, confirmar, kg, dataBR, blocoIep, indices, mostrarErro, formatarEnquantoDigita } from './comum.js';
import { loteVazio, validarLote, calcularLote, somaEntregas, racaoConsumida } from '../calculo.js';
import { novoId } from '../estado.js';
import { compararComMedia } from '../classificacao.js';
import { indicadores } from '../lancamento.js';
import { mascaraPeso, lerNumero } from '../numeros.js';

// Ficam fora da função para não se perderem ao trocar de aba.
let lote = loteVazio();
let editando = null; // id da entrega em edição
let rascunho = { kg: '', data: '' }; // entrega digitada e ainda não adicionada/salva

export function desenhar(container, app) {
  const editar = (entrega) => {
    editando = entrega?.id ?? null;
    rascunho = entrega ? { kg: entrega.kg, data: entrega.data } : { kg: '', data: '' };
  };
  const guardar = (novo) => { lote = novo; };
  const mudarRacao = (mudancas) => guardar({ ...lote, racao: { ...lote.racao, ...mudancas } });

  const texto = (nome, attrs = {}) => el('input', {
    type: 'text', id: `c-${nome}`, value: lote[nome], autocomplete: 'off',
    oninput: (e) => { guardar({ ...lote, [nome]: e.target.value }); atualizar(); },
    ...attrs,
  });
  // Pontos de milhar automáticos (ex.: 1400 → 1.400).
  const milhar = (nome) => (e) => { guardar({ ...lote, [nome]: formatarEnquantoDigita(e.target, 0, e) }); atualizar(); };

  function render() {
    container.replaceChildren(
      el('h1', {}, 'Calculadora de IEP'),
      el('p', { class: 'nota-calc' }, 'Faz a conta na hora. Nada fica guardado.'),
      // Na tela deitada: campos à esquerda, resultado à direita (ver .colunas no CSS).
      el('div', { class: 'colunas' }, el('div', { class: 'col-principal' },
      el('section', { class: 'card' },
        el('div', { class: 'grade' },
          campo('Aves alojadas', texto('alojadas', { inputmode: 'numeric', oninput: milhar('alojadas') }), { erro: 'alojadas' }),
          campo('Aves mortas e descartadas', texto('mortasDescartadas', { inputmode: 'numeric', oninput: milhar('mortasDescartadas') }),
            { dica: 'soma das mortes e dos descartes na granja', erro: 'mortasDescartadas' })),
        el('div', { class: 'grade' },
          campo('Peso médio (kg)', el('input', {
            type: 'text', id: 'c-peso', inputmode: 'numeric', autocomplete: 'off', placeholder: '0,000',
            value: mascaraPeso(lote.pesoDigitos),
            oninput: (e) => {
              const digitos = e.target.value.replace(/\D/g, '').replace(/^0+/, '');
              e.target.value = mascaraPeso(digitos);
              guardar({ ...lote, pesoDigitos: digitos });
              atualizar();
            },
          }), { erro: 'pesoDigitos' }),
          campo('Idade média de abate (dias)', texto('idade', { inputmode: 'decimal' }), { erro: 'idade' })),
      ),
      el('section', { class: 'card' }, secaoRacao())),
      el('div', { class: 'col-lateral' },
      el('section', { class: 'card', id: 'resultado', 'aria-live': 'polite' }),
      el('button', {
        type: 'button', class: 'largo',
        onclick: () => {
          if (!confirmar('Limpar todos os números da calculadora?')) return;
          lote = loteVazio(); editar(null); render();
        },
      }, 'Limpar'))),
    );
    atualizar();
  }

  function secaoRacao() {
    const { modo } = lote.racao;
    const botaoModo = (valor, rotulo) => el('button', {
      type: 'button', 'aria-pressed': String(modo === valor),
      onclick: () => { if (modo !== valor) { mudarRacao({ modo: valor }); render(); } },
    }, rotulo);

    const partes = [el('h2', {}, 'Ração'), el('div', { class: 'segmentos' }, botaoModo('entregas', 'Por entrega'), botaoModo('total', 'Total consumido'))];

    if (modo === 'total') {
      partes.push(campo('Ração consumida (kg)', el('input', {
        type: 'text', id: 'c-total', inputmode: 'decimal', autocomplete: 'off', value: lote.racao.total, placeholder: 'Ex.: 95.200',
        oninput: (e) => { mudarRacao({ total: formatarEnquantoDigita(e.target, 2, e) }); atualizar(); },
      }), { dica: 'já descontada a sobra', erro: 'racao' }));
      return partes;
    }

    const emEdicao = lote.racao.entregas.find((e) => e.id === editando);
    const kgEntrada = el('input', {
      type: 'text', id: 'c-entrega-kg', inputmode: 'decimal', autocomplete: 'off', value: rascunho.kg, placeholder: 'Ex.: 12.000',
      oninput: (e) => { rascunho.kg = formatarEnquantoDigita(e.target, 2, e); },
    });
    const dataEntrada = el('input', { type: 'date', id: 'c-entrega-data', value: rascunho.data, oninput: (e) => { rascunho.data = e.target.value; } });
    const erroEntrega = el('p', { class: 'erro' });

    const salvarEntrega = () => {
      if (!(lerNumero(kgEntrada.value) > 0)) {
        erroEntrega.textContent = 'Digite a quantidade em kg, maior que zero.';
        kgEntrada.focus();
        return;
      }
      const nova = { id: editando ?? novoId(), kg: kgEntrada.value.trim(), data: dataEntrada.value };
      const entregas = editando
        ? lote.racao.entregas.map((e) => (e.id === editando ? nova : e))
        : [...lote.racao.entregas, nova];
      editar(null);
      mudarRacao({ entregas });
      render();
      container.querySelector('#c-entrega-kg').focus();
    };
    kgEntrada.addEventListener('keydown', (e) => { if (e.key === 'Enter') salvarEntrega(); });

    const lista = el('ul', { class: 'entregas' }, lote.racao.entregas.map((e, i) => el('li', { class: e.id === editando ? 'editando' : null },
      el('span', { class: 'desc' }, `Entrega ${i + 1} · ${dataBR(e.data) || 'sem data'}`),
      el('strong', {}, kg(lerNumero(e.kg))),
      el('div', { class: 'acoes' },
        el('button', {
          type: 'button', class: 'pequeno',
          onclick: () => {
            if (rascunho.kg.trim() && !confirmar('Descartar a entrega que você está digitando?')) return;
            editar(e);
            render();
            container.querySelector('#c-entrega-kg').focus();
          },
        }, 'Editar'),
        el('button', {
          type: 'button', class: 'pequeno perigo',
          onclick: () => {
            if (!confirmar(`Excluir a entrega ${i + 1} (${kg(lerNumero(e.kg))})?`)) return;
            if (editando === e.id) editar(null);
            mudarRacao({ entregas: lote.racao.entregas.filter((x) => x.id !== e.id) });
            render();
          },
        }, 'Excluir')))));

    partes.push(
      el('div', { class: 'grade' },
        campo(emEdicao ? 'Editar entrega (kg)' : 'Nova entrega (kg)', kgEntrada),
        campo('Data da entrega', dataEntrada, { opcional: true })),
      erroEntrega,
      el('div', { class: 'botoes', style: 'margin:4px 0 14px' },
        emEdicao ? el('button', { type: 'button', onclick: () => { editar(null); render(); } }, 'Cancelar') : null,
        el('button', { type: 'button', class: 'primario', onclick: salvarEntrega }, emEdicao ? 'Salvar entrega' : 'Adicionar entrega')),
      lista,
      el('p', { class: 'erro', 'data-erro': 'racao' }),
      el('div', { class: 'total' }, el('span', {}, 'Total entregue'), el('span', { id: 'total-entregue' })),
      campo('Sobra de ração (kg)', el('input', {
        type: 'text', id: 'c-sobra', inputmode: 'decimal', autocomplete: 'off', value: lote.racao.sobra, placeholder: '0',
        oninput: (e) => { mudarRacao({ sobra: formatarEnquantoDigita(e.target, 2, e) }); atualizar(); },
      }), { opcional: true, erro: 'sobra' }),
      el('div', { class: 'total destaque' }, el('span', {}, 'Ração consumida'), el('span', { id: 'consumo' })),
    );
    return partes;
  }

  function atualizar() {
    // Sem botão de finalizar: só os erros de número inválido aparecem (campo vazio não é erro aqui).
    const erros = validarLote(lote);
    container.querySelectorAll('[data-erro]').forEach((p) => {
      const e = erros.find((x) => x.campo === p.dataset.erro && x.tipo === 'invalido');
      mostrarErro(p, e ? e.mensagem : '');
    });

    const totalEl = container.querySelector('#total-entregue');
    if (totalEl) totalEl.textContent = kg(somaEntregas(lote));
    const consumoEl = container.querySelector('#consumo');
    if (consumoEl) {
      const c = racaoConsumida(lote);
      consumoEl.textContent = c > 0 ? kg(c) : '—';
    }

    const caixa = container.querySelector('#resultado');
    const r = calcularLote(lote);
    if (!r) {
      caixa.replaceChildren(el('p', { class: 'vazio' }, 'Preencha os números para ver o IEP.'));
      return;
    }
    // Estimado compara só com estimado (a conta do app nos lotes já lançados).
    const meus = app.estado.lotes.map((l) => indicadores(l).iepApp);
    const media = meus.reduce((a, b) => a + b, 0) / meus.length;
    caixa.replaceChildren(blocoIep(r.iep, meus.length >= 2 ? compararComMedia(r.iep, media) : null), indices(r));
  }

  render();
}
