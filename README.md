# asc2-elements

Um gato feito de letras. A foto vira milhares de caracteres ASCII coloridos, desenhados com WebGL. As letras fogem do dedo (ou do mouse) e voltam pro lugar quando você solta.

Ao abrir, o gato chega girando numa espiral, as letras vão trocando enquanto voam e, quando todas pousam, passa uma onda de luz e solta uns corações.

## Como rodar

É um arquivo só, mas precisa de um servidor local. Abrindo direto pelo arquivo, o navegador bloqueia a leitura dos pixels da foto.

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

## Ajustes

Fica tudo no `CONFIG`, no começo do script do `index.html`:

- `imagem`: a foto. Também dá pra trocar pela URL: `?img=minhafoto.jpg`
- `entrada`: `"vortice"` (a espiral) ou `"original"` (as letras só aparecem no lugar)
- `assinatura`: o texto embaixo do gato
- `chars`: as letras usadas, da mais escura pra mais clara
- `mouse` e `toque`: raio e força do empurrão
- `zoomMax`: até quanto dá pra aproximar
