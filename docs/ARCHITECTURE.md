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


## Modos de edição e jogo

- O editor cria e altera os dados persistidos do personagem.
- O modo de jogo seleciona uma ficha salva e atualiza recursos sem reescrever os dados de criação.
- A lista de personagens oferece ações separadas para editar, jogar ou excluir.
- O salvamento usa o mesmo registro do personagem para manter PV, dados de vida, espaços de magia e demais recursos durante a sessão.

## Recursos de sessão

- `assets/js/domain/dice.js`: rolagens genéricas, com validação de quantidade e lados.
- `assets/js/domain/resources.js`: dados de vida, PV, descansos e espaços de magia.
- Os dados de vida disponíveis seguem o nível do personagem; para multiclasse será necessário guardar pools por classe.
- Descanso curto recupera espaços quando a configuração da classe declara `recovery: "short"` (como Pacto Mágico do Bruxo).
- Descanso longo recupera PV, até metade dos dados de vida gastos (mínimo de um) e todos os espaços de magia.
- O catálogo de magias será conectado ao gasto de espaços depois de cadastrar listas, preparação e regras de conjuração.


## Compra de atributos e aumentos raciais

- `assets/js/domain/point-buy.js` implementa a compra de pontos de 27 pontos do D&D 5e 2014.
- Cada atributo começa em 10 por conveniência; o orçamento/custo final é calculado pela tabela oficial para valores-base de 8 a 15.
- A ficha armazena separadamente `baseAbilityScores` (valores comprados) e `abilityScores` (valores finais depois dos aumentos de raça/sub-raça).
- O modo `fixed` aplica os aumentos raciais nos atributos indicados pela raça e sub-raça; escolhas raciais existentes, como as do Meio-elfo, aparecem como seleções restritas.
- O modo `tasha` permite realocar cada aumento de raça ou sub-raça para um atributo escolhido. Cada aumento precisa ir para um atributo diferente, e o atributo final não pode ultrapassar 20.
- O Humano padrão mantém +1 nos seis atributos, inclusive no modo personalizado.
- O orçamento, custo por pontuação e limites estão registrados em `data/rules.json`.

## Dado de vida e PV

- O dado de vida não é editável manualmente; vem exclusivamente do campo `hitDie` da classe cadastrada.
- O editor mostra a classe e seu dado de vida, por exemplo, Bárbaro · d12.
- PV máximos são recalculados quando classe, nível, Constituição, raça ou sub-raça mudam: dado máximo no 1º nível e média arredondada para cima nos níveis seguintes, sempre somando o modificador atual de Constituição.
- A ficha guarda PV atuais separados dos PV máximos automáticos.


## Progressão de classe e subclasse

- `data/classes.json` declara os níveis 1–10, os IDs das características e as escolhas de progressão de cada classe.
- `data/subclasses.json` contém opções filtradas por `classId` e pelo nível de escolha da classe.
- `data/features.json` mantém as descrições curtas das características, sem acoplar conteúdo aos componentes de interface.
- O módulo `assets/js/domain/progression.js` resolve as características e escolhas desbloqueadas até o nível atual.
- A tela de edição registra a subclasse e as escolhas de aumento de atributo/talento. Os aumentos escolhidos são aplicados aos atributos finais e entram no cálculo automático de PV.
- A compra inicial de atributos usa botões incrementais com base 8–15 e orçamento de 27 pontos. Bônus raciais são aplicados depois; os aumentos de progressão são aplicados depois dos bônus raciais.

O catálogo de raças diferencia as versões de Volo das opções revisadas de *Monstros do Multiverso*. O cadastro das opções não significa que todos os efeitos raciais especiais já estejam automatizados.
