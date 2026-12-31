// Aba Estatísticas: resumo, gráfico lote a lote, ano contra ano, ranking e comparação de 2 lotes.
// A tela é montada uma vez por visita; filtros e botões só atualizam as partes, para os gráficos
// mudarem de forma suavemente em vez de redesenhar do zero.
import { el } from './comum.js';
import { carregarGsap, criarGrafico, reduzMovimento } from './grafico.js';
import {
  filtrar, anosDisponiveis, resumo, porAno, serie, ranking, comparar, MEDIDAS, anoDoLote, valorDe,
} from '../estatisticas.js';
import { formatar } from '../numeros.js';

const FMT = {
  valor: { curto: (v) => `${formatar(v / 1000, 0)} mil`, eixo: (v) => `${formatar(v / 1000, 0)} mil`, longo: (v) => `R$ ${formatar(v, 0)}`, forma: 'barras' },
  porAve: { curto: (v) => formatar(v, 2), eixo: (v) => formatar(v, 2), longo: (v) => `R$ ${formatar(v, 2)}`, forma: 'barras' },
  porKg: { curto: (v) => formatar(v, 2), eixo: (v) => formatar(v, 2), longo: (v) => `R$ ${formatar(v, 2)}`, forma: 'barras' },
  iep: { curto: (v) => formatar(v, 0), eixo: (v) => formatar(v, 0), longo: (v) => formatar(v, 0), forma: 'barras' },
  ca: { curto: (v) => formatar(v, 3), eixo: (v) => formatar(v, 2), longo: (v) => formatar(v, 3), forma: 'linha' },
  mortalidade: { curto: (v) => `${formatar(v, 1)}%`, eixo: (v) => `${formatar(v, 1)}%`, longo: (v) => `${formatar(v, 2)} %`, forma: 'linha' },
  pesoMedio: { curto: (v) => formatar(v, 2), eixo: (v) => formatar(v, 2), longo: (v) => `${formatar(v, 3)} kg`, forma: 'linha' },
  idade: { longo: (v) => `${formatar(v, Number.isInteger(v) ? 0 : 1)} dias` },
};
const NOMES_CURTOS = { valor: 'Valor recebido', porAve: 'R$ por ave', porKg: 'R$ por kg', iep: 'IEP', ca: 'Conversão', mortalidade: 'Mortalidade', pesoMedio: 'Peso médio' };
const traco = (v, f) => (v == null ? '—' : f(v));

/** `opcoes.medida`: qual gráfico já vem escolhido. */
export async function desenhar(container, app, opcoes = {}) {
  const vez = container.dataset.vez;
  const gsap = await carregarGsap();
  if (container.dataset.vez !== vez) return; // trocou de aba enquanto a GSAP carregava
  const reduz = reduzMovimento();
  let medida = NOMES_CURTOS[opcoes.medida] ? opcoes.medida : 'valor', ordem = 'valor', escolhaA = null, escolhaB = null, ultimoResumo = null;

  const filtroAviario = el('select', { id: 'e-aviario', 'aria-label': 'Aviário', onchange: (e) => mudarPref('aviarioEstat', e.target.value) });
  const filtroAno = el('select', { id: 'e-ano', 'aria-label': 'Período', onchange: (e) => mudarPref('anoEstat', e.target.value) });
  const corpo = el('div');
  container.replaceChildren(el('h1', {}, 'Estatísticas'), el('div', { class: 'filtros' }, filtroAviario, filtroAno), corpo);

  // Partes da tela, criadas quando há lotes suficientes.
  let partes = null;

  function mudarPref(chave, valor) {
    app.alterar((s) => ({ ...s, prefs: { ...s.prefs, [chave]: valor } }), false);
    atualizar(false);
  }

  function lotesDoFiltro() {
    const { estado } = app;
    const aviario = estado.aviarios.some((a) => a.id === estado.prefs.aviarioEstat) ? estado.prefs.aviarioEstat : 'todos';
    const doAviario = filtrar(estado.lotes, { aviario, ano: 'todos' });
    const anos = anosDisponiveis(doAviario);
    const ano = anos.includes(Number(estado.prefs.anoEstat)) ? estado.prefs.anoEstat : 'todos';
    return { aviario, ano, anos, lotes: filtrar(doAviario, { aviario: 'todos', ano }) };
  }

  function atualizar(abrindo) {
    const { estado } = app;
    const { aviario, ano, anos, lotes } = lotesDoFiltro();
    filtroAviario.hidden = estado.aviarios.length === 1;
    filtroAviario.replaceChildren(el('option', { value: 'todos', selected: aviario === 'todos' }, 'Todos os aviários'),
      ...estado.aviarios.map((a) => el('option', { value: a.id, selected: a.id === aviario }, a.nome)));
    filtroAno.replaceChildren(el('option', { value: 'todos', selected: ano === 'todos' }, 'Todos os anos'),
      ...[...anos].reverse().map((a) => el('option', { value: String(a), selected: String(a) === ano }, String(a))));

    if (lotes.length < 2) {
      partes = null; ultimoResumo = null; corpo.className = '';
      corpo.replaceChildren(el('section', { class: 'card vazio-lotes' },
        el('p', {}, estado.lotes.length < 2 ? 'Lance pelo menos 2 lotes para ver as estatísticas.' : 'Este filtro tem menos de 2 lotes.'),
        el('p', { class: 'dica' }, 'Aqui vão aparecer: quanto você recebeu, o IEP médio, o gráfico de cada lote, a comparação ano contra ano, o ranking do melhor ao pior lote e a comparação de 2 lotes.'),
        el('button', { type: 'button', class: 'primario', onclick: () => app.irPara('lotes', { lancar: true }) }, '+ Lançar lote')));
      return;
    }
    if (!partes) partes = montar();
    desenharResumo(lotes, abrindo || !ultimoResumo);
    desenharLoteALote(lotes);
    desenharAnos(lotes, ano === 'todos');
    desenharRanking(lotes);
    desenharComparacao(lotes);
  }

  function montar() {
    const chips = (lista, atual, aoEscolher, rotulo) => el('div', { class: 'chips', role: 'group', 'aria-label': rotulo }, lista.map(([valor, rotulo]) => el('button', {
      type: 'button', 'aria-pressed': String(valor === atual), 'data-valor': valor,
      onclick: (e) => {
        e.currentTarget.parentElement.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
        aoEscolher(valor);
      },
    }, rotulo)));
    const p = {
      resumo: el('div', { class: 'resumo' }),
      grafLotes: el('div'), textoLotes: el('p', { class: 'tocado' }),
      secAnos: el('section', { class: 'card grafico' }), grafAnos: el('div'), tabelaAnos: el('div', { class: 'tabela-rolagem' }),
      ranking: el('ol', { class: 'ranking' }),
      selA: el('select', { 'aria-label': 'Primeiro lote', onchange: (e) => { escolhaA = e.target.value; desenharComparacao(lotesDoFiltro().lotes); } }),
      selB: el('select', { 'aria-label': 'Segundo lote', onchange: (e) => { escolhaB = e.target.value; desenharComparacao(lotesDoFiltro().lotes); } }),
      duelo: el('div', { class: 'duelo' }),
    };
    p.secAnos.append(el('h2', {}, 'Ano contra ano'), el('p', { class: 'dica' }, 'Média recebida por lote em cada ano.'), p.grafAnos, p.tabelaAnos);
    corpo.className = 'painel';
    corpo.replaceChildren(
      el('section', { class: 'card largo' }, p.resumo),
      el('section', { class: 'card grafico largo' },
        el('h2', {}, 'Lote a lote'),
        chips(Object.entries(NOMES_CURTOS), medida, (v) => { medida = v; desenharLoteALote(lotesDoFiltro().lotes); }, 'O que mostrar no gráfico'),
        p.grafLotes,
        el('div', { class: 'legenda' },
          el('span', {}, el('i', { style: 'background:var(--g-melhor)' }), 'Melhor'),
          el('span', {}, el('i', { style: 'background:var(--g-pior)' }), 'Pior'),
          el('span', {}, el('i', { class: 'tracejado' }), 'Média')),
        p.textoLotes),
      p.secAnos,
      el('section', { class: 'card' },
        el('h2', {}, 'Do melhor para o pior'),
        chips([['valor', 'Valor recebido'], ['porAve', 'R$ por ave'], ['iep', 'IEP']], ordem, (v) => { ordem = v; desenharRanking(lotesDoFiltro().lotes); }, 'Ordenar por'),
        p.ranking),
      el('section', { class: 'card' },
        el('h2', {}, 'Comparar 2 lotes'),
        el('div', { class: 'comparar' }, p.selA, p.selB),
        p.duelo,
        el('p', { class: 'dica' }, 'A seta mostra se o número subiu ou desceu. Azul é melhor e laranja é pior: na conversão, na mortalidade e na idade, menor é melhor.')),
    );
    p.grafLotesObj = criarGrafico(p.grafLotes, gsap);
    p.grafAnosObj = criarGrafico(p.grafAnos, gsap, { A: 180 });
    return p;
  }

  const nomeLote = (l) => {
    const avi = app.estado.aviarios.length > 1 ? ` · ${app.estado.aviarios.find((a) => a.id === l.aviarioId)?.nome ?? ''}` : '';
    return `Lote ${l.numero ?? '?'}${avi}`;
  };

  function desenharResumo(lotes, contar) {
    const r = resumo(lotes);
    const tiles = [
      ['totalRecebido', `Recebido no período (${r.n} lotes)`, (v) => `R$ ${formatar(v, 0)}`, true],
      ['mediaRecebido', 'Média por lote', (v) => `R$ ${formatar(v, 0)}`],
      ['porAveMedio', 'R$ por ave, em média', (v) => `R$ ${formatar(v, 2)}`],
      ['porKgMedio', 'R$ por kg, em média', (v) => `R$ ${formatar(v, 2)}`],
      ['iepMedio', 'IEP médio (Aurora)', (v) => formatar(v, 0)],
      ['caMedia', 'Conversão média', (v) => formatar(v, 3)],
      ['mortalidadeMedia', 'Mortalidade média', (v) => `${formatar(v, 2)} %`],
    ];
    const antes = ultimoResumo;
    ultimoResumo = r;
    partes.resumo.replaceChildren(...tiles.map(([k, rotulo, fmt, grande]) => {
      const forte = el('strong', {}, traco(r[k], fmt));
      if (r[k] != null && !reduz) {
        // Ao abrir a aba os números contam do zero (0,5 s); ao trocar o filtro, passam do antigo ao novo.
        const de = contar ? 0 : (antes?.[k] ?? r[k]);
        if (de !== r[k]) {
          const o = { v: de };
          forte.textContent = fmt(de);
          gsap.to(o, { v: r[k], duration: contar ? 0.5 : 0.3, ease: 'power2.out', onUpdate: () => { forte.textContent = fmt(o.v); } });
        }
      }
      return el('div', { class: `indice${grande ? ' grande' : ''}` }, el('span', {}, rotulo), forte);
    }));
  }

  function desenharLoteALote(lotes) {
    const f = FMT[medida], menor = MEDIDAS[medida].menorEhMelhor;
    const pontos = serie(lotes, medida);
    if (pontos.length < 2) {
      partes.textoLotes.textContent = ['valor', 'porAve', 'porKg'].includes(medida) ? 'Menos de 2 lotes deste filtro têm o valor recebido.' : 'Faltam lotes com este número.';
      partes.grafLotes.hidden = true;
      return;
    }
    partes.grafLotes.hidden = false;
    const vals = pontos.map((p) => p.valor);
    const melhor = menor ? Math.min(...vals) : Math.max(...vals), pior = menor ? Math.max(...vals) : Math.min(...vals);
    const mediaV = vals.reduce((a, b) => a + b, 0) / vals.length;
    partes.grafLotesObj.desenhar(pontos.map((p, i) => {
      const cls = p.valor === melhor ? 'melhor' : p.valor === pior ? 'pior' : '';
      return { v: p.valor, rot: `L${p.lote.numero ?? '?'}`, nome: nomeLote(p.lote), cls, palavra: cls || (i === pontos.length - 1 ? 'último' : '') };
    }), { ...f, titulo: `${MEDIDAS[medida].rotulo} de cada lote. Melhor: ${f.longo(melhor)}. Pior: ${f.longo(pior)}.` });
    const ml = pontos.find((p) => p.valor === melhor).lote, pl = pontos.find((p) => p.valor === pior).lote;
    const algumFora = medida === 'iep' && lotes.length > pontos.length;
    partes.textoLotes.textContent = `Melhor: ${nomeLote(ml)} (${f.longo(melhor)}). Pior: ${nomeLote(pl)} (${f.longo(pior)}). Média: ${f.longo(mediaV)}.${menor ? ' Aqui, menor é melhor.' : ''}${algumFora ? ' Lotes sem o índice da Aurora ficam de fora.' : ''} Toque numa barra ou ponto para ver o lote.`;
  }

  function desenharAnos(lotes, mostrar) {
    const anos = porAno(lotes, new Date().getFullYear());
    partes.secAnos.hidden = !mostrar || anos.length < 2;
    if (partes.secAnos.hidden) return;
    const comValor = anos.filter((a) => a.mediaRecebido != null);
    partes.grafAnos.hidden = comValor.length < 2;
    if (comValor.length >= 2) {
      const max = Math.max(...comValor.filter((a) => !a.emAndamento).map((a) => a.mediaRecebido));
      partes.grafAnosObj.desenhar(comValor.map((a) => {
        const cls = a.emAndamento ? 'andamento' : a.mediaRecebido === max ? 'melhor' : '';
        return { v: a.mediaRecebido, rot: String(a.ano), cls, palavra: a.emAndamento ? 'em andamento' : cls };
      }), { forma: 'barras', media: false, curto: (v) => `${formatar(v / 1000, 0)} mil`, eixo: (v) => `${formatar(v / 1000, 0)} mil`, longo: (v) => `R$ ${formatar(v, 0)} por lote`, titulo: 'Média recebida por lote em cada ano' });
    }
    partes.tabelaAnos.replaceChildren(el('table', { class: 'anos' },
      el('thead', {}, el('tr', {}, ['Ano', 'Lotes', 'Média/lote', 'Total', 'IEP', 'Conv.', 'Mort.'].map((t) => el('th', { scope: 'col' }, t)))),
      el('tbody', {}, anos.map((a) => el('tr', {},
        el('td', {}, String(a.ano), a.emAndamento ? el('span', { class: 'and' }, 'em andamento') : null),
        el('td', { 'data-r': 'Lotes' }, String(a.n)),
        el('td', { 'data-r': 'Média por lote' }, traco(a.mediaRecebido, (v) => `R$ ${formatar(v, 0)}`)),
        el('td', { 'data-r': 'Total' }, traco(a.totalRecebido || null, (v) => `R$ ${formatar(v, 0)}`)),
        el('td', { 'data-r': 'IEP' }, traco(a.iepMedio, (v) => formatar(v, 0))),
        el('td', { 'data-r': 'Conversão' }, traco(a.caMedia, (v) => formatar(v, 3))),
        el('td', { 'data-r': 'Mortalidade' }, traco(a.mortalidadeMedia, (v) => `${formatar(v, 1)} %`)))))));
  }

  function desenharRanking(lotes) {
    const lista = ranking(lotes, ordem);
    const f = FMT[ordem];
    const lis = partes.ranking;
    const antes = new Map([...lis.children].map((li) => [li.dataset.id, li.getBoundingClientRect().top]));
    const max = lista.length ? valor(lista[0]) : 1;
    function valor(l) { return valorDe(l, ordem); }
    const vistos = new Set();
    lista.forEach((l, i) => {
      vistos.add(l.id);
      let li = lis.querySelector(`[data-id="${CSS.escape(l.id)}"]`);
      if (!li) { li = el('li', { 'data-id': l.id }, el('i', { class: 'fundo' }), el('span'), el('b')); }
      const pos = i === 0 ? 'melhor' : i === lista.length - 1 ? 'pior' : '';
      li.className = pos;
      li.querySelector('span').replaceChildren(...[`${nomeLote(l)} · ${anoDoLote(l)}`, pos && el('em', {}, pos)].filter(Boolean));
      li.querySelector('b').textContent = f.longo(valor(l));
      lis.append(li);
      gsap.to(li.querySelector('.fundo'), { scaleX: Math.max(0.05, valor(l) / max), duration: reduz ? 0 : 0.3, overwrite: true });
    });
    [...lis.children].forEach((li) => { if (!vistos.has(li.dataset.id)) li.remove(); });
    if (!lista.length) lis.replaceChildren(el('li', { class: 'vazio' }, ordem !== 'iep' ? 'Nenhum lote com valor recebido neste filtro.' : 'Nenhum lote com o índice da Aurora neste filtro.'));
    if (reduz) return;
    [...lis.children].forEach((li) => {
      const antigo = antes.get(li.dataset.id);
      if (antigo == null) return;
      const dy = antigo - li.getBoundingClientRect().top;
      if (dy) gsap.fromTo(li, { y: dy }, { y: 0, duration: 0.3, overwrite: true });
    });
  }

  function desenharComparacao(lotes) {
    const ordenados = serie(lotes, 'pesoMedio').map((p) => p.lote); // do mais antigo ao mais novo
    const ids = ordenados.map((l) => l.id);
    if (!ids.includes(escolhaA)) escolhaA = ids.at(-2);
    if (!ids.includes(escolhaB)) escolhaB = ids.at(-1);
    const opcoes = (atual) => [...ordenados].reverse().map((l) => el('option', { value: l.id, selected: l.id === atual }, `${nomeLote(l)} · ${anoDoLote(l)}`));
    partes.selA.replaceChildren(...opcoes(escolhaA));
    partes.selB.replaceChildren(...opcoes(escolhaB));
    const a = ordenados.find((l) => l.id === escolhaA), b = ordenados.find((l) => l.id === escolhaB);
    const linhas = comparar(a, b);
    linhas.forEach((c, i) => {
      let item = partes.duelo.children[i];
      if (!item) {
        item = el('div', { class: 'item' }, el('span', {}, MEDIDAS[c.medida].rotulo),
          el('div', { class: 'linha a' }, el('span'), el('div', { class: 'trilho' }, el('i')), el('b')),
          el('div', { class: 'linha b' }, el('span'), el('div', { class: 'trilho' }, el('i')), el('b')));
        partes.duelo.append(item);
      }
      const f = FMT[c.medida].longo;
      const efeito = c.melhorou === true ? 'melhorou' : c.melhorou === false ? 'piorou' : '';
      const [la, lb] = item.querySelectorAll('.linha');
      lb.className = `linha b ${efeito}`;
      la.querySelector('span').textContent = `Lote ${a.numero ?? '?'}`;
      lb.querySelector('span').textContent = `Lote ${b.numero ?? '?'}`;
      la.querySelector('b').textContent = traco(c.a, f);
      const seta = c.diferenca > 0 ? '▲ ' : c.diferenca < 0 ? '▼ ' : '';
      lb.querySelector('b').replaceChildren(...[`${c.b == null ? '' : seta}${traco(c.b, f)}`, efeito && el('small', {}, efeito)].filter(Boolean));
      const maior = Math.max(c.a ?? 0, c.b ?? 0) * 1.05 || 1;
      gsap.to(la.querySelector('i'), { scaleX: (c.a ?? 0) / maior, duration: reduz ? 0 : 0.3, overwrite: true });
      gsap.to(lb.querySelector('i'), { scaleX: (c.b ?? 0) / maior, duration: reduz ? 0 : 0.3, overwrite: true });
    });
  }

  atualizar(true);
  // Veio de um quadro: já mostra o gráfico dele.
  if (opcoes.medida && partes) partes.grafLotes.closest('.card').scrollIntoView({ block: 'start' });
}
