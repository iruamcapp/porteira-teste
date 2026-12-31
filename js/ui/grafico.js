// Gráficos da aba Estatísticas: barras (a partir do zero) ou pontos ligados, desenhados em SVG pelo app.
// O movimento usa a GSAP (arquivo local js/vendor/gsap.min.js), carregada só quando esta aba abre.
// Com "reduzir movimento" ligado, nada muda de lugar: só aparece/some.

let carregando;
/** Carrega a GSAP uma vez. Se falhar, os gráficos aparecem sem animação. */
export function carregarGsap() {
  if (window.gsap) return Promise.resolve(window.gsap);
  carregando ??= new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = 'js/vendor/gsap.min.js';
    s.onload = () => { window.gsap.defaults({ ease: 'power3.out', duration: 0.3 }); resolve(window.gsap); };
    s.onerror = () => resolve(semAnimacao);
    document.head.append(s);
  });
  return carregando;
}

export const reduzMovimento = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Substituto mínimo da GSAP: aplica o estado final na hora.
function aplicar(alvos, vars) {
  const lista = Array.isArray(alvos) ? alvos : [alvos];
  lista.forEach((alvo, i) => {
    for (const [k, v] of Object.entries(vars)) {
      if (['duration', 'delay', 'ease', 'stagger', 'overwrite', 'onUpdate', 'onComplete', 'clearProps'].includes(k)) continue;
      const valor = typeof v === 'function' ? v(i, alvo) : v;
      if (!(alvo instanceof Element)) alvo[k] = valor;
      else if (k === 'opacity' || k === 'autoAlpha') { alvo.style.opacity = valor; if (k === 'autoAlpha') alvo.style.visibility = valor ? '' : 'hidden'; }
      else if (k === 'scaleX') alvo.style.transform = `scaleX(${valor})`;
      else if (k === 'y') alvo.style.transform = valor ? `translateY(${valor}px)` : '';
    }
  });
  vars.onUpdate?.(); vars.onComplete?.();
}
const semAnimacao = {
  set: aplicar, to: aplicar, fromTo: (a, _de, para) => aplicar(a, para),
  timeline(op = {}) {
    const tl = { to(a, v) { aplicar(a, { ...v, onUpdate: op.onUpdate }); return tl; }, from() { return tl; } };
    return tl;
  },
};

const NS = 'http://www.w3.org/2000/svg';
const no = (tag, a = {}, txt) => { const n = document.createElementNS(NS, tag); for (const k in a) n.setAttribute(k, a[k]); if (txt != null) n.textContent = txt; return n; };
const hover = () => window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;

/**
 * Cria um gráfico dentro de `alvo`. Devolve { desenhar(itens, opcoes) }.
 * itens: [{ v: número, rot: 'L12', cls?: 'melhor'|'pior'|'andamento', palavra?: 'melhor'|'pior'|'último'|... , nome?: texto do balão }]
 * opcoes: { forma: 'barras'|'linha', curto(v), eixo(v), longo(v), titulo, media?: false }
 */
export function criarGrafico(alvo, gsap, { A = 210 } = {}) {
  const reduz = reduzMovimento();
  const T = (s) => (reduz ? 0 : s);
  const MIN_POR_ITEM = 30; // área de toque de cada lote; com muitos lotes o gráfico rola para o lado
  const esq = 46, topo = 36, base = 22, alt = A - topo - base;
  let L = 340;
  const rolagem = document.createElement('div');
  rolagem.className = 'grafico-rolagem';
  const svg = no('svg', { role: 'group' });
  const grade = no('g', { class: 'grade' }), gBarras = no('g'), gLinha = no('g', { opacity: 0 });
  const caminho = no('path', { class: 'linha-serie' });
  gLinha.append(caminho);
  const media = no('path', { class: 'media', opacity: 0 });
  const gRotulos = no('g'), gAlvos = no('g');
  const bolha = no('g', { class: 'bolha', opacity: 0 });
  const bolhaFundo = no('rect', { rx: 6, height: 22 }), bolhaTexto = no('text', { 'text-anchor': 'middle' });
  bolha.append(bolhaFundo, bolhaTexto);
  // Os números da esquerda ficam numa faixa própria, que acompanha quando o gráfico rola para o lado.
  const eixo = no('g', { class: 'grade eixo' });
  const eixoFundo = no('rect', { x: 0, y: 0, width: esq - 2, height: A - base });
  svg.append(grade, gBarras, gLinha, media, gRotulos, eixo, bolha, gAlvos);
  rolagem.addEventListener('scroll', () => eixo.setAttribute('transform', `translate(${rolagem.scrollLeft} 0)`), { passive: true });
  rolagem.append(svg);
  alvo.replaceChildren(rolagem);

  // Largura do desenho = largura da tela disponível (sem esticar letras), ou mais, se houver muitos lotes.
  function ajustarLargura() {
    const disponivel = rolagem.clientWidth || 340;
    L = Math.max(Math.max(340, disponivel), esq + pts.length * MIN_POR_ITEM);
    svg.setAttribute('viewBox', `0 0 ${L} ${A}`);
    svg.style.width = disponivel < 340 && L === 340 ? '100%' : `${L}px`;
    grade.querySelectorAll('line').forEach((n) => n.setAttribute('x2', L));
  }
  // Ao virar o celular ou mudar o tamanho da janela, o gráfico se redesenha no novo tamanho.
  let larguraVista = 0;
  new ResizeObserver(() => {
    if (!pts.length || rolagem.clientWidth === larguraVista) return;
    larguraVista = rolagem.clientWidth;
    ajustarLargura();
    desenharTudo();
  }).observe(rolagem);

  const escala = { lo: 0, hi: 1, media: 0 };
  let pts = [], marcas = [], opcoes, forma = null, escolhida = null, comMedia = true;
  const yDe = (v) => topo + alt - ((v - escala.lo) / (escala.hi - escala.lo || 1)) * alt;
  const larg = () => (L - esq) / pts.length;

  function desenharTudo() {
    const w = larg(), gap = Math.max(2, Math.min(12, w * 0.32));
    let d = '';
    pts.forEach((p, i) => {
      const cx = esq + i * w + w / 2, y = yDe(p.v), m = marcas[i], y0 = yDe(escala.lo);
      const bw = Math.min(w - gap, 56); // barras finas mesmo em tela larga
      m.barra.setAttribute('x', cx - bw / 2); m.barra.setAttribute('width', bw);
      m.barra.setAttribute('y', Math.min(y, y0)); m.barra.setAttribute('height', Math.abs(y0 - y));
      m.ponto.setAttribute('cx', cx); m.ponto.setAttribute('cy', y);
      d += `${i ? 'L' : 'M'}${cx} ${y}`;
      m.topo = forma === 'linha' ? y - 6 : y;
      // Perto da beira o texto encosta para dentro, em vez de sair cortado.
      const dentro = (n, letra) => { const meia = (n.textContent.length * letra) / 2; return Math.max(meia, Math.min(L - meia, cx)); };
      m.valor.setAttribute('x', dentro(m.valor, 6.8)); m.valor.setAttribute('y', m.topo - 5);
      m.palavra.setAttribute('x', dentro(m.palavra, 5.8)); m.palavra.setAttribute('y', m.topo - 17);
      m.rot.setAttribute('x', cx);
      m.alvo.setAttribute('x', esq + i * w); m.alvo.setAttribute('width', w);
      m.cx = cx;
    });
    caminho.setAttribute('d', d);
    const ym = yDe(escala.media);
    // A linha da média para antes de cada número e continua depois: nunca risca um texto.
    const vaos = marcas.filter((m) => m.valor.textContent && ym > m.topo - 29 && ym < m.topo - 1)
      .map((m) => { const w = Math.max(m.valor.textContent.length * 6.6, m.palavra.textContent.length * 5.6) / 2 + 3; return [m.cx - w, m.cx + w]; }).sort((a, b) => a[0] - b[0]);
    let x = esq, traco = '';
    for (const [a, b] of vaos) { if (a > x) traco += `M${x} ${ym}H${a}`; x = Math.max(x, b); }
    media.setAttribute('d', x < L ? `${traco}M${x} ${ym}H${L}` : traco || `M${esq} ${ym}`);
    svg.querySelectorAll('.grade [data-v]').forEach((n) => {
      const y = yDe(Number(n.dataset.v));
      if (n.tagName === 'line') { n.setAttribute('y1', y); n.setAttribute('y2', y); } else n.setAttribute('y', y + 3);
    });
  }

  function limparEscolha() {
    escolhida = null; svg.classList.remove('com-escolha');
    marcas.forEach((m) => { m.dado.forEach((n) => n.classList.remove('escolhida')); m.valor.style.visibility = ''; m.palavra.style.visibility = ''; });
    gsap.to(bolha, { autoAlpha: 0, duration: 0.1 });
  }
  function escolher(i, alternar) {
    if (alternar && escolhida === i) { limparEscolha(); return; }
    escolhida = i; svg.classList.add('com-escolha');
    marcas.forEach((m, j) => {
      m.dado.forEach((n) => n.classList.toggle('escolhida', j === i));
      m.valor.style.visibility = j === i ? 'hidden' : ''; m.palavra.style.visibility = j === i ? 'hidden' : '';
    });
    const m = marcas[i], it = pts[i];
    bolhaTexto.textContent = `${it.nome}: ${opcoes.longo(it.alvoV)}`;
    const w = bolhaTexto.textContent.length * 6.8 + 16;
    const cx = Math.min(L - w / 2 - 1, Math.max(w / 2 + 1, m.cx));
    const y = Math.max(0, yDe(it.alvoV) - (forma === 'linha' ? 36 : 30));
    bolhaFundo.setAttribute('x', cx - w / 2); bolhaFundo.setAttribute('y', y); bolhaFundo.setAttribute('width', w);
    bolhaTexto.setAttribute('x', cx); bolhaTexto.setAttribute('y', y + 15);
    gsap.fromTo(bolha, { autoAlpha: 0, y: T(4) }, { autoAlpha: 1, y: 0, duration: 0.15 });
  }

  function montarMarcas(n) {
    gBarras.replaceChildren(); gRotulos.replaceChildren(); gAlvos.replaceChildren();
    gLinha.querySelectorAll('circle').forEach((c) => c.remove());
    marcas = Array.from({ length: n }, (_, i) => {
      const barra = no('rect', { rx: 4, class: 'barra marca-dado' });
      const ponto = no('circle', { r: 4.5, class: 'ponto marca-dado' });
      const valor = no('text', { 'text-anchor': 'middle', class: 'valor', opacity: 0 });
      const palavra = no('text', { 'text-anchor': 'middle', class: 'palavra', opacity: 0 });
      const rot = no('text', { y: A - 6, 'text-anchor': 'middle' });
      const alvoToque = no('rect', { y: topo - 20, height: alt + 20 + base, class: 'alvo', tabindex: 0, role: 'button' });
      alvoToque.addEventListener('click', () => escolher(i, true));
      alvoToque.addEventListener('focus', () => escolher(i, false));
      alvoToque.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && hover()) escolher(i, false); });
      gBarras.append(barra); gLinha.append(ponto); gRotulos.append(valor, palavra, rot); gAlvos.append(alvoToque);
      return { barra, ponto, valor, palavra, rot, alvo: alvoToque, dado: [barra, ponto] };
    });
    // Mostra primeiro os lotes mais recentes (à direita).
    requestAnimationFrame(() => { rolagem.scrollLeft = rolagem.scrollWidth; });
  }
  svg.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && hover()) limparEscolha(); });

  function arredondar(lo, hi, zero) {
    if (zero) lo = 0;
    else { const folga = (hi - lo) * 0.25 || Math.abs(hi) * 0.05 || 1; lo -= folga; hi += folga; }
    const passo = 10 ** Math.floor(Math.log10((hi - lo) / 2));
    return { lo: zero ? 0 : Math.floor(lo / passo) * passo, hi: Math.ceil(hi / passo) * passo || 1 };
  }

  return {
    desenhar(itens, op) {
      opcoes = op;
      comMedia = op.media !== false;
      const primeira = pts.length !== itens.length;
      if (primeira) { pts = itens.map(() => ({ v: 0 })); montarMarcas(itens.length); ajustarLargura(); larguraVista = rolagem.clientWidth; }
      limparEscolha();
      svg.setAttribute('aria-label', op.titulo);
      const vals = itens.map((i) => i.v);
      const nova = arredondar(Math.min(...vals), Math.max(...vals), op.forma === 'barras');
      const mediaV = vals.reduce((a, b) => a + b, 0) / vals.length;

      grade.replaceChildren();
      eixo.replaceChildren(eixoFundo);
      [nova.lo, (nova.lo + nova.hi) / 2, nova.hi].forEach((v) => {
        grade.append(no('line', { x1: esq, x2: L, 'data-v': v }));
        eixo.append(no('text', { x: esq - 5, 'text-anchor': 'end', 'data-v': v }, op.eixo(v)));
      });

      itens.forEach((it, i) => {
        const m = marcas[i];
        Object.assign(pts[i], { nome: it.nome ?? it.rot, alvoV: it.v });
        m.rot.textContent = it.rot;
        m.dado.forEach((n) => n.setAttribute('class', `${n.getAttribute('class').replace(/ (melhor|pior|andamento)/g, '')}${it.cls ? ` ${it.cls}` : ''}`));
        m.valor.textContent = it.palavra ? op.curto(it.v) : '';
        m.palavra.textContent = it.palavra || '';
        m.alvo.setAttribute('aria-label', `${it.nome ?? it.rot}: ${op.longo(it.v)}${it.palavra ? `, ${it.palavra}` : ''}`);
      });

      const rotulos = marcas.flatMap((m) => [m.valor, m.palavra]);
      if (primeira) {
        Object.assign(escala, nova, { media: mediaV });
        forma = op.forma;
        gsap.set(gLinha, { opacity: forma === 'linha' ? 1 : 0 });
        gsap.set(gBarras, { opacity: forma === 'barras' ? 1 : 0 });
        // Abertura: as barras sobem uma depois da outra; números e média aparecem no fim. Total < 0,5 s.
        const tl = gsap.timeline({ onUpdate: desenharTudo });
        if (reduz) {
          pts.forEach((p, i) => { p.v = itens[i].v; });
          desenharTudo();
          tl.from(svg, { opacity: 0, duration: 0.2 });
        } else {
          pts.forEach((p) => { p.v = escala.lo; });
          desenharTudo();
          tl.to(pts, { v: (i) => itens[i].v, duration: 0.3, stagger: { amount: 0.15 } });
        }
        tl.to(rotulos, { opacity: 1, duration: 0.15 }, reduz ? 0 : 0.3);
        tl.to(media, { opacity: comMedia ? 1 : 0, duration: 0.15 }, reduz ? 0 : 0.3);
        return;
      }
      // Troca de medida: tudo muda junto em 0,3 s, seguindo de onde estava (pode tocar rápido).
      gsap.to(pts, { v: (i) => itens[i].v, duration: T(0.3), overwrite: true, onUpdate: desenharTudo });
      gsap.to(escala, { lo: nova.lo, hi: nova.hi, media: mediaV, duration: T(0.3), overwrite: true, onUpdate: desenharTudo });
      if (op.forma !== forma) {
        forma = op.forma;
        gsap.to(gLinha, { opacity: forma === 'linha' ? 1 : 0, duration: 0.2, overwrite: true });
        gsap.to(gBarras, { opacity: forma === 'barras' ? 1 : 0, duration: 0.2, overwrite: true });
      }
      gsap.to(media, { opacity: comMedia ? 1 : 0, duration: 0.15, overwrite: true });
      gsap.fromTo(rotulos, { opacity: 0 }, { opacity: 1, duration: 0.15, delay: T(0.2), overwrite: true });
    },
  };
}
