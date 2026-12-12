import { startApp } from "./core/app.js";

startApp().catch((error) => {
  console.error("Não foi possível iniciar a ficha:", error);
  const feedback = document.querySelector("#form-feedback");
  if (feedback) feedback.textContent = "Ocorreu um erro ao iniciar. Atualize a página e tente novamente.";
});