# asc2-elements

Peças feitas de letras ASCII coloridas, desenhadas com WebGL. As letras fogem do dedo ou do mouse e voltam pro lugar quando você solta.

| Peça | Pasta | O que faz |
|---|---|---|
| Gato | `elementos/gato/` | Uma foto de gato em milhares de letras. Chega girando numa espiral e solta corações quando todas pousam. |
| Letreiro | `elementos/letreiro/` | Você escreve uma palavra e ela vira letreiro. O texto vai no link (`?t=oi`), então dá pra mandar pra alguém. |
| Fogo | `elementos/fogo/` | Fogo simulado em caracteres. Passar o dedo esquenta, e o botão troca a cor da chama. |

A página inicial (`index.html`) mostra cada peça rodando em miniatura. Dentro de cada peça, o botão "Código" no topo abre o código dela pra copiar: a página da peça, com a config que está na tela, e os dois arquivos do motor.

## Como rodar

Precisa de um servidor local. Abrindo direto pelo arquivo, o navegador bloqueia os módulos JS e a leitura dos pixels da foto.

- No VS Code: botão direito no `index.html` e "Open with Live Server"
- Ou no terminal, dentro da pasta: `python -m http.server 5500` e abra http://127.0.0.1:5500

## Publicar

Na Vercel é só importar o repositório. O `vercel.json` já avisa que é site estático, então ela não instala nada nem roda build, só serve os arquivos.

## Controles

| | Celular | Computador |
|---|---|---|
| Empurrar as letras | 1 dedo | passar o mouse |
| Zoom | pinça com 2 dedos | rodinha, `+` e `-` |
| Andar com zoom | arrastar com 2 dedos | clicar e arrastar |
| Aproximar e voltar | toque duplo | duplo clique (`0` volta) |
| Repetir a entrada | | `R` |

O letreiro usa os mesmos controles. No fogo é só passar o dedo ou o mouse.

No gato dá pra trocar a foto pela URL: `elementos/gato/?img=minhafoto.jpg`.

## Como está organizado

```
index.html           página inicial
estilo.css           estilo de todas as páginas
site.js              fecha o "Como mexer" ao tocar fora
codigo.js            o botão "Código" das peças e o modal com o código
motor/ascii.js       o motor: desenha as letras, empurrão, zoom e entrada
motor/origens.js     o que vira letra: foto, texto ou fogo
elementos/<peça>/    uma pasta por peça
```

## Usar o motor no seu projeto

Copia a pasta `motor` e escolhe uma origem:

```js
import { criarAscii } from "./motor/ascii.js";
import { origemImagem } from "./motor/origens.js";

const peca = criarAscii({
  palco: document.querySelector("#palco"), // precisa ter largura e altura
  origem: origemImagem("minha-foto.jpg"),
  config: { tinta: "rosa", entrada: "vortice" },
});
```

Origens prontas, em `motor/origens.js`:

- `origemImagem(url)`: uma foto. Também aceita o arquivo de um `<input type="file">`
- `origemTexto("oi", { cores })`: a palavra desenhada grossa, com degradê
- `origemFogo({ cores })`: a simulação de fogo (use com `encaixe: "tela"`)

Os ajustes que mais mudam o resultado (a lista completa está em `PADRAO`, no começo de `motor/ascii.js`):

- `chars`: as letras usadas, da mais escura pra mais clara
- `tinta`: `"original"` usa a cor da origem. Também tem `"rosa"`, `"verde"`, `"ciano"`, `"mono"`, ou 3 cores suas
- `entrada`: `"vortice"` (espiral), `"decodificar"` (de cima pra baixo), `"original"` (só aparece) ou `"nenhuma"`
- `encaixe`: `"objeto"` centraliza a origem, `"tela"` cobre o palco todo
- `mouse` e `toque`: raio e força do empurrão
- `zoom` e `zoomMax`
- `assinatura`: o texto pequeno embaixo da peça

Depois de criada, a peça tem `trocarOrigem(nova)`, `ajustar(config)`, `replay()`, `pausar()` (e `pausar(false)` pra voltar) e `destruir()`.

## Fazer uma peça nova

1. Copia uma pasta de `elementos/` e troca a origem e a `CONFIG`. A `receita` do `ligarCodigo`, no fim do script, usa esses mesmos valores pro botão "Código" mostrar a peça certa.
2. Na `index.html`, adiciona um cartão com `data-peca="nome"` e a receita da prévia no objeto `pecas`.

Se nenhuma origem pronta servir, dá pra escrever a sua. É um objeto com `largura`, `altura`, `pronta` (uma Promise) e `amostrar(colunas, linhas)`, que devolve os pixels já reduzidos. O formato está explicado no começo de `motor/origens.js`.
