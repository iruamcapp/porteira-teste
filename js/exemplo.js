// SÓ NA VERSÃO DE TESTE. Com o app vazio, abre já com dados inventados, trazidos para a data de hoje.
// Este arquivo não fica em app/: é colocado por exemplo/colocar.js na hora de montar a versão de teste.
import { CHAVE, ehEstadoValido, estadoInicial } from './estado.js';
import { lerBackup } from './backup.js';
import { DADOS } from './exemplo-dados.js';

const MARCA = `${CHAVE}-exemplo`; // 'sim' = o exemplo está aberto; 'nao' = já foi apagado, não volta sozinho
const ANTES = `${CHAVE}-antes`; // o que havia antes do exemplo (ajustes), devolvido ao apagar
const ler = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const objeto = (t) => { try { return JSON.parse(t); } catch { return null; } };

/** Leva todas as datas do exemplo para hoje: dias pelo calendário, horários pelo relógio. */
export function trazerParaHoje(dados, agora = new Date()) {
  const base = new Date(dados.exportadoEm);
  const ms = agora - base;
  const dia = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const dias = Math.round((dia(agora) - dia(base)) / 86400000);
  const muda = (t) => {
    if (/^\d{4}-\d\d-\d\d$/.test(t)) return new Date(Date.parse(`${t}T00:00:00Z`) + dias * 86400000).toISOString().slice(0, 10);
    if (/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(t)) return new Date(Date.parse(t) + ms).toISOString();
    return t;
  };
  const anda = (v) => (typeof v === 'string' ? muda(v) : Array.isArray(v) ? v.map(anda)
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [muda(k), anda(x)])) : v);
  return anda(dados.estado);
}

/** Nada lançado: sem lotes, sem silo lido e sem notas. Aparência e arrumação do painel não contam. */
export const semDados = (e) => !e.lotes.length && !e.aberto && !e.defeituosos?.length && !e.silos?.lista.some((s) => s.quando)
  && !e.notas?.texto?.trim() && !e.notas?.tarefas?.length && !e.notas?.compras?.length;

const soExemplo = (e) => e.lotes.length > 0 && e.lotes.every((l) => l.id.startsWith('exemplo-')) && e.aberto?.entregas?.some((x) => x.id === 'e1');

(function abrirComExemplo() {
  try {
    if (localStorage.getItem(MARCA)) return;
    const bruto = localStorage.getItem(CHAVE);
    const atual = bruto ? objeto(bruto) : null;
    if (bruto && !ehEstadoValido(atual)) return; // algo que não entendemos: não mexe
    if (atual && soExemplo(atual)) { localStorage.setItem(MARCA, 'sim'); return; } // trouxe o arquivo de exemplo na mão
    if (atual && !semDados(atual)) return;
    const { painel, tema } = atual ?? {};
    const novo = { ...trazerParaHoje(DADOS), ...(painel && { painel }), ...(tema && { tema }) };
    if (!ehEstadoValido(novo)) return;
    if (bruto) localStorage.setItem(ANTES, bruto);
    localStorage.setItem(CHAVE, JSON.stringify(novo));
    localStorage.setItem(MARCA, 'sim');
  } catch { /* armazenamento bloqueado: abre vazio, como antes */ }
})();

function esvaziar(app) {
  const antes = objeto(ler(ANTES));
  app.alterar((e) => ({
    ...(antes && ehEstadoValido(antes) ? antes : estadoInicial()), ...(e.painel && { painel: e.painel }), ...(e.tema && { tema: e.tema }),
  }), false);
  try { localStorage.setItem(MARCA, 'nao'); localStorage.removeItem(ANTES); } catch { /* sem armazenamento */ }
}

export function ligarExemplo(app) {
  const topo = document.getElementById('teste');
  const texto = topo.textContent;
  const mostrar = () => {
    if (ler(MARCA) !== 'sim') { topo.textContent = texto; topo.classList.remove('exemplo'); return; }
    const botao = document.createElement('button');
    botao.type = 'button';
    botao.textContent = 'Apagar exemplo';
    botao.onclick = () => {
      if (!window.confirm('Apagar o exemplo e começar do zero? O que você lançou por cima dele também sai. O app principal não muda.')) return;
      esvaziar(app);
      location.reload();
    };
    const frase = document.createElement('span');
    const forte = document.createElement('strong');
    forte.textContent = 'Dados de exemplo';
    frase.append(forte, ' Versão de teste, separada do app principal.');
    topo.replaceChildren(frase, botao);
    topo.classList.add('exemplo');
  };
  mostrar();
  window.addEventListener('storage', mostrar);

  // Trazer a cópia real com o exemplo aberto: o exemplo sai antes, para os lotes inventados não se misturarem.
  let liberado = false;
  document.addEventListener('change', async (ev) => {
    const campo = ev.target;
    if (campo.id !== 'c-backup' || liberado || !campo.files[0] || ler(MARCA) !== 'sim') return;
    ev.stopImmediatePropagation();
    let copia = null;
    try { copia = lerBackup(await campo.files[0].text()).estado; } catch { /* o próprio app explica o erro */ }
    if (copia?.lotes.some((l) => l.id.startsWith('exemplo-'))) { campo.value = ''; window.alert('Esse arquivo é do exemplo, que já está aberto.'); return; }
    if (copia) {
      if (!window.confirm('Trazer esta cópia? Os dados de exemplo saem e ficam só os seus.')) { campo.value = ''; return; }
      esvaziar(app);
      mostrar();
    }
    liberado = true;
    try { campo.dispatchEvent(new Event('change', { bubbles: true })); } finally { liberado = false; }
  }, true);
}
