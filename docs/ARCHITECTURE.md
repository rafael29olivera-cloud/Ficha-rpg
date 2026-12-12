# Arquitetura da Ficha RPG

## Camadas

### Interface
HTML define a estrutura sem conter regras de progressão. CSS controla apresentação e adaptação a telas pequenas.

### Aplicação
Os módulos JavaScript coordenam formulário, catálogos, renderização e persistência. A interface não deve conter listas extensas de regras.

### Dados
Arquivos JSON guardam conteúdo que pode crescer independentemente do código da interface. Cada entrada deverá ter identificador estável (`id`) e nome legível (`name`).

### Persistência
A implementação inicial usa armazenamento local do navegador. Um futuro backend poderá substituir ou complementar essa camada sem exigir reconstruir os catálogos.

## Diretrizes para conteúdo de jogo

- Separar raça, sub-raça, classe, subclasse, antecedente, talento, magia e equipamento.
- Modelar progressão de classe por nível (1 a 20) como dados, não como texto fixo na página.
- Representar escolhas do jogador como escolhas explícitas, com pré-requisitos e opções válidas.
- Distinguir características automáticas de características selecionáveis.
- Guardar a origem de cada benefício para evitar duplicações e permitir recalcular a ficha.
- Não declarar uma classe, raça ou progressão completa enquanto faltarem níveis, escolhas ou habilidades previstas pela fonte de regras adotada.

## Compatibilidade

O site é estático e usa ES Modules e JSON via `fetch`. Caminhos de arquivos são relativos à raiz do site para funcionar também quando publicado sob o caminho do repositório no GitHub Pages.
