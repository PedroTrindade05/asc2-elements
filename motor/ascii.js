// asc2 elements: o motor
//
// Pega uma origem (foto, texto, simulação) e desenha ela com letras ASCII coloridas, via WebGL.
// As letras fogem do dedo ou do mouse e voltam pro lugar. Tem entrada animada, zoom e brilhos.
//
//   import { criarAscii } from "./motor/ascii.js";
//   import { origemImagem } from "./motor/origens.js";
//   const peca = criarAscii({ palco: document.querySelector("#palco"), origem: origemImagem("foto.jpg") });
//
// O palco é o elemento que recebe os canvas (precisa ter tamanho). Tudo que dá pra ajustar está em PADRAO.

export const PADRAO = {
  chars: ".-=+*#%@", // da mais escura pra mais clara
  curvaLetras: 0.6, // < 1 usa letras mais cheias nos tons médios
  limiar: 20, // pixels mais escuros que isso viram fundo
  contraste: 1,
  tinta: "original", // "original" usa a cor da origem; ou "rosa", "verde", "ciano", "mono", ou 3 cores ["#000", "#f0f", "#fff"]
  letra: 'ui-monospace, Menlo, Consolas, "Courier New", monospace',
  pesoLetra: "bold",
  escalaFonte: 1.35, // tamanho da letra em relação à célula
  larguraLetra: 1.7, // estica a letra na horizontal (os "tijolinhos" de luz)
  fundo: "#000000",
  corCalor: "#ffc7e6", // cor da letra enquanto voa na entrada

  // "objeto": a origem ocupa parte do palco, centralizada. "tela": cobre o palco todo.
  encaixe: "objeto",
  ocupar: { emPe: [0.92, 0.6], deitado: [0.8, 0.78] }, // fração do palco (largura, altura)
  subir: 0.03, // no celular em pé, sobe um pouquinho
  celula: { min: 3, max: 6, divisor: 150, minPx: 5 }, // px CSS: largura desenhada / divisor, entre min e max
  celulaTela: { celular: 6, computador: 7 }, // px CSS no encaixe "tela"

  seguir: 0.16, // quanto a letra anda até o destino por quadro (a 60 fps)
  empurrar: true,
  mouse: { raio: 110, empurrao: 8 },
  toque: { raio: 80, empurrao: 14 },

  brilhos: 34,
  formaBrilho: "misto", // "misto" (corações e pontinhos) ou "ponto"
  coresBrilho: ["#ff4fa3", "#ff7ac6", "#ff3d7f", "#7df9ff", "#9be7ff", "#c9a7ff", "#ffffff"],

  entrada: "vortice", // "vortice", "original", "decodificar" ou "nenhuma"
  aparecer: 550, // original: ms pra cada letra ficar nítida
  atrasoMax: 850, // original: atraso aleatório máximo de cada letra
  vortice: {
    espalhar: 700, // a peça se monta do centro pra fora nesse tempo (ms)
    voo: 950, // quanto cada letra leva pra chegar (ms)
    giro: 2.6, // quanto a espiral gira (radianos)
    onda: 950, // duração da onda de luz no final (ms)
    coracoes: 46, // coraçõezinhos que estouram no final
    recuo: 1.12, // a câmera começa um pouco mais perto e recua no final
    rastro: 0.075, // atraso (em fração do voo) da cópia de trás do rastro
    rastroForca: [0.5, 0.22], // opacidade da cópia do meio e da de trás
  },
  decodificar: { espalhar: 900, dur: 480 }, // de cima pra baixo, com as letras sorteando até travar

  zoom: true,
  zoomMax: 6,
  zoomDuploToque: 2.5,
  teclado: true, // + - 0 dão zoom, R repete a entrada
  rolagem: false, // true quando o palco está no meio de uma página: arrastar na vertical rola a página

  respeitarMovimento: true, // com "reduzir movimento" ligado no aparelho, a entrada vira um fade simples
  assinatura: "", // texto pequeno embaixo da peça
  aoFinal: null, // chamado quando a entrada termina
};

const TINTAS = {
  rosa: ["#000000", "#ff3d7f", "#ffd6ea"],
  verde: ["#000000", "#12c46a", "#d6ffe5"],
  ciano: ["#000000", "#22b4ff", "#e2f7ff"],
  mono: ["#000000", "#9a9a9a", "#ffffff"],
};

const CSS = `
.ascii-arte,.ascii-fx{position:absolute;left:0;top:0;width:100%;height:100%;display:block}
.ascii-arte{touch-action:none;-webkit-tap-highlight-color:transparent}
.ascii-arte.rola{touch-action:pan-y}
.ascii-fx{pointer-events:none}
.ascii-assinatura{position:absolute;left:0;right:0;text-align:center;font:500 9px/1 ui-monospace,Menlo,Consolas,"Courier New",monospace;letter-spacing:.6em;text-indent:.6em;text-transform:uppercase;color:#4d4d4d;opacity:0;transition:opacity .9s ease;pointer-events:none}
.ascii-aviso{position:absolute;inset:0;display:grid;place-items:center;padding:24px;color:#8a8a8a;font:14px/1.5 ui-monospace,Menlo,Consolas,monospace;text-align:center}
.ascii-aviso[hidden]{display:none}
`;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function hexRgb(hex) {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/./g, "$&$&") : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mesclar(base, extra) {
  const out = { ...base };
  for (const k in extra) {
    const v = extra[k];
    const b = base[k];
    const objeto = (x) => x && typeof x === "object" && !Array.isArray(x) && typeof x !== "function";
    out[k] = objeto(v) && objeto(b) ? { ...b, ...v } : v;
  }
  return out;
}

// gradiente de 3 cores em 256 tons (r, g, b, r, g, b...)
function montarTinta(tinta) {
  const paradas = Array.isArray(tinta) ? tinta : TINTAS[tinta];
  if (!paradas) return null;
  const [a, b, c] = paradas.map(hexRgb);
  const lut = new Uint8Array(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    const [p, q, u] = t < 0.5 ? [a, b, t * 2] : [b, c, (t - 0.5) * 2];
    for (let k = 0; k < 3; k++) lut[i * 3 + k] = Math.round(p[k] + (q[k] - p[k]) * u);
  }
  return lut;
}

let cssPronto = false;
function injetarCss() {
  if (cssPronto) return;
  cssPronto = true;
  const s = document.createElement("style");
  s.textContent = CSS;
  document.head.appendChild(s);
}

// Reduz uma imagem pra grade (uma amostra por célula), em etapas de metade pra não serrilhar
export function reduzir(fonte, sw, sh, c, r) {
  let src = fonte;
  while (sw / 2 >= c && sh / 2 >= r) {
    const tmp = document.createElement("canvas");
    tmp.width = Math.round(sw / 2);
    tmp.height = Math.round(sh / 2);
    const tctx = tmp.getContext("2d");
    tctx.imageSmoothingQuality = "high";
    tctx.drawImage(src, 0, 0, tmp.width, tmp.height);
    src = tmp;
    sw = tmp.width;
    sh = tmp.height;
  }
  const out = document.createElement("canvas");
  out.width = c;
  out.height = r;
  const octx = out.getContext("2d", { willReadFrequently: true });
  octx.imageSmoothingQuality = "high";
  octx.drawImage(src, 0, 0, c, r);
  return octx.getImageData(0, 0, c, r).data;
}

function calmo(cfg) {
  const reduzir = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (cfg.respeitarMovimento && reduzir && (cfg.entrada === "vortice" || cfg.entrada === "decodificar")) {
    return { ...cfg, entrada: "original", vortice: { ...cfg.vortice, coracoes: 0 } };
  }
  return cfg;
}

export function criarAscii({ palco, origem, config = {} }) {
  injetarCss();
  let cfg = calmo(mesclar(PADRAO, config));
  if (getComputedStyle(palco).position === "static") palco.style.position = "relative";

  const arte = document.createElement("canvas");
  arte.className = "ascii-arte" + (cfg.rolagem ? " rola" : "");
  const fx = document.createElement("canvas");
  fx.className = "ascii-fx";
  const assinatura = document.createElement("div");
  assinatura.className = "ascii-assinatura";
  const aviso = document.createElement("div");
  aviso.className = "ascii-aviso";
  aviso.hidden = true;
  palco.append(arte, fx, assinatura, aviso);
  const fxCtx = fx.getContext("2d");

  // Tudo no canvas é medido em pixels do aparelho (CSS x devicePixelRatio).
  // "Mundo" é a posição sem zoom; na tela: tela = mundo * cam.z + cam.t
  let dpr = 1;
  let W = 0;
  let H = 0;
  let cell = 6;
  let cellZ = 6; // tamanho da célula na tela com o zoom atual
  let cols = 0;
  let rows = 0;
  let ox = 0;
  let oy = 0;
  let particles = [];
  let grade = null; // célula da grade -> índice da partícula (-1 = fundo)
  let cores = new Uint8Array(0); // rgba por partícula, já no formato da GPU
  let dinamica = false; // origem que muda a cada quadro (o fogo, por exemplo)
  let bounds = { x: 0, y: 0, w: 0, h: 0 };
  let startTime = 0;
  let lastNow = 0;
  let introDone = false;
  let redesenhar = true;
  let ultimoTamanho = "";
  let quadro = 0;
  let moving = []; // letras fora do lugar
  let proxMoving = [];
  const candidatos = [];
  let sparkles = [];
  let sparkleSprites = [];
  let pronto = false;
  let destruido = false;

  const cam = { z: 1, tx: 0, ty: 0 };
  let raioMax = 1; // distância do centro até a letra mais longe
  let onda = null; // onda de luz do final da entrada
  let rastros = false; // durante o voo do vórtice, cada letra deixa um rastro
  // rastro já no formato da GPU: 2 cópias × n letras × (x, y, alpha, letra, calor)
  let fantasmas = new Float32Array(0);
  const ondaU = { cx: 0, cy: 0, r: -1e6, l: 1, f: 0 };
  let camAlvo = null; // animação do toque duplo
  let zoomMax = cfg.zoomMax;

  // dedo/mouse em pixels de tela, e convertido pro mundo a cada quadro
  const ponteiro = { sx: 0, sy: 0, ativo: false, raio: 0, empurrao: 0 };
  const mouse = { x: -9999, y: -9999, radius: 0, push: 0, active: false };
  const infoOrigem = { dt: 16.667, ponteiro: { ativo: false, col: 0, row: 0, raio: 0 } };

  // tabelas: contraste, letra por brilho, cor por brilho
  const lutC = new Uint8Array(256);
  const lutGi = new Int16Array(256);
  let lutTinta = null;
  let corFundo = [0, 0, 0];
  let corCalor = [1, 0.78, 0.9];

  function prepararTabelas() {
    const c = cfg.contraste;
    for (let v = 0; v < 256; v++) lutC[v] = clamp(Math.round((v - 128) * c + 128), 0, 255);
    for (let l = 0; l < 256; l++) lutGi[l] = l < cfg.limiar ? -1 : letraDe(l);
    lutTinta = montarTinta(cfg.tinta);
    corFundo = hexRgb(cfg.fundo).map((v) => v / 255);
    corCalor = hexRgb(cfg.corCalor).map((v) => v / 255);
  }

  function letraDe(lum) {
    const th = cfg.limiar;
    const n = cfg.chars.length;
    const t = Math.pow((lum - th) / (255 - th), cfg.curvaLetras);
    return Math.min(n - 1, Math.round(t * (n - 1)));
  }

  // Desenha as letras no tamanho exato da tela; o WebGL usa só a cobertura e pinta com a cor de cada partícula.
  // O tom médio (e não branco) é porque o navegador suaviza a borda da letra conforme a cor dela.
  function desenharGlifos(cz) {
    const chars = cfg.chars;
    const pad = Math.ceil(cz * 0.25);
    const slot = cz + pad * 2;
    const c = document.createElement("canvas");
    c.width = chars.length * slot;
    c.height = slot;
    const g = c.getContext("2d");
    g.font = `${cfg.pesoLetra} ${Math.round(cz * cfg.escalaFonte)}px ${cfg.letra}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = "rgb(160, 132, 130)";
    for (let i = 0; i < chars.length; i++) {
      g.setTransform(cfg.larguraLetra, 0, 0, 1, i * slot + pad + cz / 2, pad + cz / 2);
      g.fillText(chars[i], 0, 0);
    }
    return { canvas: c, pad, slot };
  }

  // Versão colorida, uma letra por partícula (usada só no modo Canvas 2D)
  function atlasColorido() {
    const pad = Math.ceil(cell * 0.25);
    const slot = cell + pad * 2;
    const porLinha = Math.max(1, Math.floor(4096 / slot));
    const a = document.createElement("canvas");
    a.width = Math.max(1, Math.min(particles.length, porLinha) * slot);
    a.height = Math.max(1, Math.ceil(particles.length / porLinha) * slot);
    const actx = a.getContext("2d");
    actx.font = `${cfg.pesoLetra} ${Math.round(cell * cfg.escalaFonte)}px ${cfg.letra}`;
    actx.textAlign = "center";
    actx.textBaseline = "middle";
    for (let n = 0; n < particles.length; n++) {
      const p = particles[n];
      p.sx = (n % porLinha) * slot + pad;
      p.sy = Math.floor(n / porLinha) * slot + pad;
      actx.fillStyle = `rgb(${cores[n * 4]}, ${cores[n * 4 + 1]}, ${cores[n * 4 + 2]})`;
      actx.setTransform(cfg.larguraLetra, 0, 0, 1, p.sx + cell / 2, p.sy + cell / 2);
      actx.fillText(cfg.chars[p.gi], 0, 0);
    }
    actx.setTransform(1, 0, 0, 1, 0, 0);
    return a;
  }

  // ------------------------------------------------------------------
  // Quem pinta as letras: WebGL (uma chamada pra todas) ou Canvas 2D se não tiver WebGL
  // ------------------------------------------------------------------
  function criarPintorGL(canvas) {
    const gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      powerPreference: "high-performance",
    });
    if (!gl) return null;

    const vs = `
      attribute vec2 aPos;
      attribute float aAlpha;
      attribute float aGlifo;
      attribute float aCalor;
      attribute vec4 aCor;
      uniform vec2 uTela;
      uniform float uZoom;
      uniform vec2 uDesloc;
      uniform float uCellZ;
      uniform float uMeio;
      uniform float uSlot;
      uniform float uPad;
      uniform vec3 uCorCalor;
      uniform vec3 uOnda;       // centro x, centro y, raio (mundo)
      uniform vec2 uOndaParam;  // largura, força
      varying vec2 vOrig;
      varying vec3 vCor;
      varying float vAlpha;
      void main() {
        vec2 canto = floor(aPos * uZoom + uDesloc + 0.5);
        vec2 clip = (canto + uCellZ * 0.5) / uTela * 2.0 - 1.0;
        gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
        gl_PointSize = aAlpha > 0.0 ? uCellZ : 0.0;
        vOrig = vec2(aGlifo * uSlot + uPad, uPad);
        // letra em voo: mais clara e mais forte
        vec3 cor = mix(aCor.rgb, uCorCalor, aCalor * 0.75) * (1.0 + aCalor * 0.6);
        // onda de luz passando
        float d = distance(aPos + uMeio, uOnda.xy);
        float x = (d - uOnda.z) / uOndaParam.x;
        float onda = uOndaParam.y * exp(-x * x);
        cor = mix(cor, vec3(1.0, 0.92, 0.97), onda * 0.4) * (1.0 + onda);
        vCor = cor;
        vAlpha = aAlpha;
      }`;
    const fs = `
      #ifdef GL_FRAGMENT_PRECISION_HIGH
      precision highp float;
      #else
      precision mediump float;
      #endif
      uniform sampler2D uGlifos;
      uniform vec2 uGlifosTam;
      uniform float uCellZ;
      varying vec2 vOrig;
      varying vec3 vCor;
      varying float vAlpha;
      void main() {
        vec4 g = texture2D(uGlifos, (vOrig + gl_PointCoord * uCellZ) / uGlifosTam);
        gl_FragColor = vec4(vCor * g.a, g.a) * vAlpha;
      }`;

    function shader(tipo, fonte) {
      const s = gl.createShader(tipo);
      gl.shaderSource(s, fonte);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    }

    let prog;
    try {
      prog = gl.createProgram();
      gl.attachShader(prog, shader(gl.VERTEX_SHADER, vs));
      gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    } catch (err) {
      console.warn("WebGL falhou, usando Canvas 2D:", err);
      return null;
    }
    gl.useProgram(prog);

    const u = (nome) => gl.getUniformLocation(prog, nome);
    const loc = {
      pos: gl.getAttribLocation(prog, "aPos"),
      alpha: gl.getAttribLocation(prog, "aAlpha"),
      glifo: gl.getAttribLocation(prog, "aGlifo"),
      calor: gl.getAttribLocation(prog, "aCalor"),
      cor: gl.getAttribLocation(prog, "aCor"),
      tela: u("uTela"),
      zoom: u("uZoom"),
      desloc: u("uDesloc"),
      cellZ: u("uCellZ"),
      meio: u("uMeio"),
      corCalor: u("uCorCalor"),
      onda: u("uOnda"),
      ondaParam: u("uOndaParam"),
      slot: u("uSlot"),
      pad: u("uPad"),
      glifosTam: u("uGlifosTam"),
    };
    const bufDin = gl.createBuffer();
    const bufRastro = gl.createBuffer();
    const bufCor = gl.createBuffer();
    const tex = gl.createTexture();
    let dados = new Float32Array(0);
    let n = 0;
    const faixa = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE);

    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    function apontarDin(buf, base) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.vertexAttribPointer(loc.pos, 2, gl.FLOAT, false, 20, base);
      gl.vertexAttribPointer(loc.alpha, 1, gl.FLOAT, false, 20, base + 8);
      gl.vertexAttribPointer(loc.glifo, 1, gl.FLOAT, false, 20, base + 12);
      gl.vertexAttribPointer(loc.calor, 1, gl.FLOAT, false, 20, base + 16);
    }

    return {
      tipo: "webgl",
      maxPonto: faixa ? faixa[1] : 64,
      perdido: () => gl.isContextLost(),
      preparar() {
        n = particles.length;
        gl.viewport(0, 0, W, H);
        gl.uniform2f(loc.tela, W, H);
        gl.uniform1f(loc.meio, cell / 2);
        gl.uniform3f(loc.corCalor, corCalor[0], corCalor[1], corCalor[2]);
        gl.clearColor(corFundo[0], corFundo[1], corFundo[2], 1);

        // cor de cada letra: rgba em bytes (a mesma pro rastro)
        gl.bindBuffer(gl.ARRAY_BUFFER, bufCor);
        gl.bufferData(gl.ARRAY_BUFFER, cores, dinamica ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
        gl.enableVertexAttribArray(loc.cor);
        gl.vertexAttribPointer(loc.cor, 4, gl.UNSIGNED_BYTE, true, 0, 0);

        // por partícula, a cada quadro: x, y, alpha, letra visível, calor
        dados = new Float32Array(n * 5);
        gl.bindBuffer(gl.ARRAY_BUFFER, bufDin);
        gl.bufferData(gl.ARRAY_BUFFER, dados.byteLength, gl.DYNAMIC_DRAW);
        // rastro: duas cópias por partícula
        gl.bindBuffer(gl.ARRAY_BUFFER, bufRastro);
        gl.bufferData(gl.ARRAY_BUFFER, n * 5 * 2 * 4, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(loc.pos);
        gl.enableVertexAttribArray(loc.alpha);
        gl.enableVertexAttribArray(loc.glifo);
        gl.enableVertexAttribArray(loc.calor);
      },
      cores() {
        gl.bindBuffer(gl.ARRAY_BUFFER, bufCor);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, cores);
      },
      glifos(cz) {
        const gli = desenharGlifos(cz);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, gli.canvas);
        gl.uniform1f(loc.cellZ, cz);
        gl.uniform1f(loc.slot, gli.slot);
        gl.uniform1f(loc.pad, gli.pad);
        gl.uniform2f(loc.glifosTam, gli.canvas.width, gli.canvas.height);
      },
      desenhar() {
        for (let i = 0, j = 0; i < n; i++, j += 5) {
          const p = particles[i];
          dados[j] = p.x;
          dados[j + 1] = p.y;
          dados[j + 2] = p.a * p.vis;
          dados[j + 3] = p.gv;
          dados[j + 4] = p.calor;
        }
        gl.uniform3f(loc.onda, ondaU.cx, ondaU.cy, ondaU.r);
        gl.uniform2f(loc.ondaParam, ondaU.l, ondaU.f);
        gl.uniform1f(loc.zoom, cam.z);
        gl.uniform2f(loc.desloc, cam.tx, cam.ty);
        gl.clear(gl.COLOR_BUFFER_BIT);

        // o rastro já vem pronto da entrada; a cor continua apontando pro começo do buffer de cores
        if (rastros) {
          gl.bindBuffer(gl.ARRAY_BUFFER, bufRastro);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, fantasmas);
          for (let c = 0; c < 2; c++) {
            apontarDin(bufRastro, c * n * 20);
            gl.drawArrays(gl.POINTS, 0, n);
          }
        }

        gl.bindBuffer(gl.ARRAY_BUFFER, bufDin);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, dados);
        apontarDin(bufDin, 0);
        gl.drawArrays(gl.POINTS, 0, n);
      },
    };
  }

  function criarPintor2D(canvas) {
    const ctx = canvas.getContext("2d");
    let atlas = null;
    return {
      tipo: "2d",
      maxPonto: Infinity,
      perdido: () => false,
      preparar() {
        atlas = atlasColorido();
      },
      cores() {},
      glifos() {},
      desenhar() {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = cfg.fundo;
        ctx.fillRect(0, 0, W, H);
        ctx.setTransform(cam.z, 0, 0, cam.z, cam.tx, cam.ty);
        ctx.imageSmoothingEnabled = cam.z !== 1;
        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          if (p.a <= 0) continue;
          ctx.globalAlpha = p.a;
          ctx.drawImage(atlas, p.sx, p.sy, cell, cell, Math.round(p.x), Math.round(p.y), cell, cell);
        }
        ctx.globalAlpha = 1;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      },
    };
  }

  let pintor = criarPintorGL(arte) || criarPintor2D(arte);

  arte.addEventListener("webglcontextlost", (e) => e.preventDefault());
  arte.addEventListener("webglcontextrestored", () => {
    pintor = criarPintorGL(arte) || pintor;
    if (pronto) build(introDone);
  });

  function mostrarAviso(texto) {
    aviso.textContent = texto;
    aviso.hidden = !texto;
  }

  // ------------------------------------------------------------------
  // Montagem
  // ------------------------------------------------------------------
  function medir() {
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    const vw = palco.clientWidth;
    const vh = palco.clientHeight;
    ultimoTamanho = `${vw}x${vh}@${dpr}`;
    W = Math.max(1, Math.round(vw * dpr));
    H = Math.max(1, Math.round(vh * dpr));
    arte.width = fx.width = W;
    arte.height = fx.height = H;

    if (cfg.encaixe === "tela") {
      const celular = Math.min(vw, vh) < 600;
      const css = celular ? cfg.celulaTela.celular : cfg.celulaTela.computador;
      cell = Math.max(4, Math.round(css * dpr));
      cols = Math.ceil(W / cell);
      rows = Math.ceil(H / cell);
      ox = Math.floor((W - cols * cell) / 2);
      oy = Math.floor((H - rows * cell) / 2);
    } else {
      // no celular em pé a peça ocupa quase a largura toda
      const emPe = vh >= vw;
      const [fw, fh] = emPe ? cfg.ocupar.emPe : cfg.ocupar.deitado;
      const fit = Math.min((vw * fw) / origem.largura, (vh * fh) / origem.altura);
      const drawW = origem.largura * fit;
      const c = cfg.celula;
      const cellCss = Math.min(c.max, Math.max(c.min, drawW / c.divisor));
      cell = Math.max(c.minPx, Math.round(cellCss * dpr));
      cols = Math.max(1, Math.floor((drawW * dpr) / cell));
      rows = Math.max(1, Math.round((cols * origem.altura) / origem.largura));
      ox = Math.round((W - cols * cell) / 2);
      oy = Math.round((H - rows * cell) / 2 - (emPe ? H * cfg.subir : 0));
    }
    bounds = { x: ox, y: oy, w: cols * cell, h: rows * cell };
  }

  function novaParticula(col, row, gi) {
    const baseX = ox + col * cell;
    const baseY = oy + row * cell;
    return {
      gi, gv: gi, col, row, baseX, baseY,
      x: baseX, y: baseY, a: 0, vis: 1, calor: 0,
      delay: 0, progress: 0, dur: 0, pousou: false,
      ang: 0, rad: 0, r0: 0, giro: 0, seed: 0,
      sx: 0, sy: 0, mark: 0,
    };
  }

  function build(semEntrada) {
    if (destruido) return;
    medir();
    prepararTabelas();
    dinamica = !!origem.dinamica;
    infoOrigem.dt = 0;

    let amostra;
    try {
      amostra = origem.amostrar(cols, rows, infoOrigem);
    } catch (err) {
      console.warn(err);
      mostrarAviso(
        location.protocol === "file:"
          ? "Abra por um servidor (Live Server, por exemplo): o navegador não deixa ler a imagem direto do arquivo."
          : "Não deu pra ler essa imagem."
      );
      particles = [];
      return;
    }
    if (dinamica && pintor.tipo !== "webgl") {
      mostrarAviso("Essa peça precisa de WebGL, e esse navegador não tem.");
      particles = [];
      return;
    }
    mostrarAviso("");

    const rgba = amostra && amostra.rgba ? amostra.rgba : amostra;
    const luz = amostra && amostra.luz ? amostra.luz : null;
    particles = [];
    grade = new Int32Array(cols * rows).fill(-1);
    const rgb = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const i = row * cols + col;
        const k = i * 4;
        let r = rgba ? lutC[rgba[k]] : 0;
        let g = rgba ? lutC[rgba[k + 1]] : 0;
        let b = rgba ? lutC[rgba[k + 2]] : 0;
        const lum = luz ? lutC[luz[i]] : rgba ? (0.2126 * r + 0.7152 * g + 0.0722 * b) * (rgba[k + 3] / 255) : 0;
        const visivel = lum >= cfg.limiar;
        if (!visivel && !dinamica) continue;
        const p = novaParticula(col, row, visivel ? letraDe(lum) : 0);
        if (dinamica) p.vis = visivel ? 1 : 0;
        if (lutTinta) {
          const t = Math.min(255, Math.round(lum)) * 3;
          r = lutTinta[t];
          g = lutTinta[t + 1];
          b = lutTinta[t + 2];
        }
        grade[i] = particles.length;
        particles.push(p);
        rgb.push(r, g, b);
      }
    }
    cores = new Uint8Array(particles.length * 4);
    for (let n = 0; n < particles.length; n++) {
      cores[n * 4] = rgb[n * 3];
      cores[n * 4 + 1] = rgb[n * 3 + 1];
      cores[n * 4 + 2] = rgb[n * 3 + 2];
      cores[n * 4 + 3] = 255;
    }

    cam.z = 1;
    cam.tx = 0;
    cam.ty = 0;
    camAlvo = null;
    zoomMax = Math.max(1, Math.min(cfg.zoomMax, pintor.maxPonto / cell));
    cellZ = cell;
    pintor.preparar();
    pintor.glifos(cellZ);
    montarBrilhos();

    ponteiro.ativo = false;
    assinatura.textContent = cfg.assinatura;
    assinatura.style.top = `${(oy + rows * cell) / dpr + 16}px`;

    if (semEntrada || cfg.entrada === "nenhuma" || !particles.length) {
      // girou a tela ou mudou o tamanho: mostra a peça pronta, sem repetir a entrada
      for (const p of particles) {
        p.a = 1;
        p.progress = 1;
        p.calor = 0;
        p.gv = p.gi;
        p.pousou = true;
      }
      moving = [];
      onda = null;
      ondaU.f = 0;
      introDone = true;
      rastros = false;
      redesenhar = true;
      assinatura.style.opacity = cfg.assinatura ? "1" : "0";
      if (!semEntrada && cfg.aoFinal) cfg.aoFinal();
    } else {
      replay();
    }
    pronto = true;
    agendar();
  }

  // Recomeça a entrada
  function replay() {
    if (!particles.length) return;
    const half = cell / 2;
    const cx = ox + bounds.w / 2;
    const cy = oy + bounds.h / 2;
    raioMax = 1;
    for (const p of particles) {
      const bx = p.baseX + half - cx;
      const by = p.baseY + half - cy;
      p.ang = Math.atan2(by, bx);
      p.rad = Math.hypot(bx, by);
      if (p.rad > raioMax) raioMax = p.rad;
    }

    const modo = cfg.entrada;
    const v = cfg.vortice;
    const d = cfg.decodificar;
    const longe = Math.hypot(W, H) * 0.55;
    for (const p of particles) {
      p.a = 0;
      p.calor = 0;
      p.gv = p.gi;
      p.progress = 0;
      p.pousou = false;
      p.seed = Math.random() * 1000;
      if (modo === "vortice") {
        // do centro pra fora, cada letra vem de longe girando em espiral
        p.delay = (p.rad / raioMax) * v.espalhar + Math.random() * 250;
        p.dur = v.voo * (0.85 + Math.random() * 0.3);
        p.r0 = longe * (0.9 + Math.random() * 0.2) + p.rad * 0.5;
        p.giro = v.giro * (0.92 + Math.random() * 0.16);
        p.x = cx + Math.cos(p.ang + p.giro) * p.r0 - half;
        p.y = cy + Math.sin(p.ang + p.giro) * p.r0 - half;
      } else if (modo === "decodificar") {
        // de cima pra baixo, cada letra sorteia até travar na certa
        p.delay = (p.row / Math.max(1, rows - 1)) * d.espalhar + Math.random() * 180;
        p.dur = d.dur * (0.8 + Math.random() * 0.4);
        p.x = p.baseX;
        p.y = p.baseY;
      } else {
        // original do vídeo: cada letra nasce perto do lugar e fica nítida em 0,55 s
        const jitter = cell * 2.5;
        p.x = p.baseX + (Math.random() * 2 - 1) * jitter;
        p.y = p.baseY + (Math.random() * 2 - 1) * jitter;
        p.delay = Math.random() * cfg.atrasoMax;
        p.dur = cfg.aparecer;
      }
    }

    moving = [];
    onda = null;
    ondaU.f = 0;
    rastros = modo === "vortice";
    if (fantasmas.length !== particles.length * 10) fantasmas = new Float32Array(particles.length * 10);
    else fantasmas.fill(0);
    introDone = false;
    redesenhar = true;
    assinatura.style.opacity = "0";
    startTime = performance.now();

    if (modo === "vortice" && v.recuo > 1) {
      cam.z = 1;
      cam.tx = 0;
      cam.ty = 0;
      camAlvo = null;
      zoomEm(cx, cy, v.recuo);
    }
    agendar();
  }

  // ------------------------------------------------------------------
  // Zoom
  // ------------------------------------------------------------------
  // Segura a peça na tela: no zoom 1 ela volta pro centro, aproximado dá pra andar até a borda dela
  function limitarCam() {
    const z = cam.z;
    const f = 1 - 1 / z;
    const mx = W / 2 + (ox + bounds.w / 2 - W / 2) * f;
    const my = H / 2 + (oy + bounds.h / 2 - H / 2) * f;
    const cx = clamp((W / 2 - cam.tx) / z, mx - (bounds.w / 2) * f, mx + (bounds.w / 2) * f);
    const cy = clamp((H / 2 - cam.ty) / z, my - (bounds.h / 2) * f, my + (bounds.h / 2) * f);
    cam.tx = W / 2 - cx * z;
    cam.ty = H / 2 - cy * z;
  }

  function camMudou() {
    limitarCam();
    redesenhar = true;
    const cz = Math.max(1, Math.round(cell * cam.z));
    if (cz !== cellZ) {
      cellZ = cz;
      pintor.glifos(cellZ);
    }
    assinatura.style.opacity = cfg.assinatura && introDone && cam.z < 1.02 ? "1" : "0";
  }

  // aproxima mantendo parado o ponto (px, py) da tela
  function zoomEm(px, py, z) {
    z = clamp(z, 1, zoomMax);
    const wx = (px - cam.tx) / cam.z;
    const wy = (py - cam.ty) / cam.z;
    cam.z = z;
    cam.tx = px - wx * z;
    cam.ty = py - wy * z;
    camMudou();
  }

  function alternarZoom(px, py) {
    camAlvo = cam.z > 1.05 ? { z: 1, px, py } : { z: Math.min(zoomMax, cfg.zoomDuploToque), px, py };
    agendar();
  }

  // ------------------------------------------------------------------
  // Brilhos: coraçõezinhos e pontinhos coloridos que piscam
  // ------------------------------------------------------------------
  function spriteBrilho(cor, coracao) {
    const s = 64;
    const c = document.createElement("canvas");
    c.width = c.height = s;
    const g = c.getContext("2d");
    g.translate(s / 2, s / 2);
    g.fillStyle = cor;
    g.shadowColor = cor;
    g.shadowBlur = 12;
    g.beginPath();
    if (coracao) {
      const u = s * 0.26;
      g.arc(-u * 0.5, -u * 0.25, u * 0.55, Math.PI, 0);
      g.arc(u * 0.5, -u * 0.25, u * 0.55, Math.PI, 0);
      g.lineTo(0, u * 1.05);
      g.closePath();
    } else {
      g.arc(0, 0, s * 0.11, 0, Math.PI * 2);
    }
    g.fill();
    return c;
  }

  function novoBrilho(idadeAleatoria) {
    const life = 700 + Math.random() * 1500;
    return {
      x: bounds.x - bounds.w * 0.05 + Math.random() * bounds.w * 1.1,
      y: bounds.y - bounds.h * 0.05 + Math.random() * bounds.h * 1.1,
      life,
      age: idadeAleatoria ? Math.random() * life : 0,
      sprite: spriteAleatorio(false),
      size: cell * (1.6 + Math.random() * 1.4),
      drift: (2 + Math.random() * 5) * dpr,
    };
  }

  // coraçãozinho que estoura do centro no fim da entrada
  function novoEstouro(cx, cy) {
    const life = 900 + Math.random() * 900;
    const ang = Math.random() * Math.PI * 2;
    const dist = raioMax * (0.35 + Math.random() * 0.95);
    return {
      estouro: true,
      x0: cx,
      y0: cy,
      dx: Math.cos(ang) * dist,
      dy: Math.sin(ang) * dist,
      x: cx,
      y: cy,
      life,
      age: 0,
      sprite: spriteAleatorio(true),
      size: cell * (2.2 + Math.random() * 2),
      drift: (6 + Math.random() * 10) * dpr,
    };
  }

  // sprites alternam coração (par) e pontinho (ímpar)
  function spriteAleatorio(soCoracao) {
    const cor = Math.floor(Math.random() * (sparkleSprites.length / 2)) * 2;
    if (cfg.formaBrilho === "ponto") return cor + 1;
    if (soCoracao) return cor;
    return cor + (Math.random() < 0.5 ? 1 : 0);
  }

  function montarBrilhos() {
    sparkleSprites = [];
    for (const cor of cfg.coresBrilho) {
      sparkleSprites.push(spriteBrilho(cor, true));
      sparkleSprites.push(spriteBrilho(cor, false));
    }
    sparkles = [];
    for (let i = 0; i < cfg.brilhos; i++) sparkles.push(novoBrilho(true));
  }

  let brilhosLimpos = true;
  function renderBrilhos(dt) {
    if (!sparkles.length) {
      if (!brilhosLimpos) fxCtx.clearRect(0, 0, W, H);
      brilhosLimpos = true;
      return;
    }
    brilhosLimpos = false;
    fxCtx.clearRect(0, 0, W, H);
    const z = cam.z;
    for (let i = sparkles.length - 1; i >= 0; i--) {
      let s = sparkles[i];
      s.age += dt;
      if (s.age >= s.life) {
        if (s.estouro) {
          sparkles.splice(i, 1);
          continue;
        }
        s = sparkles[i] = novoBrilho(false);
      }
      const t = s.age / s.life;
      if (s.estouro) {
        const e = 1 - Math.pow(1 - t, 3);
        s.x = s.x0 + s.dx * e;
        s.y = s.y0 + s.dy * e;
      }
      const size = s.size * z;
      const x = s.x * z + cam.tx;
      const y = (s.y - s.drift * t) * z + cam.ty;
      if (x < -size || y < -size || x > W + size || y > H + size) continue;
      fxCtx.globalAlpha = Math.pow(Math.sin(Math.PI * t), 1.5);
      fxCtx.drawImage(sparkleSprites[s.sprite], x - size / 2, y - size / 2, size, size);
    }
    fxCtx.globalAlpha = 1;
  }

  // ------------------------------------------------------------------
  // Animação (para sozinha quando o palco sai da tela, a aba fica escondida ou alguém pausa)
  // ------------------------------------------------------------------
  let raf = 0;
  let rodando = false;
  let visivel = true;
  let pausado = false;

  function agendar() {
    if (rodando || destruido || !pronto || !visivel || pausado || document.hidden) return;
    rodando = true;
    lastNow = 0;
    raf = requestAnimationFrame(render);
  }

  function render(now) {
    if (destruido || !visivel || pausado || document.hidden) {
      rodando = false;
      return;
    }
    raf = requestAnimationFrame(render);
    if (!particles.length || pintor.perdido()) return;

    const dt = Math.min(50, lastNow ? now - lastNow : 16.667);
    lastNow = now;
    // o 0.16 por quadro vira tempo real, pra não acelerar em tela de 120 Hz
    const k = 1 - Math.pow(1 - cfg.seguir, dt / 16.667);

    if (camAlvo) {
      const kz = 1 - Math.pow(1 - (camAlvo.lento ? 0.06 : 0.2), dt / 16.667);
      const z = cam.z + (camAlvo.z - cam.z) * kz;
      if (Math.abs(camAlvo.z - z) < 0.004) {
        zoomEm(camAlvo.px, camAlvo.py, camAlvo.z);
        camAlvo = null;
      } else {
        zoomEm(camAlvo.px, camAlvo.py, z);
      }
    }

    // dedo/mouse da tela pro mundo (com zoom, o raio e o empurrão continuam do mesmo tamanho na tela)
    mouse.active = ponteiro.ativo;
    if (ponteiro.ativo) {
      mouse.x = (ponteiro.sx - cam.tx) / cam.z;
      mouse.y = (ponteiro.sy - cam.ty) / cam.z;
      mouse.radius = ponteiro.raio / cam.z;
      mouse.push = ponteiro.empurrao / cam.z;
    }

    if (dinamica) atualizarDinamica(dt);
    const mudou = introDone ? atualizarParado(k) : atualizarEntrada(now - startTime, k, now);
    atualizarOnda(now);
    // com tudo parado não redesenha nada: o canvas guarda o último quadro
    if (mudou || redesenhar) {
      pintor.desenhar();
      redesenhar = false;
    }

    renderBrilhos(dt);
  }

  // Origem que muda a cada quadro: troca letra, cor e visibilidade de cada célula
  function atualizarDinamica(dt) {
    const info = infoOrigem;
    info.dt = dt;
    const pt = info.ponteiro;
    pt.ativo = mouse.active;
    pt.col = (mouse.x - ox) / cell;
    pt.row = (mouse.y - oy) / cell;
    pt.raio = mouse.radius / cell;
    const amostra = origem.amostrar(cols, rows, info);
    if (!amostra) return;
    const rgba = amostra.rgba || amostra;
    const luz = amostra.luz || null;
    const th = cfg.limiar;
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const k = i * 4;
      let r = lutC[rgba[k]];
      let g = lutC[rgba[k + 1]];
      let b = lutC[rgba[k + 2]];
      const l = luz ? lutC[luz[i]] : ((0.2126 * r + 0.7152 * g + 0.0722 * b) * rgba[k + 3] / 255) | 0;
      // some aos poucos perto do limiar, pra não piscar
      const v = (l - th + 8) / 16;
      p.vis = v <= 0 ? 0 : v >= 1 ? 1 : v;
      const gi = lutGi[l < th ? th : l];
      p.gi = gi;
      if (p.progress >= 1) p.gv = gi;
      if (lutTinta) {
        const t = l * 3;
        r = lutTinta[t];
        g = lutTinta[t + 1];
        b = lutTinta[t + 2];
      }
      cores[k] = r;
      cores[k + 1] = g;
      cores[k + 2] = b;
    }
    pintor.cores();
    redesenhar = true;
  }

  // Empurra o destino da letra pra longe do dedo/mouse
  const dest = { x: 0, y: 0 };

  function destino(p, half) {
    let destX = p.baseX;
    let destY = p.baseY;
    if (mouse.active && cfg.empurrar) {
      const dx = mouse.x - (p.baseX + half);
      const dy = mouse.y - (p.baseY + half);
      const d2 = dx * dx + dy * dy;
      if (d2 < mouse.radius * mouse.radius) {
        const dist = Math.sqrt(d2);
        const force = (mouse.radius - dist) / mouse.radius;
        const angle = Math.atan2(dy, dx);
        destX -= Math.cos(angle) * force * mouse.push;
        destY -= Math.sin(angle) * force * mouse.push;
      }
    }
    dest.x = destX;
    dest.y = destY;
  }

  function mover(p, k) {
    p.x += (dest.x - p.x) * k;
    p.y += (dest.y - p.y) * k;
    if (Math.abs(dest.x - p.x) < 0.2) p.x = dest.x;
    if (Math.abs(dest.y - p.y) < 0.2) p.y = dest.y;
  }

  // Ponto da espiral no progresso t: o raio chega rápido e o giro termina devagar
  const ponto = { x: 0, y: 0 };
  function espiral(p, t, cx, cy, half) {
    const rr = 1 - t;
    const raio = p.rad + (p.r0 - p.rad) * rr * rr * rr;
    const ang = p.ang + p.giro * rr * rr;
    ponto.x = cx + Math.cos(ang) * raio - half;
    ponto.y = cy + Math.sin(ang) * raio - half;
  }

  // Entrada: cada letra espera o seu atraso e chega no lugar
  function atualizarEntrada(elapsed, k, now) {
    const half = cell / 2;
    const modo = cfg.entrada;
    const vortice = modo === "vortice";
    const decodificar = modo === "decodificar";
    const cx = ox + bounds.w / 2;
    const cy = oy + bounds.h / 2;
    const nGlifos = cfg.chars.length;
    const passo = (elapsed / 55) | 0;
    const atrasoLongo = cfg.vortice.rastro;
    const forcaCurta = cfg.vortice.rastroForca[0];
    const forcaLonga = cfg.vortice.rastroForca[1];
    const j2Base = particles.length * 5;
    let faltando = 0;

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (elapsed < p.delay) {
        faltando++;
        continue;
      }

      const progress = Math.min(1, (elapsed - p.delay) / p.dur);
      p.progress = progress;

      if (vortice && progress < 1) {
        // espiral: o raio chega rápido e o giro termina devagar, como uma galáxia assentando
        faltando++;
        espiral(p, progress, cx, cy, half);
        const x = ponto.x;
        const y = ponto.y;
        p.x = x;
        p.y = y;
        const rr = 1 - progress;
        const a = progress < 0.25 ? progress * 4 : 1;
        const calor = rr * rr;
        // enquanto voa a letra fica trocando; trava na certa perto de chegar
        const gv = progress < 0.82 ? (p.gi + passo + (p.seed | 0)) % nGlifos : p.gi;
        p.a = a;
        p.calor = calor;
        p.gv = gv;

        // rastro: a cópia de trás segue a espiral, a do meio fica entre ela e a letra
        espiral(p, progress > atrasoLongo ? progress - atrasoLongo : 0, cx, cy, half);
        const j1 = i * 5;
        const j2 = j2Base + j1;
        fantasmas[j2] = ponto.x;
        fantasmas[j2 + 1] = ponto.y;
        fantasmas[j2 + 2] = a * forcaLonga;
        fantasmas[j2 + 3] = gv;
        fantasmas[j2 + 4] = calor;
        fantasmas[j1] = (x + ponto.x) * 0.5;
        fantasmas[j1 + 1] = (y + ponto.y) * 0.5;
        fantasmas[j1 + 2] = a * forcaCurta;
        fantasmas[j1 + 3] = gv;
        fantasmas[j1 + 4] = calor;
        continue;
      }

      if (decodificar && progress < 1) {
        // a letra acende clara e vai sorteando até travar na certa
        faltando++;
        const rr = 1 - progress;
        p.a = 0.3 + 0.7 * progress;
        p.calor = rr * rr * 0.9;
        p.gv = progress < 0.85 ? (p.gi + passo * 3 + (p.seed | 0)) % nGlifos : p.gi;
        continue;
      }

      if (vortice || decodificar) {
        if (!p.pousou) {
          p.pousou = true;
          if (vortice) {
            fantasmas[i * 5 + 2] = 0;
            fantasmas[j2Base + i * 5 + 2] = 0;
          }
          p.x = p.baseX;
          p.y = p.baseY;
          p.a = 1;
          p.calor = 0;
          p.gv = p.gi;
        }
      } else {
        // original: aparece rápido e liso
        p.a = 1 - Math.pow(1 - progress, 3);
        if (progress < 1) faltando++;
      }

      if (progress === 1) destino(p, half);
      else {
        dest.x = p.baseX;
        dest.y = p.baseY;
      }
      mover(p, k);
    }

    if (faltando === 0) {
      introDone = true;
      rastros = false;
      moving = particles.filter((p) => p.x !== p.baseX || p.y !== p.baseY);
      if (vortice) finalDoVortice(now);
      else assinatura.style.opacity = cfg.assinatura && cam.z < 1.02 ? "1" : "0";
      if (cfg.aoFinal) cfg.aoFinal();
    }
    return true;
  }

  // A peça ficou pronta: onda de luz, chuva de corações e a câmera recua
  function finalDoVortice(now) {
    const v = cfg.vortice;
    const cx = ox + bounds.w / 2;
    const cy = oy + bounds.h / 2;
    onda = { inicio: now, dur: v.onda };
    ondaU.cx = cx;
    ondaU.cy = cy;
    ondaU.l = Math.max(cell * 7, raioMax * 0.16);
    for (let i = 0; i < v.coracoes; i++) sparkles.push(novoEstouro(cx, cy));
    if (cam.z > 1.001 && !toques.size) camAlvo = { z: 1, px: cx * cam.z + cam.tx, py: cy * cam.z + cam.ty, lento: true };
    setTimeout(() => {
      assinatura.style.opacity = cfg.assinatura && cam.z < 1.02 ? "1" : "0";
    }, v.onda * 0.6);
  }

  function atualizarOnda(now) {
    if (!onda) return;
    const t = (now - onda.inicio) / onda.dur;
    if (t >= 1) {
      onda = null;
      ondaU.f = 0;
      ondaU.r = -1e6;
    } else {
      ondaU.r = (1 - Math.pow(1 - t, 2)) * (raioMax + ondaU.l * 2);
      ondaU.f = 0.95 * (1 - t * 0.6);
    }
    redesenhar = true;
  }

  // Depois da entrada: só visita as letras perto do dedo e as que ainda estão voltando
  function atualizarParado(k) {
    quadro++;
    const half = cell / 2;
    candidatos.length = 0;

    for (let i = 0; i < moving.length; i++) {
      const p = moving[i];
      p.mark = quadro;
      candidatos.push(p);
    }
    if (mouse.active && cfg.empurrar) {
      const c0 = Math.max(0, Math.floor((mouse.x - mouse.radius - ox) / cell));
      const c1 = Math.min(cols - 1, Math.floor((mouse.x + mouse.radius - ox) / cell));
      const r0 = Math.max(0, Math.floor((mouse.y - mouse.radius - oy) / cell));
      const r1 = Math.min(rows - 1, Math.floor((mouse.y + mouse.radius - oy) / cell));
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const idx = grade[r * cols + c];
          if (idx < 0) continue;
          const p = particles[idx];
          if (p.mark !== quadro) {
            p.mark = quadro;
            candidatos.push(p);
          }
        }
      }
    }

    const novos = proxMoving;
    novos.length = 0;
    let mudou = false;
    for (let i = 0; i < candidatos.length; i++) {
      const p = candidatos[i];
      const antesX = p.x;
      const antesY = p.y;
      destino(p, half);
      mover(p, k);
      if (p.x !== antesX || p.y !== antesY) mudou = true;
      if (p.x !== p.baseX || p.y !== p.baseY) novos.push(p);
    }
    proxMoving = moving;
    moving = novos;
    return mudou;
  }

  // ------------------------------------------------------------------
  // Toque e mouse
  //   1 dedo: empurra as letras        2 dedos: zoom e arrastar
  //   toque duplo: aproxima / volta    mouse: rodinha dá zoom, arrastar move
  // ------------------------------------------------------------------
  const toques = new Map();
  let pinca = null;
  let gestoMulti = false;
  let arrasto = null;
  let ultimoToque = 0;
  let toqueX = 0;
  let toqueY = 0;
  let ultimoTipo = "mouse";

  // posição do evento no canvas, em pixels do aparelho
  function noCanvas(e) {
    const r = arte.getBoundingClientRect();
    return [(e.clientX - r.left) * dpr, (e.clientY - r.top) * dpr];
  }

  function empurrarCom(e) {
    const c = e.pointerType === "mouse" ? cfg.mouse : cfg.toque;
    const [x, y] = noCanvas(e);
    ponteiro.raio = c.raio * dpr;
    ponteiro.empurrao = c.empurrao * dpr;
    ponteiro.sx = x;
    ponteiro.sy = y;
    ponteiro.ativo = true;
  }

  function doisDedos() {
    const it = toques.values();
    return [it.next().value, it.next().value];
  }

  function iniciarPinca() {
    const [a, b] = doisDedos();
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    pinca = {
      d0: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      z0: cam.z,
      wx: (mx - cam.tx) / cam.z,
      wy: (my - cam.ty) / cam.z,
    };
  }

  function atualizarPinca() {
    const [a, b] = doisDedos();
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const z = clamp((pinca.z0 * Math.hypot(a.x - b.x, a.y - b.y)) / pinca.d0, 1, zoomMax);
    cam.z = z;
    cam.tx = mx - pinca.wx * z;
    cam.ty = my - pinca.wy * z;
    camMudou();
  }

  arte.addEventListener("pointerdown", (e) => {
    ultimoTipo = e.pointerType;
    if (e.pointerType === "mouse") {
      if (e.button === 0 && cfg.zoom) {
        const [x, y] = noCanvas(e);
        arrasto = { x, y, tx: cam.tx, ty: cam.ty };
        arte.setPointerCapture(e.pointerId);
      }
      empurrarCom(e);
      return;
    }

    const [x, y] = noCanvas(e);
    toques.set(e.pointerId, { x, y });
    if (toques.size >= 2 && cfg.zoom) {
      gestoMulti = true;
      ponteiro.ativo = false;
      camAlvo = null;
      iniciarPinca();
      return;
    }

    // toque duplo no mesmo lugar: aproxima ou volta
    const agora = performance.now();
    const perto = Math.hypot(e.clientX - toqueX, e.clientY - toqueY) < 40;
    if (cfg.zoom && agora - ultimoToque < 320 && perto) {
      alternarZoom(x, y);
      ultimoToque = 0;
    } else {
      ultimoToque = agora;
    }
    toqueX = e.clientX;
    toqueY = e.clientY;
    empurrarCom(e);
  });

  arte.addEventListener("pointermove", (e) => {
    if (e.pointerType === "mouse") {
      if (arrasto && e.buttons & 1) {
        const [x, y] = noCanvas(e);
        const dx = x - arrasto.x;
        const dy = y - arrasto.y;
        if (cam.z > 1 && Math.hypot(dx, dy) > 3 * dpr) {
          ponteiro.ativo = false;
          cam.tx = arrasto.tx + dx;
          cam.ty = arrasto.ty + dy;
          camMudou();
          return;
        }
      }
      empurrarCom(e);
      return;
    }

    if (!toques.has(e.pointerId)) return;
    const [x, y] = noCanvas(e);
    toques.set(e.pointerId, { x, y });
    if (toques.size >= 2 && pinca) atualizarPinca();
    else if (!gestoMulti) empurrarCom(e);
  });

  function fimDoToque(e) {
    if (e.pointerType === "mouse") {
      arrasto = null;
      if (e.type !== "pointerup") ponteiro.ativo = false;
      return;
    }
    toques.delete(e.pointerId);
    if (toques.size >= 2 && cfg.zoom) {
      iniciarPinca();
    } else {
      pinca = null;
      ponteiro.ativo = false;
      if (toques.size === 0) gestoMulti = false;
    }
  }

  arte.addEventListener("pointerup", fimDoToque);
  arte.addEventListener("pointercancel", fimDoToque);
  arte.addEventListener("pointerleave", (e) => {
    if (e.pointerType === "mouse" && !arrasto) ponteiro.ativo = false;
  });
  // alguns celulares também mandam dblclick no toque duplo: aí o toque já cuidou, senão o zoom ia e voltava
  arte.addEventListener("dblclick", (e) => {
    if (!cfg.zoom || ultimoTipo !== "mouse") return;
    const [x, y] = noCanvas(e);
    alternarZoom(x, y);
  });

  function aoPerderFoco() {
    ponteiro.ativo = false;
    toques.clear();
    pinca = null;
    gestoMulti = false;
    arrasto = null;
  }
  window.addEventListener("blur", aoPerderFoco);

  // rodinha do mouse e pinça do trackpad (chega como ctrl + rodinha)
  arte.addEventListener(
    "wheel",
    (e) => {
      if (!cfg.zoom) return;
      e.preventDefault();
      camAlvo = null;
      const passo = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      const fator = Math.exp(-passo * (e.ctrlKey ? 0.01 : 0.0015));
      const [x, y] = noCanvas(e);
      zoomEm(x, y, cam.z * fator);
    },
    { passive: false }
  );

  // teclado: + e - dão zoom, 0 volta, R repete a entrada (Ctrl + e Ctrl - também)
  function aoTeclar(e) {
    if (!cfg.teclado || !pronto) return;
    if (e.target && e.target.closest && e.target.closest("input, textarea, select, button, [contenteditable]")) return;
    const cx = W / 2;
    const cy = H / 2;
    if (cfg.zoom && (e.key === "+" || e.key === "=")) camAlvo = { z: Math.min(zoomMax, cam.z * 1.5), px: cx, py: cy };
    else if (cfg.zoom && (e.key === "-" || e.key === "_")) camAlvo = { z: Math.max(1, cam.z / 1.5), px: cx, py: cy };
    else if (cfg.zoom && e.key === "0") camAlvo = { z: 1, px: cx, py: cy };
    else if ((e.key === "r" || e.key === "R") && !e.ctrlKey && !e.metaKey) {
      replay();
      return;
    } else return;
    agendar();
    if (e.ctrlKey || e.metaKey) e.preventDefault();
  }
  window.addEventListener("keydown", aoTeclar);

  // mudou o tamanho do palco (girou a tela, redimensionou a janela)
  let timerResize = 0;
  const ro = new ResizeObserver(() => {
    clearTimeout(timerResize);
    timerResize = setTimeout(() => {
      if (!pronto) return;
      const dprAgora = Math.min(window.devicePixelRatio || 1, 3);
      const tamanho = `${palco.clientWidth}x${palco.clientHeight}@${dprAgora}`;
      if (tamanho !== ultimoTamanho) build(introDone);
    }, 180);
  });
  ro.observe(palco);

  // fora da tela não anima
  const io = new IntersectionObserver((itens) => {
    visivel = itens[itens.length - 1].isIntersecting;
    if (visivel) {
      redesenhar = true;
      agendar();
    }
  });
  io.observe(palco);
  function aoMudarAba() {
    if (!document.hidden) {
      redesenhar = true;
      agendar();
    }
  }
  document.addEventListener("visibilitychange", aoMudarAba);

  // ------------------------------------------------------------------
  // Começa
  // ------------------------------------------------------------------
  async function carregar(nova, comEntrada) {
    try {
      await nova.pronta;
    } catch (err) {
      // se já tem uma peça rodando, ela continua e quem chamou cuida do erro
      if (!pronto) mostrarAviso(err && err.message ? err.message : "Não deu pra carregar essa peça.");
      throw err;
    }
    if (destruido) return;
    if (origem && origem !== nova && origem.parar) origem.parar();
    origem = nova;
    build(!comEntrada);
  }

  const inicio = carregar(origem, true).catch(() => {});

  // ------------------------------------------------------------------
  // O que a página pode usar
  // ------------------------------------------------------------------
  const api = {
    pronto: inicio,
    get config() {
      return cfg;
    },
    // troca a foto/texto/fogo e (por padrão) roda a entrada de novo; config muda ajustes junto
    trocarOrigem(nova, { entrada = true, config: parcial = null } = {}) {
      if (parcial) cfg = calmo(mesclar(cfg, parcial));
      return carregar(nova, entrada);
    },
    // muda ajustes e remonta a peça; com entrada: true roda a entrada de novo
    ajustar(parcial, { entrada = false } = {}) {
      cfg = calmo(mesclar(cfg, parcial));
      arte.classList.toggle("rola", !!cfg.rolagem);
      if (pronto) build(!entrada);
    },
    replay,
    // congela a peça (o último quadro fica na tela) e solta de novo com pausar(false)
    pausar(sim = true) {
      pausado = !!sim;
      if (!pausado) {
        redesenhar = true;
        agendar();
      }
    },
    estado() {
      return {
        introDone, n: particles.length, cell, cellZ, cols, rows, z: cam.z, tx: cam.tx, ty: cam.ty,
        zoomMax, moving: moving.length, pintor: pintor.tipo, dinamica, brilhos: sparkles.length, pausado,
      };
    },
    destruir() {
      destruido = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("blur", aoPerderFoco);
      window.removeEventListener("keydown", aoTeclar);
      document.removeEventListener("visibilitychange", aoMudarAba);
      if (origem && origem.parar) origem.parar();
      arte.remove();
      fx.remove();
      assinatura.remove();
      aviso.remove();
    },
  };
  return api;
}
