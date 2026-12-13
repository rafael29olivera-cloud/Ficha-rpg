import { startApp } from "./core/app.js";

startApp().catch((error) => {
  console.error("Não foi possível iniciar a ficha:", error);
  const feedback = document.querySelector("#form-feedback");
  if (feedback) {
    const reason = error instanceof Error ? error.message : "erro desconhecido";
    feedback.textContent = `Não foi possível iniciar a ficha: ${reason} Atualize a página e tente novamente.`;
    feedback.classList.add("error");
  }
  const classChoices = document.querySelector("#class-choice-list");
  if (classChoices && classChoices.textContent.includes("Carregando")) {
    classChoices.textContent = "Não foi possível carregar as classes. Atualize a página e tente novamente.";
  }
  for (const selector of ["#character-race", "#character-background"]) {
    const select = document.querySelector(selector);
    if (select?.options[0]?.textContent.includes("Carregando")) {
      select.options[0].textContent = "Falha ao carregar. Atualize a página.";
    }
  }
});