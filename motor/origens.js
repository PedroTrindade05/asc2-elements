// asc2 elements: origens
//
// Uma origem é o que vira ASCII. Todas têm o mesmo formato:
//   largura, altura      proporção da origem (no encaixe "objeto")
//   pronta               Promise que resolve quando dá pra amostrar
//   amostrar(c, r, info) devolve os pixels já reduzidos pra c x r células:
//                        um Uint8ClampedArray rgba, ou { rgba, luz } quando o brilho
//                        que escolhe a letra é diferente da cor (texto, fogo)
//   dinamica             true se muda a cada quadro (o motor amostra de novo todo quadro)
//   parar()              opcional, pra soltar o que a origem segurar (url de arquivo etc.)

import { reduzir } from "./ascii.js";

// ------------------------------------------------------------------
// Foto (url, ou um File/Blob vindo de um <input type="file">)
// ------------------------------------------------------------------
export function origemImagem(fonte) {
  const img = new Image();
  img.decoding = "async";
  const url = typeof fonte === "string" ? fonte : URL.createObjectURL(fonte);
  const o = {
    tipo: "imagem",
    largura: 1,
    altura: 1,
    img,
    pronta: new Promise((ok, erro) => {
      img.onload = () => {
        o.largura = img.naturalWidth;
        o.altura = img.naturalHeight;
        ok(o);
      };
      img.onerror = () =>
        erro(new Error(typeof fonte === "string" ? `Não achei a imagem "${fonte.split("/").pop()}".` : "Não consegui abrir essa imagem."));
    }),
    amostrar(c, r) {
      return reduzir(img, img.naturalWidth, img.naturalHeight, c, r);
    },
    parar() {
      if (typeof fonte !== "string") URL.revokeObjectURL(url);
    },
  };
  img.src = url;
  return o;
}

// ------------------------------------------------------------------
// Texto: a palavra desenhada grossa, com degradê de cor na horizontal
// e de brilho na vertical (é o brilho que escolhe a letra)
// ------------------------------------------------------------------
function quebrarLinhas(texto, max) {
  const linhas = [];
  for (const bloco of texto.split("\n")) {
    const palavras = bloco.trim().split(/\s+/).filter(Boolean);
    if (!palavras.length) continue;
    let atual = "";
    for (const p of palavras) {
      if (atual && (atual + " " + p).length > max) {
        linhas.push(atual);
        atual = p;
      } else atual = atual ? atual + " " + p : p;
    }
    if (atual) linhas.push(atual);
  }
  return linhas.length ? linhas : [" "];
}

export function origemTexto(
  texto,
  {
    peso = 800,
    familia = '"Martian Mono", ui-monospace, Menlo, Consolas, monospace',
    cores = ["#ff3d7f", "#c9a7ff", "#7df9ff"],
    porLinha = 9,
  } = {}
) {
  const tamanho = 220;
  const linhas = quebrarLinhas(String(texto).toUpperCase(), porLinha);
  const fonte = `${peso} ${tamanho}px ${familia}`;
  let cor = null;
  let luz = null;
  let w = 1;
  let h = 1;

  function montar() {
    const medir = document.createElement("canvas").getContext("2d");
    medir.font = fonte;
    const larg = Math.max(...linhas.map((l) => medir.measureText(l).width), tamanho * 0.5);
    const alturaLinha = tamanho * 0.96;
    const pad = Math.round(tamanho * 0.1);
    w = Math.ceil(larg + pad * 2);
    h = Math.ceil(alturaLinha * linhas.length + pad * 2);
    o.largura = w;
    o.altura = h;

    const desenhar = (g, estilo) => {
      g.font = fonte;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillStyle = estilo;
      linhas.forEach((l, i) => g.fillText(l, w / 2, pad + alturaLinha * (i + 0.5) + tamanho * 0.03));
    };

    // cor: degradê na horizontal
    cor = document.createElement("canvas");
    cor.width = w;
    cor.height = h;
    const gc = cor.getContext("2d");
    const grad = gc.createLinearGradient(pad, 0, w - pad, 0);
    cores.forEach((c, i) => grad.addColorStop(i / (cores.length - 1), c));
    desenhar(gc, grad);

    // brilho: mais forte em cima, com um reflexo na diagonal
    luz = document.createElement("canvas");
    luz.width = w;
    luz.height = h;
    const gl = luz.getContext("2d");
    gl.fillStyle = "#000";
    gl.fillRect(0, 0, w, h);
    const vert = gl.createLinearGradient(0, pad, 0, h - pad);
    vert.addColorStop(0, "#ffffff");
    vert.addColorStop(1, "#6e6e6e");
    desenhar(gl, vert);
    gl.globalCompositeOperation = "source-atop";
    const reflexo = gl.createLinearGradient(0, 0, w, h);
    reflexo.addColorStop(0.0, "rgba(0,0,0,0)");
    reflexo.addColorStop(0.42, "rgba(0,0,0,0)");
    reflexo.addColorStop(0.5, "rgba(255,255,255,0.55)");
    reflexo.addColorStop(0.58, "rgba(0,0,0,0)");
    gl.fillStyle = reflexo;
    gl.fillRect(0, 0, w, h);
    return o;
  }

  // espera a fonte chegar antes de desenhar, senão a palavra sai na fonte reserva
  const fonteCarregada =
    document.fonts && document.fonts.load ? document.fonts.load(fonte, linhas.join("")).catch(() => {}) : Promise.resolve();

  const o = {
    tipo: "texto",
    texto,
    largura: 1,
    altura: 1,
    pronta: fonteCarregada.then(montar),
    amostrar(c, r) {
      const rgba = reduzir(cor, w, h, c, r);
      const l = reduzir(luz, w, h, c, r);
      const brilho = new Uint8Array(c * r);
      for (let i = 0; i < brilho.length; i++) brilho[i] = l[i * 4];
      return { rgba, luz: brilho };
    },
  };
  return o;
}

// ------------------------------------------------------------------
// Fogo: cada célula vira a média das de baixo menos um resfriamento que sobe junto
// (um mapa de ruído suave), o que forma línguas de fogo. O dedo/mouse vira brasa.
// ------------------------------------------------------------------
export function origemFogo({ cores = ["#000000", "#3a0805", "#a3200b", "#e3550f", "#f4a332", "#f8e27c", "#ffffff"], altura = 0.68 } = {}) {
  // paleta: calor 0..255 -> cor
  const pal = new Uint8Array(256 * 3);
  const paradas = cores.map((h) => {
    const n = parseInt(h.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  });
  for (let i = 0; i < 256; i++) {
    const t = (i / 255) * (paradas.length - 1);
    const j = Math.min(paradas.length - 2, Math.floor(t));
    const u = t - j;
    for (let k = 0; k < 3; k++) pal[i * 3 + k] = Math.round(paradas[j][k] + (paradas[j + 1][k] - paradas[j][k]) * u);
  }

  let calor = null;
  let novo = null;
  let frio = null; // mapa de resfriamento (ruído suave), rola pra cima
  let base = null;
  let rgba = null;
  let luz = null;
  let c0 = 0;
  let r0 = 0;
  let R = 0; // linhas da simulação: as da tela mais 3 escondidas embaixo (onde ficam as brasas)
  let rolar = 0;
  let acumulado = 0;
  const passo = 1000 / 40;

  function ruidoSuave(c, r) {
    let m = new Float32Array(c * r);
    for (let i = 0; i < m.length; i++) m[i] = Math.random();
    // borra algumas vezes pra virar manchas
    for (let vez = 0; vez < 4; vez++) {
      const b = new Float32Array(c * r);
      for (let y = 0; y < r; y++) {
        for (let x = 0; x < c; x++) {
          const xe = (x - 1 + c) % c;
          const xd = (x + 1) % c;
          const yc = ((y - 1 + r) % r) * c;
          const yb = ((y + 1) % r) * c;
          b[y * c + x] = (m[y * c + x] * 2 + m[y * c + xe] + m[y * c + xd] + m[yc + x] + m[yb + x]) / 6;
        }
      }
      m = b;
    }
    // normaliza pra 0..1
    let lo = 1;
    let hi = 0;
    for (const v of m) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    for (let i = 0; i < m.length; i++) m[i] = (m[i] - lo) / (hi - lo || 1);
    return m;
  }

  function preparar(c, r) {
    c0 = c;
    r0 = r;
    R = r + 3;
    calor = new Float32Array(c * R);
    novo = new Float32Array(c * R);
    frio = ruidoSuave(c, R);
    base = new Float32Array(c);
    rgba = new Uint8ClampedArray(c * r * 4);
    luz = new Uint8Array(c * r);
    // já começa aceso
    for (let i = 0; i < R * 1.5; i++) simular();
  }

  function simular() {
    const c = c0;
    const r = R;
    // a base: brasas que acendem e apagam devagar, fora da tela
    for (let x = 0; x < c; x++) {
      if (Math.random() < 0.08) base[x] = Math.random() < 0.65 ? 255 : 60;
    }
    for (let x = 0; x < c; x++) {
      const v = (base[x > 0 ? x - 1 : x] + base[x] * 2 + base[x < c - 1 ? x + 1 : x]) * 0.25;
      calor[(r - 1) * c + x] = v;
      calor[(r - 2) * c + x] = v * 0.9 + calor[(r - 2) * c + x] * 0.1;
    }
    // resfriamento médio pra chama chegar em ~altura da tela
    const esfria = 255 / (altura * r0);
    rolar = (rolar + 1) % r;
    for (let y = 0; y < r - 2; y++) {
      const fy = ((y + rolar) % r) * c;
      for (let x = 0; x < c; x++) {
        const xe = x > 0 ? x - 1 : x;
        const xd = x < c - 1 ? x + 1 : x;
        const abaixo = (y + 1) * c;
        const v = (calor[abaixo + xe] + calor[abaixo + x] + calor[abaixo + xd] + calor[(y + 2) * c + x]) * 0.25;
        const h = v - esfria * (0.2 + frio[fy + x] * 1.6);
        novo[y * c + x] = h > 0 ? h : 0;
      }
    }
    for (let i = 0; i < (r - 2) * c; i++) calor[i] = novo[i];
  }

  return {
    tipo: "fogo",
    dinamica: true,
    largura: 1,
    altura: 1,
    pronta: Promise.resolve(),
    amostrar(c, r, info) {
      if (!calor || c !== c0 || r !== r0) preparar(c, r);
      acumulado += info && info.dt ? info.dt : 0;
      let n = 0;
      while (acumulado >= passo && n < 4) {
        simular();
        acumulado -= passo;
        n++;
      }
      if (n === 4) acumulado = 0;

      // o dedo vira uma brasa
      const pt = info && info.ponteiro;
      if (pt && pt.ativo) {
        const raio = Math.max(2, pt.raio * 0.35);
        const x0 = Math.max(0, Math.floor(pt.col - raio));
        const x1 = Math.min(c - 1, Math.ceil(pt.col + raio));
        const y0 = Math.max(0, Math.floor(pt.row - raio));
        const y1 = Math.min(r - 1, Math.ceil(pt.row + raio));
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const d = Math.hypot(x - pt.col, y - pt.row) / raio;
            if (d >= 1) continue;
            const h = 255 * (1 - d * d * 0.5);
            const i = y * c + x;
            if (calor[i] < h) calor[i] = h;
          }
        }
      }

      for (let i = 0; i < c * r; i++) {
        const h = calor[i] > 255 ? 255 : calor[i] | 0;
        rgba[i * 4] = pal[h * 3];
        rgba[i * 4 + 1] = pal[h * 3 + 1];
        rgba[i * 4 + 2] = pal[h * 3 + 2];
        rgba[i * 4 + 3] = 255;
        luz[i] = h;
      }
      return { rgba, luz };
    },
  };
}
