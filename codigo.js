// asc2 elements: o botão "Código" das peças
//
// Abre um modal quase em tela cheia com o código da peça pra copiar, em abas:
// a página da peça (montada a partir da config de verdade dela) e os dois arquivos do motor.
//
//   ligarCodigo({ botao, peca, nome: "gato", receita: () => ({ titulo, origem, config }) })

const MOTOR = ["motor/ascii.js", "motor/origens.js"];
const FONTE =
  '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Martian+Mono:wdth,wght@75..112.5,100..800&display=swap" />';
const LARGURA = 88;

// ------------------------------------------------------------------
// Objeto JS virando texto, no mesmo jeito do resto do código
// ------------------------------------------------------------------
const IDENT = /^[A-Za-z_$][\w$]*$/;
const chave = (k) => (IDENT.test(k) ? k : JSON.stringify(k));

function valor(v, recuo) {
  if (Array.isArray(v)) {
    const itens = v.map((x) => valor(x, recuo + "  "));
    const linha = `[${itens.join(", ")}]`;
    if (!linha.includes("\n") && recuo.length + linha.length <= LARGURA) return linha;
    return `[\n${itens.map((x) => `${recuo}  ${x},`).join("\n")}\n${recuo}]`;
  }
  if (v && typeof v === "object") return objeto(v, recuo);
  // "</" dentro de uma string fecharia o <script> da página
  if (typeof v === "string") return JSON.stringify(v).replace(/<\//g, "<\\/");
  return String(v);
}

function objeto(o, recuo, { quebrar = false, comentarios = {} } = {}) {
  const pares = Object.entries(o).filter(([, v]) => v !== undefined);
  if (!pares.length) return "{}";
  const dentro = recuo + "  ";
  const itens = pares.map(([k, v]) => `${chave(k)}: ${valor(v, dentro)}`);
  const linha = `{ ${itens.join(", ")} }`;
  if (!quebrar && !linha.includes("\n") && recuo.length + linha.length <= LARGURA) return linha;
  const linhas = pares.map(([k], i) => `${dentro}${itens[i]},${comentarios[k] ? ` // ${comentarios[k]}` : ""}`);
  return `{\n${linhas.join("\n")}\n${recuo}}`;
}

// a página da peça sozinha, pronta pra salvar como index.html do lado da pasta motor
function paginaDaPeca({ titulo, origem, comentarioOrigem, config, comentarios, fonte }) {
  const [funcao, ...args] = origem;
  const chamada = `${funcao}(${args
    .filter((a) => a !== undefined)
    .map((a) => valor(a, "      "))
    .join(", ")})`;
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${titulo}</title>${fonte ? `\n  ${FONTE}` : ""}
  <style>
    html, body { margin: 0; height: 100%; background: #000; overflow: hidden; }
    #palco { position: fixed; inset: 0; touch-action: none; }
  </style>
</head>
<body>
  <div id="palco"></div>

  <script type="module">
    import { criarAscii } from "./motor/ascii.js";
    import { ${funcao} } from "./motor/origens.js";

    criarAscii({
      palco: document.getElementById("palco"),
      origem: ${chamada},${comentarioOrigem ? ` // ${comentarioOrigem}` : ""}
      config: ${objeto(config, "      ", { quebrar: true, comentarios })},
    });
  </script>
</body>
</html>
`;
}

// ------------------------------------------------------------------
// Cores do código: comentários, strings e palavras da linguagem
// ------------------------------------------------------------------
const PALAVRAS = new Set(
  "import from export const let var function return if else for while do new await async of in true false null undefined class this typeof instanceof break continue switch case default try catch finally throw".split(
    " "
  )
);
const COMENTARIO = String.raw`(?<c>\/\/[^\n]*|\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->)`;
const STRING = String.raw`(?<s>"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\x60(?:\\[\s\S]|[^\x60\\])*\x60)`;
const TAG = String.raw`(?<t><\/?[A-Za-z][\w-]*|\/?>)`;
const PALAVRA = String.raw`(?<p>\b[A-Za-z_$][\w$]*\b)`;
const RE_JS = new RegExp([COMENTARIO, STRING, PALAVRA].join("|"), "g");
const RE_HTML = new RegExp([COMENTARIO, STRING, TAG, PALAVRA].join("|"), "g");

const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function realcar(texto, html) {
  let out = "";
  let i = 0;
  for (const m of texto.matchAll(html ? RE_HTML : RE_JS)) {
    const t = m[0];
    const g = m.groups;
    out += esc(texto.slice(i, m.index));
    if (g.c) out += `<span class="c">${esc(t)}</span>`;
    else if (g.s) out += `<span class="s">${esc(t)}</span>`;
    else if (g.t || PALAVRAS.has(t)) out += `<span class="k">${esc(t)}</span>`;
    else out += t;
    i = m.index + t.length;
  }
  return out + esc(texto.slice(i));
}

// ------------------------------------------------------------------
// O modal
// ------------------------------------------------------------------
const ICONE_FECHAR =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>';

let motor = null; // Promise com o texto dos arquivos do motor, baixados uma vez só
function carregarMotor() {
  motor ||= Promise.all(
    MOTOR.map((f) =>
      fetch(new URL(f, import.meta.url)).then((r) => {
        if (!r.ok) throw new Error(f);
        return r.text();
      })
    )
  );
  return motor;
}

async function copiar(texto, dentro) {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    // sem permissão de área de transferência: o jeito antigo, com um campo escondido
    const campo = document.createElement("textarea");
    campo.value = texto;
    campo.setAttribute("readonly", "");
    campo.style.cssText = "position:fixed;top:0;left:0;opacity:0";
    dentro.append(campo);
    campo.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {}
    campo.remove();
    return ok;
  }
}

export function ligarCodigo({ botao, peca, nome, receita, dica = "" }) {
  let modal = null;
  let ativa = 0;
  let arquivos = [];
  let timerCopiado = 0;

  function montar() {
    modal = document.createElement("dialog");
    modal.className = "cm";
    modal.setAttribute("aria-labelledby", "cm-titulo");
    modal.innerHTML = `
      <div class="cm-topo">
        <h2 id="cm-titulo">Código<span class="cm-de"> do ${nome}</span></h2>
        <div class="cm-acoes">
          <button class="botao" type="button" data-copiar>Copiar</button>
          <button class="botao fantasma redondo" type="button" data-fechar aria-label="Fechar">${ICONE_FECHAR}</button>
        </div>
      </div>
      <div class="cm-barra">
        <div class="cm-abas" role="tablist" aria-label="Arquivos"></div>
        <p class="cm-dica">Salva cada aba num arquivo com o nome dela (<code>ascii.js</code> e <code>origens.js</code> na pasta <code>motor</code>) e abre com um servidor local.${
          dica ? ` ${dica}` : ""
        }</p>
      </div>
      <div class="cm-codigo" id="cm-painel" role="tabpanel" tabindex="0">
        <pre class="cm-num" aria-hidden="true"></pre>
        <pre class="cm-txt">${"<code hidden></code>".repeat(1 + MOTOR.length)}</pre>
      </div>
      <p class="sr" role="status"></p>`;
    document.body.append(modal);

    const abas = modal.querySelector(".cm-abas");
    abas.innerHTML = ["index.html", ...MOTOR]
      .map((f, i) => {
        const rotulo = f.replace(/^motor\//, '<span class="cm-pasta">motor/</span>');
        return `<button type="button" role="tab" id="cm-aba-${i}" aria-controls="cm-painel">${rotulo}</button>`;
      })
      .join("");
    abas.addEventListener("click", (e) => {
      const aba = e.target.closest("[role=tab]");
      if (aba) mostrar([...abas.children].indexOf(aba));
    });
    // setas trocam de aba, como em qualquer lista de abas
    abas.addEventListener("keydown", (e) => {
      const passo = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!passo) return;
      e.preventDefault();
      mostrar((ativa + passo + abas.children.length) % abas.children.length);
      abas.children[ativa].focus();
    });

    modal.querySelector("[data-fechar]").addEventListener("click", () => modal.close());
    modal.querySelector("[data-copiar]").addEventListener("click", aoCopiar);
    // clique no fundo escuro, fora da caixa, fecha
    modal.addEventListener("click", (e) => {
      if (e.target !== modal) return;
      const r = modal.getBoundingClientRect();
      const fora = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      if (fora) modal.close();
    });
    // as teclas da peça (+, -, 0, R) não podem passar daqui
    modal.addEventListener("keydown", (e) => e.stopPropagation());
    modal.addEventListener("close", () => {
      if (peca && peca.pausar) peca.pausar(false);
    });
  }

  function mostrar(i) {
    ativa = i;
    const abas = modal.querySelectorAll("[role=tab]");
    abas.forEach((aba, j) => {
      aba.setAttribute("aria-selected", String(j === i));
      aba.tabIndex = j === i ? 0 : -1;
    });
    const painel = modal.querySelector(".cm-codigo");
    painel.setAttribute("aria-labelledby", `cm-aba-${i}`);
    const arq = arquivos[i];
    const codigos = modal.querySelectorAll(".cm-txt code");
    codigos.forEach((c, j) => (c.hidden = j !== i));
    const codigo = codigos[i];
    const numeros = modal.querySelector(".cm-num");
    if (!arq || arq.erro) {
      codigo.textContent = arq ? `Não deu pra abrir ${arq.nome}. Ele está na pasta motor do repositório.` : "Carregando...";
      codigo.fonte = null;
      numeros.textContent = "";
      return;
    }
    // cada aba guarda o código já colorido: voltar pra ela é só mostrar de novo
    if (codigo.fonte !== arq.texto) {
      codigo.innerHTML = realcar(arq.texto, arq.nome.endsWith(".html"));
      codigo.fonte = arq.texto;
    }
    const total = arq.texto.replace(/\n$/, "").split("\n").length;
    arq.numeros ||= Array.from({ length: total }, (_, k) => k + 1).join("\n");
    numeros.textContent = arq.numeros;
    painel.scrollTo(0, 0);
  }

  async function aoCopiar() {
    const arq = arquivos[ativa];
    if (!arq || arq.erro) return;
    const botaoCopiar = modal.querySelector("[data-copiar]");
    const status = modal.querySelector("[role=status]");
    const ok = await copiar(arq.texto, modal);
    clearTimeout(timerCopiado);
    if (ok) {
      botaoCopiar.textContent = "Copiado";
      status.textContent = `${arq.nome} copiado`;
      timerCopiado = setTimeout(() => {
        botaoCopiar.textContent = "Copiar";
        status.textContent = "";
      }, 1800);
    } else {
      // sem jeito de copiar sozinho: deixa o código selecionado pra copiar na mão
      const sel = getSelection();
      sel.removeAllRanges();
      const faixa = document.createRange();
      faixa.selectNodeContents(modal.querySelectorAll(".cm-txt code")[ativa]);
      sel.addRange(faixa);
      status.textContent = "O código ficou selecionado, é só copiar";
    }
  }

  async function abrir() {
    if (!modal) montar();
    // a página da peça é montada na hora, com o estado atual (palavra do letreiro, cor do fogo...)
    arquivos = [{ nome: "index.html", texto: paginaDaPeca(receita()) }, ...MOTOR.map(() => null)];
    if (peca && peca.pausar) peca.pausar(true);
    modal.showModal();
    mostrar(ativa);
    try {
      const textos = await carregarMotor();
      MOTOR.forEach((f, i) => (arquivos[i + 1] = { nome: f, texto: textos[i] }));
    } catch {
      motor = null; // tenta de novo na próxima vez
      MOTOR.forEach((f, i) => (arquivos[i + 1] = { nome: f, erro: true }));
    }
    if (modal.open && ativa > 0) mostrar(ativa);
  }

  botao.addEventListener("click", abrir);
  // começa a baixar o motor quando a pessoa chega perto do botão
  const adiantar = () => carregarMotor().catch(() => (motor = null));
  botao.addEventListener("pointerenter", adiantar, { once: true });
  botao.addEventListener("focus", adiantar, { once: true });
}
