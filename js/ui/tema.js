// Aparência: claro, escuro ou igual ao celular. A cópia pequena (CHAVE-tema) é lida no index.html antes de
// a tela aparecer, para não piscar branco no escuro.
import { CHAVE } from '../versao.js';

const escuroNoCelular = window.matchMedia?.('(prefers-color-scheme: dark)');
let atual = null;

export function aplicarTema(tema = 'auto', deNovo = false) {
  if (tema === atual && !deNovo) return;
  atual = tema;
  const escuro = tema === 'escuro' || (tema === 'auto' && Boolean(escuroNoCelular?.matches));
  document.documentElement.dataset.tema = escuro ? 'escuro' : 'claro';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', escuro ? '#0f1417' : '#eef1f3');
  try { localStorage.setItem(`${CHAVE}-tema`, tema); } catch { /* só não lembra antes de abrir */ }
}
escuroNoCelular?.addEventListener?.('change', () => { if (atual === 'auto') aplicarTema('auto', true); });
