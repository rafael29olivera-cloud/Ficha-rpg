# Arquitetura da Ficha RPG

## Camadas

### Interface
HTML define a estrutura da interface. CSS controla apresentação e adaptação a telas pequenas. Campos condicionais são exibidos somente quando os dados exigem aquela escolha.

### Aplicação
Os módulos JavaScript coordenam formulário, catálogos, renderização e persistência. A interface não deve conter listas extensas de regras.

### Domínio
Regras que não dependem da página ficam em módulos próprios, como `assets/js/domain/races.js`. A lógica do domínio deve poder ser testada sem manipular elementos HTML.

### Dados
Arquivos JSON guardam conteúdo que pode crescer independentemente do código da interface. Cada entrada deverá ter identificador estável (`id`) e nome legível (`name`).

## Modelo de raça e sub-raça

- `data/races.json` contém as raças-base.
- `data/subraces.json` contém sub-raças em entradas independentes, vinculadas por `raceId`.
- Uma raça sem sub-raças não cria um campo vazio na ficha.
- Quando a raça possui sub-raças, a interface mostra o seletor correspondente.
- `subracePolicy` pode ser `required`, `optional` ou `none`. Quando omitida, a escolha é obrigatória se existirem sub-raças vinculadas.
- A ficha salva tanto o identificador quanto o nome escolhido, preservando a leitura de personagens antigos.

## Diretrizes para conteúdo de jogo

- Separar raça, sub-raça, classe, subclasse, antecedente, talento, magia e equipamento.
- Modelar progressão de classe por nível (1 a 20) como dados, não como texto fixo na página.
- Representar escolhas do jogador como escolhas explícitas, com pré-requisitos e opções válidas.
- Distinguir características automáticas de características selecionáveis.
- Guardar a origem de cada benefício para evitar duplicações e permitir recalcular a ficha.
- Não declarar uma classe, raça ou progressão completa enquanto faltarem níveis, escolhas ou habilidades previstas pela fonte de regras adotada.

## Persistência

A implementação inicial usa armazenamento local do navegador. Um futuro backend poderá substituir ou complementar essa camada sem exigir reconstruir os catálogos.

## Compatibilidade

O site é estático e usa ES Modules e JSON via `fetch`. Caminhos de arquivos são relativos à raiz do site para funcionar também quando publicado sob o caminho do repositório no GitHub Pages.


## Motor de atributos e progressão

- `assets/js/domain/abilities.js` centraliza os seis atributos, valida pontuações e calcula modificadores.
- `assets/js/domain/progression.js` centraliza o bônus de proficiência por nível e resolve características e escolhas liberadas por níveis declarados na classe.
- `data/features.json` guarda características por identificador, sem duplicá-las dentro da definição da classe.
- `data/classes.json` define a progressão de cada classe em níveis de 1 a 20, referenciando características e escolhas.
- `data/subclasses.json` guarda opções de subclasses separadamente.
- `data/rules.json` registra parâmetros globais da edição escolhida.

Os efeitos das características serão aplicados por tipos estruturados e validados; não devem ser executados como código arbitrário vindo do JSON.
