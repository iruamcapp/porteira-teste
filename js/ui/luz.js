// Editor do programa de luz, usado no modelo (Ajustes) e dentro do lote.
import { el, campo, confirmar } from './comum.js';
import { ehLinhaValida, linhaDoDia, minutosDeEscuro, problemasDoPrograma } from '../luz.js';
import { formatar } from '../numeros.js';
import { lerValor } from '../lancamento.js';

export function horasDeEscuro(linha) {
  const min = minutosDeEscuro(linha);
  const h = Math.floor(min / 60), m = min % 60;
  return !min ? 'sem escuro' : `${h} h${m ? ` ${m} min` : ''} de escuro`;
}

export function resumoDeHoje(linhas, dia) {
  if (!linhas?.length) return 'Sem programa: o app conta luz o dia todo.';
  const l = linhaDoDia(linhas, dia);
  if (!l) return `Sem linha para o dia ${dia}: o app conta luz o dia todo.`;
  const luz = l.pct === null ? '' : `luz ${formatar(l.pct, 0)} %, `;
  return `Hoje (dia ${dia}): ${luz}${minutosDeEscuro(l) ? `apaga ${l.apaga} e acende ${l.acende} (${horasDeEscuro(l)})` : 'sem escuro'}.`;
}

const inteiro = (v) => (String(v ?? '').trim() === '' ? NaN : Number(v));

/**
 * `linhas` é o rascunho (alterado no lugar) e `gravado` o que está guardado, para avisar o que falta salvar.
 * `redesenhar` recria a tela depois de pôr ou tirar linha.
 * `salvar(linhas)` recebe as linhas em ordem de dia.
 */
export function editorLuz(linhas, gravado, redesenhar, salvar) {
  const pendente = el('p', { class: 'pendente', role: 'status' }, 'Mudanças ainda não salvas.');
  const antes = JSON.stringify(gravado ?? []);
  const avisos = el('ul', { class: 'avisos', role: 'status' });
  const erro = el('p', { class: 'erro', role: 'alert' });
  const escuros = [];
  const atualizar = () => {
    erro.textContent = '';
    pendente.hidden = JSON.stringify(linhas) === antes;
    escuros.forEach((p, i) => { p.textContent = horasDeEscuro(linhas[i]); });
    const validas = linhas.every(ehLinhaValida);
    avisos.replaceChildren(...(validas ? problemasDoPrograma(linhas) : []).map((t) => el('li', {}, t)));
  };

  const blocos = linhas.map((l, i) => {
    const ultima = i === linhas.length - 1;
    const id = (nome) => `luz-${nome}-${i}`;
    const numero = (nome, valor, mudar) => el('input', {
      type: 'text', id: id(nome), inputmode: 'numeric', autocomplete: 'off',
      value: Number.isFinite(valor) ? String(valor) : '',
      oninput: (e) => { e.target.value = e.target.value.replace(/[^\d,]/g, ''); mudar(e.target.value); atualizar(); },
    });
    const hora = (nome) => el('input', { type: 'time', id: id(nome), value: l[nome], oninput: (e) => { l[nome] = e.target.value; atualizar(); } });
    const ate = numero('ate', l.ate, (v) => { l.ate = inteiro(v); });
    ate.disabled = l.ate === null;
    const fim = el('input', {
      type: 'checkbox', id: id('fim'), checked: l.ate === null,
      onchange: (e) => { l.ate = e.target.checked ? null : NaN; ate.value = ''; ate.disabled = e.target.checked; atualizar(); },
    });
    const escuro = el('p', { class: 'escuro' });
    escuros.push(escuro);
    return el('fieldset', { class: 'conflito linha-luz' },
      el('legend', {}, `Linha ${i + 1}`),
      el('div', { class: 'duas' },
        campo('Do dia', numero('de', l.de, (v) => { l.de = inteiro(v); })), campo('Ao dia', ate)),
      ultima || l.ate === null ? el('label', { class: 'opcao', for: id('fim') }, fim, el('span', {}, 'Até o fim do lote')) : null,
      campo('Luz (%)', numero('pct', l.pct, (v) => { l.pct = v.trim() === '' ? null : lerValor(v); })),
      el('div', { class: 'duas' }, campo('Apaga às', hora('apaga')), campo('Acende às', hora('acende'))),
      escuro,
      el('button', { type: 'button', class: 'pequeno perigo', onclick: () => { linhas.splice(i, 1); redesenhar(); } }, 'Tirar esta linha'));
  });

  const adicionar = () => {
    const anterior = linhas.at(-1);
    const de = !anterior ? 1 : Number.isFinite(anterior.ate) ? anterior.ate + 1 : NaN;
    linhas.push({ de, ate: NaN, pct: null, apaga: '', acende: '' });
    redesenhar();
  };

  atualizar();
  return el('div', {}, blocos,
    el('button', { type: 'button', class: 'largo', onclick: adicionar }, '+ Adicionar linha'),
    avisos, erro, pendente,
    el('button', {
      type: 'button', class: 'primario largo separado',
      onclick: () => {
        const ruim = linhas.findIndex((l) => !ehLinhaValida(l));
        if (ruim >= 0) {
          erro.textContent = `Confira a linha ${ruim + 1}: os dias (o "ao dia" não pode ser menor que o "do dia"), a luz de 0 a 100 e as duas horas (ou nenhuma).`;
          return;
        }
        const problemas = problemasDoPrograma(linhas);
        if (problemas.length && !confirmar(`${problemas.join('\n')}\n\nSalvar assim mesmo?`)) return;
        salvar([...linhas].sort((a, b) => a.de - b.de).map((l) => ({ ...l })));
      },
    }, 'Salvar programa de luz'));
}
