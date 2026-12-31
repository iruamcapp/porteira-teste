// Importação de acertos: escolher o aviário, ler os arquivos (no aparelho), conferir um por um e resumo.
// O estado fica no módulo e também é guardado no aparelho (armazem.js) a cada passo: se a página for
// atualizada ou o app fechar, a importação continua de onde parou ao abrir de novo.
import { guardarFoto } from '../fotos.js';
import { el, confirmar } from './comum.js';
import { desenharFormulario } from './formulario-lote.js';
import { lerAcerto, conferirAcerto, juntarLeituras } from '../acerto.js';
import { rascunhoVazio } from '../lancamento.js';
import { guardar, lerGuardado, apagarGuardado } from '../armazem.js';
import { oferecerCopia } from './copia.js';

const CHAVE = 'importacao';

// { fase, arquivos, proximoArquivo, itens, atual, aviarioId, lendo: { i, n, progresso }, cancelar, erro, pausada }
let imp = null;
let app = null;

export const importacaoEmAndamento = () => imp !== null;
/** A importação está aberta na tela (e não guardada para depois, com o gesto de voltar). */
export const importacaoVisivel = () => imp !== null && !imp.pausada;
export function pausarImportacao() { if (imp) imp.pausada = true; }
export function continuarImportacao() {
  if (!imp) return;
  imp.pausada = false;
  // O app fechou no meio da leitura: só volta a ler quando o produtor manda.
  if (imp.interrompida) { imp.interrompida = false; lerTudo(); }
}
/** Para o aviso na lista de lotes: quantos faltam conferir, ou se ainda está lendo. */
export function resumoImportacao() {
  if (!imp) return null;
  return { interrompida: imp.interrompida, fase: imp.fase, faltam: imp.itens.filter((x) => x.situacao === 'lido').length, lendo: imp.lendo, total: imp.arquivos.length };
}
export function descartarImportacao() { terminar(false); }

/** Guarda a importação no aparelho (sem as imagens já mostradas, que viram de novo a partir dos arquivos guardados). */
let esperaGuardar;
function guardarImportacao(agora = true) {
  clearTimeout(esperaGuardar);
  if (!agora) { esperaGuardar = setTimeout(() => guardarImportacao(), 600); return Promise.resolve(); }
  if (!imp) return apagarGuardado(CHAVE);
  return guardar(CHAVE, {
    fase: imp.fase, aviarioId: imp.aviarioId, atual: imp.atual, erro: imp.erro ?? null, proximoArquivo: imp.proximoArquivo,
    arquivos: imp.arquivos.map((f, i) => ({ nome: f.name, tipo: f.type, dados: i >= imp.proximoArquivo ? f : null })),
    itens: imp.itens.map(({ imagemURL, ...resto }) => resto),
  });
}

/** Ao abrir o app: se havia uma importação guardada, volta para ela. Devolve true se voltou. */
export async function restaurarImportacao(aplicativo) {
  const g = await lerGuardado(CHAVE);
  if (!g?.arquivos || !g?.itens) return false;
  app = aplicativo;
  imp = {
    fase: g.fase, aviarioId: g.aviarioId, atual: g.atual, erro: g.erro, proximoArquivo: g.proximoArquivo ?? 0, cancelar: false, pausada: false,
    arquivos: g.arquivos.map((a) => (a.dados ? new File([a.dados], a.nome, { type: a.tipo }) : { name: a.nome, type: a.tipo })),
    itens: g.itens.map((x) => ({ ...x, imagemURL: x.imagem ? URL.createObjectURL(x.imagem) : undefined })),
  };
  // Não tenta ler sozinho de novo (pode ter sido a própria leitura que fechou o app): pergunta antes.
  if (imp.fase === 'lendo') { imp.interrompida = true; imp.pausada = true; }
  return true;
}

// Enquanto lê, pergunta antes de sair ou atualizar a página (o acerto que estava sendo lido seria lido de novo).
window.addEventListener('beforeunload', (e) => { if (imp?.fase === 'lendo' && !imp.interrompida) { e.preventDefault(); e.returnValue = ''; } });

/** Começa a importação com os arquivos escolhidos. */
export function iniciarImportacao(arquivos, aplicativo) {
  app = aplicativo;
  const { aviarios, prefs } = app.estado;
  const lembrado = aviarios.some((a) => a.id === prefs.aviarioImportacao) ? prefs.aviarioImportacao : aviarios[0].id;
  imp = { fase: aviarios.length > 1 ? 'aviario' : 'lendo', arquivos: [...arquivos], proximoArquivo: 0, itens: [], atual: 0, aviarioId: lembrado, cancelar: false, pausada: false };
  guardarImportacao();
  if (imp.fase === 'lendo') lerTudo();
  app.irPara('lotes');
}

// Só redesenha se a aba Lotes estiver na tela (não puxa o produtor de volta se ele foi ver outra aba).
function redesenhar() { if (app && app.aba === 'lotes') app.irPara('lotes'); }

async function lerTudo() {
  const { lerArquivo } = await import('../leitor.js');
  const total = imp.arquivos.length;
  for (let i = imp.proximoArquivo; i < total && !imp.cancelar; i++) {
    const arquivo = imp.arquivos[i];
    imp.lendo = { nome: arquivo.name, i, n: total, progresso: 0 };
    atualizarProgresso();
    try {
      const achados = await lerArquivo(arquivo, (p) => { imp.lendo.progresso = p; atualizarProgresso(); });
      if (!achados.length) imp.itens.push({ nome: arquivo.name, situacao: 'naoEhAcerto' });
      achados.forEach((a, k) => imp.itens.push(montarItem(achados.length > 1 ? `${arquivo.name} (pág. ${k + 1})` : arquivo.name, a)));
    } catch (e) {
      if (/internet/.test(e.message)) { imp.erro = e.message; imp.fase = 'fim'; redesenhar(); return; }
      imp.itens.push({ nome: arquivo.name, situacao: 'erro' });
    }
    imp.lendo.progresso = 1;
    imp.proximoArquivo = i + 1;
    await guardarImportacao();
    atualizarProgresso();
  }
  if (!imp) return; // descartada enquanto lia
  // Confere na ordem do número do lote.
  imp.itens.sort((a, b) => (Number(a.rascunho?.numero) || 1e9) - (Number(b.rascunho?.numero) || 1e9));
  imp.atual = imp.itens.findIndex((x) => x.situacao === 'lido');
  imp.fase = imp.atual >= 0 ? 'conferindo' : 'fim';
  await guardarImportacao();
  if (!imp.pausada) redesenhar();
}

/** Imagem: junta as duas leituras (o que discordar fica marcado). PDF com texto: uma leitura só, que já é exata. */
function montarItem(nome, { texto, texto2, imagem, imagemURL }) {
  const lido = texto2 ? juntarLeituras(lerAcerto(texto), lerAcerto(texto2)) : lerAcerto(texto);
  if (!lido.ehAcerto) return { nome, imagem, imagemURL, situacao: 'naoEhAcerto' };
  const rascunho = { ...rascunhoVazio(imp.aviarioId), ...lido.campos };
  const suspeitos = [...new Set([...conferirAcerto(lido.campos, lido.impressos), ...(lido.divergentes ?? [])])];
  return { nome, imagem, imagemURL, rascunho, aviarioLido: lido.impressos.aviario, naoLidos: lido.naoLidos, suspeitos, situacao: 'lido' };
}

/** Atualiza só a barra e a lista (sem redesenhar a tela inteira a cada passo). */
function atualizarProgresso() {
  const barra = document.querySelector('#imp-progresso');
  if (!barra) return;
  const { i, n, progresso } = imp.lendo;
  const pct = Math.round(((i + progresso) / n) * 100);
  barra.firstElementChild.style.width = `${pct}%`;
  barra.setAttribute('aria-valuenow', String(pct));
  document.querySelector('#imp-titulo').textContent = `Lendo o acerto ${i + 1} de ${n}…`;
  document.querySelectorAll('#imp-fila li').forEach((li, k) => {
    const lido = k < i || (k === i && progresso >= 1);
    const situacao = li.querySelector('span:last-child');
    situacao.textContent = lido ? 'lido' : k === i ? 'lendo…' : 'na fila';
    situacao.className = lido ? 'ok' : k === i ? 'agora' : 'espera';
  });
}

function proximo() {
  imp.atual = imp.itens.findIndex((x, k) => k > imp.atual && x.situacao === 'lido');
  if (imp.atual < 0) imp.fase = 'fim';
  guardarImportacao();
  redesenhar();
}

function terminar(redesenharDepois = true) {
  if (!imp) return;
  imp.cancelar = true;
  imp.itens.forEach((x) => x.imagemURL && URL.revokeObjectURL(x.imagemURL));
  imp = null;
  guardarImportacao();
  import('../leitor.js').then((m) => m.encerrarLeitor());
  if (redesenharDepois) redesenhar();
}

/** Desenha a tela da fase atual dentro da aba Lotes. */
export function desenharImportacao(container, aplicativo) {
  app = aplicativo;
  if (imp.fase === 'aviario') return desenharAviario(container);
  if (imp.fase === 'lendo') return desenharLendo(container);
  if (imp.fase === 'conferindo') return desenharConferencia(container);
  return desenharFim(container);
}

function desenharAviario(container) {
  const escolha = el('select', { id: 'imp-aviario', 'aria-label': 'Aviário' },
    app.estado.aviarios.map((a) => el('option', { value: a.id, selected: a.id === imp.aviarioId }, a.nome)));
  container.replaceChildren(
    el('h1', {}, 'Importar acertos'),
    el('section', { class: 'card' },
      el('h2', {}, `Estes ${imp.arquivos.length} acertos são de qual aviário?`),
      el('p', { class: 'dica' }, 'Dá para trocar o aviário de cada um na hora de conferir.'),
      escolha),
    el('div', { class: 'botoes' },
      el('button', { type: 'button', onclick: () => terminar() }, 'Cancelar'),
      el('button', {
        type: 'button', class: 'primario',
        onclick: () => {
          imp.aviarioId = escolha.value;
          app.alterar((s) => ({ ...s, prefs: { ...s.prefs, aviarioImportacao: escolha.value } }), false);
          imp.fase = 'lendo';
          guardarImportacao();
          lerTudo();
          redesenhar();
        },
      }, 'Ler os acertos')),
  );
}

function desenharLendo(container) {
  container.replaceChildren(
    el('h1', {}, 'Importar acertos'),
    el('section', { class: 'card', 'aria-live': 'polite' },
      el('h2', { id: 'imp-titulo' }, 'Preparando a leitura…'),
      el('p', { class: 'dica' }, 'Fica tudo no celular. Cada acerto é lido duas vezes, para conferir; leva alguns segundos. Na primeira vez, o app baixa a ferramenta de leitura (uma vez só).'),
      el('div', { class: 'progresso', id: 'imp-progresso', role: 'progressbar', 'aria-label': 'Andamento da leitura', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0' }, el('i')),
      el('ul', { class: 'fila', id: 'imp-fila' }, imp.arquivos.map((a) => el('li', {}, el('span', {}, a.name), el('span', { class: 'espera' }, 'na fila'))))),
    el('button', {
      type: 'button', class: 'largo',
      onclick: () => { if (confirmar('Parar de ler? Você ainda vai conferir os que já foram lidos.')) imp.cancelar = true; },
    }, 'Cancelar'),
  );
  if (imp.lendo) atualizarProgresso();
}

function desenharConferencia(container) {
  const lidos = imp.itens.filter((x) => x.situacao === 'lido' || x.situacao === 'salvo' || x.situacao === 'pulado');
  const item = imp.itens[imp.atual];
  const posicao = lidos.indexOf(item) + 1;
  desenharFormulario(container, app, {
    rascunho: item.rascunho,
    aoMudar: () => guardarImportacao(false), // guarda o que foi corrigido (sem pesar a cada tecla)
    aoTerminar: (id) => { if (id && item.imagem) guardarFoto(id, item.imagem); item.situacao = 'salvo'; proximo(); },
    importacao: {
      titulo: `Acerto ${posicao} de ${lidos.length}`,
      nomeArquivo: item.nome,
      imagemURL: item.imagemURL,
      naoLidos: item.naoLidos,
      suspeitos: item.suspeitos,
      aviarioLido: item.aviarioLido,
      aoPular: () => { item.situacao = 'pulado'; proximo(); },
      aoParar: () => { imp.itens.forEach((x) => { if (x.situacao === 'lido') x.situacao = 'pulado'; }); imp.fase = 'fim'; guardarImportacao(); redesenhar(); },
    },
  });
  window.scrollTo(0, 0);
}

function desenharFim(container) {
  const conta = (s) => imp.itens.filter((x) => x.situacao === s).length;
  const fora = imp.itens.filter((x) => x.situacao !== 'salvo');
  const motivo = { pulado: 'pulado', naoEhAcerto: 'não parece acerto da Aurora', erro: 'não deu para abrir', lido: 'não conferido' };
  container.replaceChildren(...[
    el('h1', {}, imp.erro ? 'Importação não concluída' : 'Importação concluída'),
    imp.erro ? el('p', { class: 'card erro-geral', role: 'alert' }, imp.erro) : null,
    el('section', { class: 'card' },
      el('ul', { class: 'fila resumo-fim' },
        el('li', {}, el('span', {}, 'Lotes salvos'), el('b', { class: 'grande' }, String(conta('salvo')))),
        el('li', {}, el('span', {}, 'Pulados por você'), el('b', {}, String(conta('pulado')))),
        el('li', {}, el('span', {}, 'Não pareciam acerto da Aurora'), el('b', {}, String(conta('naoEhAcerto')))),
        conta('erro') ? el('li', {}, el('span', {}, 'Arquivos que não deu para abrir'), el('b', {}, String(conta('erro')))) : null)),
    fora.length ? el('section', { class: 'card' },
      el('h2', {}, 'Ficaram de fora'),
      el('p', { class: 'dica' }, 'Lance à mão ou importe de novo.'),
      el('ul', { class: 'fila' }, fora.map((x) => el('li', {}, el('span', {}, x.nome), el('span', { class: 'espera' }, motivo[x.situacao] ?? ''))))) : null,
    el('button', { type: 'button', class: 'primario largo', onclick: () => { const salvos = conta('salvo'); terminar(); if (salvos) oferecerCopia(app); } }, 'Ver os lotes'),
  ].filter(Boolean));
}
