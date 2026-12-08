// asc2 elements: detalhes da moldura das peças
// fecha o "Como mexer" ao tocar fora dele ou apertar Esc
for (const ajuda of document.querySelectorAll(".ajuda")) {
  document.addEventListener("pointerdown", (e) => {
    if (ajuda.open && !ajuda.contains(e.target)) ajuda.open = false;
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") ajuda.open = false;
  });
}
