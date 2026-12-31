// Resumo completo de um lote fechado: resultado, folha do acerto, números e a comparação com a média.
import { el, dataBR, diaLocal } from './comum.js';
import { resumoDoLote } from '../resumo-lote.js';
import { lerFoto, guardarFoto, apagarFoto } from '../fotos.js';
import { formatar } from '../numeros.js';

const reais = (n) => (n == null ? '—' : `R$ ${formatar(n, 2)}`);
const dados = (linhas) => el('dl', { class: 'dados' }, linhas.filter(Boolean).flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]));

/** `extras`: linhas opcionais do acerto já prontas ([nome, valor]). */
export function desenharResumo(container, app, lote, { voltar, editar, excluir, extras }) {
  const r = resumoDoLote(app.estado.lotes, lote);
  const varios = app.estado.aviarios.length > 1;
  const aviario = app.estado.aviarios.find((a) => a.id === lote.aviarioId)?.nome ?? '';
  const quando = lote.dataCarregamento ? `Carregado em ${dataBR(lote.dataCarregamento)}` : `Finalizado em ${diaLocal(lote.lancadoEm)}`;
  const folha = el('section', { class: 'card folha-acerto' });
  mostrarFolha();

  container.replaceChildren(
    el('div', { class: 'topo' }, el('h1', {}, `Lote ${lote.numero ?? '?'}`), el('button', { type: 'button', class: 'pequeno', onclick: voltar }, 'Voltar')),
    el('p', { class: 'dica sub-topo' }, `${quando}${varios ? `, ${aviario}` : ''}`),
    el('section', { class: 'card destaque-lote' },
      el('div', {}, el('span', {}, r.iepCalculado ? 'IEP estimado pelo app' : 'IEP da Aurora'), el('strong', {}, formatar(r.iep, 0)),
        el('small', {}, r.posicao ? `${r.posicao}º de ${r.de} ${r.de === 1 ? 'lote' : 'lotes'}` : 'Sem o IEP da Aurora')),
      el('div', {}, el('span', {}, 'Valor recebido'), el('strong', {}, lote.valorRecebido == null ? '—' : `R$ ${formatar(lote.valorRecebido, 0)}`),
        el('small', {}, r.valorPorAve == null ? 'Falta o valor' : `R$ ${formatar(r.valorPorAve, 2)} por ave entregue`))),
    folha,
    el('section', { class: 'card' }, el('h2', {}, 'Resultado'), dados([
      ['Conversão alimentar', formatar(r.ca, 3)],
      ['Peso médio', `${formatar(lote.pesoMedio, 3)} kg`],
      ['Idade', `${formatar(lote.idade, Number.isInteger(lote.idade) ? 0 : 2)} dias`],
      ['Mortalidade', `${formatar(r.mortalidade, 2)} %`],
      ['Viabilidade', `${formatar(r.viabilidade, 2)} %`],
      ['Ganho médio diário', `${formatar(r.gmd, 1)} g/dia`],
      r.iepCalculado ? null : ['IEP estimado pelo app', formatar(r.iepApp, 0)],
    ])),
    el('section', { class: 'card' }, el('h2', {}, 'Números do acerto'), dados([
      ['Alojamento', dataBR(lote.dataAlojamento) || '—'],
      ['Pintos alojados', formatar(lote.pintos, 0)],
      ['Frangos entregues', formatar(lote.entregues, 0)],
      ['Ração consumida', `${formatar(lote.racaoKg, 0)} kg`],
      ['Valor recebido', reais(lote.valorRecebido)],
      ['Vazio antes deste lote', r.vazio == null ? '—' : `${r.vazio} ${r.vazio === 1 ? 'dia' : 'dias'}`],
      ...extras,
    ])),
    ...(r.medias.length ? [el('section', { class: 'card' }, el('h2', {}, 'Contra a sua média'),
      el('div', { class: 'contra-media' }, el('span'), el('b', {}, 'Este'), el('b', {}, 'Média'), el('span'),
        r.medias.flatMap((m) => [el('span', {}, m.nome), el('strong', {}, `${formatar(m.valor, m.casas)}${m.sufixo}`), el('span', { class: 'media' }, `${formatar(m.media, m.casas)}${m.sufixo}`),
          el('span', { class: `lado ${m.lado > 0 ? 'n-acima' : m.lado < 0 ? 'n-abaixo' : 'n-na'}` }, m.lado > 0 ? '▲ melhor' : m.lado < 0 ? '▼ pior' : 'igual')])),
      el('p', { class: 'dica' }, 'Média de todos os lotes lançados, com este junto.'))] : []),
    el('div', { class: 'botoes' }, el('button', { type: 'button', onclick: editar }, 'Editar'), el('button', { type: 'button', class: 'perigo', onclick: excluir }, 'Excluir')));

  async function mostrarFolha() {
    const titulo = el('h2', {}, 'Folha do acerto');
    const escolher = el('input', {
      type: 'file', accept: 'image/*', hidden: true, 'aria-label': 'Escolher a foto do acerto',
      onchange: async (e) => {
        const f = e.target.files[0];
        e.target.value = '';
        if (!f) return;
        app.avisar('Guardando a foto…');
        const ok = await guardarFoto(lote.id, f);
        app.avisar(ok ? 'Foto guardada com o lote.' : 'Não deu para guardar esta foto. Tente outra.');
        if (ok && folha.isConnected) mostrarFolha();
      },
    });
    folha.replaceChildren(titulo, el('p', { class: 'dica' }, 'Procurando…'));
    const foto = await lerFoto(lote.id);
    if (!foto) {
      folha.replaceChildren(titulo, el('p', { class: 'dica' }, 'Este lote ainda não tem a foto do acerto.'), escolher,
        el('button', { type: 'button', class: 'largo', onclick: () => escolher.click() }, 'Pôr a foto do acerto'));
      return;
    }
    const nome = `Acerto do lote ${lote.numero ?? ''}`.trim();
    folha.replaceChildren(titulo, escolher,
      el('div', { class: 'folha' },
        el('button', { type: 'button', class: 'mini-folha', 'aria-label': 'Ver a folha em tela cheia', onclick: () => telaCheia(foto, nome) }, el('img', { src: foto, alt: '' })),
        el('div', {},
          el('button', { type: 'button', class: 'primario largo', onclick: () => telaCheia(foto, nome) }, 'Ver a folha'),
          el('button', { type: 'button', class: 'largo', onclick: () => escolher.click() }, 'Trocar a foto'),
          el('button', {
            type: 'button', class: 'largo perigo',
            onclick: async () => { if (!window.confirm('Tirar a foto do acerto deste lote? Os números do lote continuam.')) return; await apagarFoto(lote.id); if (folha.isConnected) mostrarFolha(); },
          }, 'Tirar a foto'))));
  }
}

/** Foto em tela cheia; o toque aproxima. O gesto de voltar e o Esc fecham. */
function telaCheia(foto, nome) {
  const caixa = el('dialog', { class: 'tela-cheia', 'aria-label': nome });
  const imagem = el('img', { src: foto, alt: nome, onclick: () => { caixa.classList.toggle('perto'); } });
  caixa.append(el('div', { class: 'rolar' }, imagem), el('button', { type: 'button', class: 'primario', onclick: () => caixa.close() }, 'Fechar'));
  // A foto aberta vira um passo no histórico: voltar fecha só a foto, sem sair do resumo.
  let voltou = false;
  const sair = () => { voltou = true; caixa.close(); };
  history.pushState({ ...history.state }, '');
  window.addEventListener('popstate', sair, { once: true });
  caixa.addEventListener('close', () => {
    window.removeEventListener('popstate', sair);
    caixa.remove();
    if (!voltou) history.back();
  });
  document.body.append(caixa);
  caixa.showModal();
}
