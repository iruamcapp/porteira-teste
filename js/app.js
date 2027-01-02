// Ponto de entrada: guarda o estado, salva a cada mudança e troca de aba.
import { ligarExemplo } from './exemplo.js';
import { carregarComAviso, salvar, CHAVE } from './estado.js';
import * as abaPainel from './ui/painel.js';
import * as abaLancar from './ui/lancar.js';
import * as abaNotas from './ui/notas.js';
import * as abaMais from './ui/mais.js';
import * as abaLotes from './ui/lotes.js';
import * as abaSilos from './ui/silos.js';
import * as abaEstatisticas from './ui/estatisticas.js';
import * as abaCalculadora from './ui/calculadora.js';
import * as abaConfiguracoes from './ui/configuracoes.js';
import { restaurarImportacao } from './ui/importacao.js';
import { semSalvar } from './ui/andamento.js';
import { aplicarTema } from './ui/tema.js';
import { TESTE } from './versao.js';

const ABAS = {
  painel: abaPainel, lotes: abaLotes, lancar: abaLancar, notas: abaNotas, mais: abaMais,
  silos: abaSilos, estatisticas: abaEstatisticas, calculadora: abaCalculadora, configuracoes: abaConfiguracoes,
};
// Telas que ficam dentro de "Mais": acendem esse botão da barra e ganham o "Voltar" em cima.
const DENTRO_DE_MAIS = ['silos', 'estatisticas', 'calculadora', 'configuracoes'];

// Se o navegador bloquear o armazenamento (ex.: modo anônimo restrito), o app funciona só na memória.
const storage = (() => {
  try { const s = window.localStorage; s.getItem('teste'); return s; } catch { return { getItem: () => null, setItem() { throw new Error('bloqueado'); } }; }
})();

const inicio = carregarComAviso(storage);
let estado = inicio.estado;
// Se não deu para ler nem copiar o que está guardado, nunca escreve por cima.
let podeGravar = inicio.podeGravar;
const falha = document.getElementById('falha');
function mostrarFalha(mensagem) { falha.textContent = mensagem; falha.hidden = !mensagem; document.documentElement.style.setProperty('--falha-altura', `${falha.offsetHeight}px`); }
let naoSalvou = false;
function gravar() {
  const ok = podeGravar && salvar(storage, estado);
  naoSalvou = !ok;
  mostrarFalha(ok ? '' : 'ATENÇÃO: não consegui salvar no celular. Libere espaço e mande uma cópia agora, em Ajustes.');
}
if (inicio.problema) {
  mostrarFalha('ATENÇÃO: não consegui ler os dados guardados. Eles não foram apagados. Avise quem cuida do app antes de continuar.');
} else if (estado.lotes.length || estado.aberto || estado.silos) gravar(); // grava já na versão nova, se veio da antiga
navigator.storage?.persist?.().catch(() => {});

/** Relê o que está guardado: com o app instalado e o Chrome abertos juntos, um não apaga o do outro. */
function reler() {
  if (!falha.hidden) return; // a última gravação falhou: o que vale é o que está na tela
  try { if (storage.getItem(CHAVE) == null) return; } catch { return; }
  const r = carregarComAviso(storage);
  if (!r.problema) estado = r.estado;
}
let abaAtual = 'painel';
const conteudo = document.getElementById('conteudo');
const aviso = document.getElementById('aviso');
let timerAviso;

const app = {
  get estado() { return estado; },
  get aba() { return abaAtual; },
  /** Aplica a mudança, salva e (por padrão) redesenha a aba visível. */
  alterar(fn, redesenhar = true) {
    reler();
    estado = fn(estado);
    gravar();
    if (redesenhar) desenhar();
  },
  avisar(mensagem) {
    if (naoSalvou && /salv[ao]|registrada/i.test(mensagem)) mensagem = 'Não ficou salvo. Veja o aviso vermelho.';
    aviso.textContent = mensagem;
    aviso.classList.add('visivel');
    clearTimeout(timerAviso);
    timerAviso = setTimeout(() => aviso.classList.remove('visivel'), 2600);
  },
  /** Volta para a tela de onde veio (como o gesto de voltar); sem histórico, abre `aba`. */
  voltar(aba, opcoes) {
    if (history.state?.de) history.back(); else app.irPara(aba, opcoes);
  },
  /** Como irPara, mas a tela nova toma o lugar da atual (voltar não cai num formulário já concluído). */
  trocar(aba, opcoes) {
    substituir = true;
    try { app.irPara(aba, opcoes); } finally { substituir = false; }
  },
  /** Abre uma tela do lote (mortes, peso, luz...). Antes, fecha com cuidado o que estiver aberto na aba Lotes. */
  abrirNoLote(tela) {
    if (abaLotes.irParaSubtela('lista')) app.irPara('lotes', { tela }); else app.irPara('lotes');
  },
  /** Abre outra aba; as opções vão para a aba (ex.: { lancar: true } abre o formulário de lançamento). */
  irPara(aba, opcoes) {
    const antes = lugarNaTela;
    abaAtual = aba;
    // No celular acende "Mais"; no computador essas telas têm botão próprio (e "Mais" não aparece).
    const naBarra = DENTRO_DE_MAIS.includes(aba) ? ['mais', aba] : [aba];
    document.querySelectorAll('.abas button').forEach((b) => {
      if (naBarra.includes(b.dataset.aba)) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    desenhar(opcoes);
    const noPainel = (l) => l === 'painel:grade' || l === 'painel:editar';
    if (noPainel(antes) && noPainel(lugarNaTela)) return; // entrar e sair do Editar não troca de tela
    window.scrollTo(0, 0);
    if (antes !== lugarNaTela) { deslizar(); const falta = semSalvar(antes); if (falta) app.avisar(falta); }
  },
};

/** A tela nova entra deslizando (da esquerda, quando está voltando). */
function deslizar() {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  conteudo.animate?.([{ transform: `translateX(${voltando ? -28 : 28}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 230, easing: 'cubic-bezier(.2, .8, .2, 1)' });
}

const volta = document.getElementById('volta');
volta.addEventListener('click', () => app.voltar('mais'));

let vez = 0;
let lugarNaTela = null;
function desenhar(opcoes) {
  const rolagem = window.scrollY;
  aplicarTema(estado.tema);
  if (abaAtual !== 'painel') {
    document.getElementById('ferramentas').replaceChildren();
    document.body.classList.remove('editando');
    document.body.style.removeProperty('--abas-altura');
  }
  conteudo.dataset.vez = String(++vez); // a aba Estatísticas confere isto depois de esperar a GSAP
  // Presa na altura de antes até terminar, para a rolagem não pular no meio.
  conteudo.style.minHeight = `${conteudo.offsetHeight}px`;
  conteudo.replaceChildren();
  try { ABAS[abaAtual].desenhar(conteudo, app, opcoes); } finally { conteudo.style.minHeight = ''; }
  lugarNaTela = lugarAtual();
  volta.hidden = !DENTRO_DE_MAIS.includes(abaAtual) || (abaAtual === 'silos' && lugarNaTela !== 'silos:lista');
  if (window.scrollY !== rolagem) window.scrollTo(0, rolagem);
  registrarLugar();
}

// ---------- Gesto de voltar do celular ----------
// Cada tela nova vira um passo no histórico do navegador; voltar leva à tela anterior dentro do app
// (aba anterior, do Editar para o painel, ou da revisão/formulário para a lista de lotes). Só sai do app voltando da primeira tela.
const COM_TELAS = { painel: abaPainel, lotes: abaLotes, silos: abaSilos };
const lugarAtual = () => (COM_TELAS[abaAtual] ? `${abaAtual}:${COM_TELAS[abaAtual].subtela()}` : abaAtual);
let voltando = false;
let substituir = false;
function registrarLugar() {
  if (voltando) return;
  const lugar = lugarAtual();
  if (history.state?.lugar === lugar) return;
  const anterior = history.state?.lugar;
  // Ao terminar um formulário ou a revisão (salvar, cancelar), a lista toma o lugar deles: voltar não cai na tela já fechada.
  const fechouSubtela = (['lotes:formulario', 'lotes:importacao'].includes(anterior) || anterior?.startsWith('lotes:and-')) && lugar === 'lotes:lista';
  if (anterior && !fechouSubtela && !substituir) history.pushState({ lugar, de: anterior }, '');
  else history.replaceState({ ...history.state, lugar }, '');
}
window.addEventListener('popstate', (e) => {
  const destino = e.state?.lugar ?? 'painel:grade';
  const [aba, sub] = destino.split(':');
  voltando = true;
  try {
    if (COM_TELAS[aba] && !COM_TELAS[aba].irParaSubtela(sub)) {
      history.pushState({ lugar: lugarAtual(), de: destino }, ''); // ficou onde estava
      return;
    }
    if (aba !== 'silos') abaSilos.irParaSubtela('lista'); // leitura largada não reaparece depois
    app.irPara(aba);
    history.replaceState({ ...e.state, lugar: lugarAtual() }, '');
  } finally {
    voltando = false;
  }
});

window.addEventListener('storage', (e) => {
  if (e.key !== CHAVE) return;
  reler();
  // Não redesenha um formulário no meio da digitação.
  if (['painel:grade', 'lotes:lista', 'lotes:and-lote', 'lotes:and-iep', 'lotes:resumo', 'silos:lista', 'estatisticas'].includes(lugarAtual())) desenhar();
});

document.querySelectorAll('.abas button').forEach((botao) => {
  botao.addEventListener('click', () => {
    const { aba } = botao.dataset;
    // Tocar em Lotes mostra a lista, sem largar um formulário ou uma importação no meio.
    const soLista = aba === 'lotes' && !['formulario', 'importacao'].includes(abaLotes.subtela());
    app.irPara(aba, soLista ? { tela: null } : aba === 'silos' ? { tela: 'lista' } : undefined);
  });
});

let esperaLargura;
window.addEventListener('resize', () => {
  clearTimeout(esperaLargura);
  esperaLargura = setTimeout(() => { if (abaAtual === 'painel') abaPainel.ajustarLargura(app); }, 150);
});

document.getElementById('teste').hidden = !TESTE;
ligarExemplo(app);
desenhar();
// Voltando para o app (outro dia, outra hora), os dias e os níveis dos silos são recalculados.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && ['painel:grade', 'lotes:lista', 'lotes:and-lote', 'lotes:and-iep', 'silos:lista'].includes(lugarAtual())) { reler(); desenhar(); }
});
// Se a página foi atualizada no meio de uma importação de acertos, volta para ela.
restaurarImportacao(app).then((voltou) => { if (voltou) app.irPara('lotes'); });

// Funcionamento offline. Fica desligado em localhost para não atrapalhar o desenvolvimento
// (para testar o offline localmente, abra por http://127.0.0.1:8080/).
if ('serviceWorker' in navigator && location.hostname !== 'localhost') {
  const jaTinha = Boolean(navigator.serviceWorker.controller);
  let pediu = false;
  const oferecer = (sw) => {
    const botao = document.getElementById('nova-versao');
    botao.hidden = false;
    botao.onclick = () => { pediu = true; sw.postMessage('atualizar'); };
  };
  navigator.serviceWorker.register('sw.js').then((reg) => {
    if (reg.waiting && jaTinha) oferecer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const sw = reg.installing;
      sw.addEventListener('statechange', () => { if (sw.state === 'installed' && jaTinha) oferecer(sw); });
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (pediu) location.reload(); });
}
