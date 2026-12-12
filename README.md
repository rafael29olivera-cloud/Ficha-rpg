# Ficha RPG

Projeto de ficha de personagem de D&D 5e 2014, desenvolvido como site estático e organizado em módulos.

## Modos da ficha

- **Editar personagem:** cria e altera fichas salvas, compra de atributos, raça, sub-raça, aumentos raciais, classe, dado de vida e PV.
- **Modo de jogo:** abre um personagem salvo e oferece controle de PV, rolagens, dados de vida, descansos e espaços de magia cadastrados.

## Estrutura

- `index.html`: interface com áreas separadas de edição e jogo.
- `assets/css/styles.css`: apresentação e responsividade.
- `assets/js/core/`: carregamento de catálogos, armazenamento e coordenação da aplicação.
- `assets/js/domain/`: cálculos de atributos, progressão, dados, raças e recursos.
- `assets/js/ui/`: renderização dos personagens.
- `data/races.json`: raças-base.
- `data/subraces.json`: sub-raças vinculadas por `raceId`.
- `data/classes.json`: classes, dados de vida e estrutura de conjuração/progressão.
- `data/subclasses.json`: subclasses.
- `data/features.json`: características reutilizáveis.
- `data/spells.json`: catálogo SRD 5.1 com 319 magias, seus vínculos de classe/subclasse e fórmulas de dano/cura.
- `data/rules.json`: regras gerais da edição.

## Conteúdo cadastrado

O catálogo inicial inclui as 9 raças, as 9 sub-raças e as 12 classes do SRD 5.1. Esse é apenas o núcleo inicial: opções dos suplementos de 2014 (como Eladrin e outras linhagens, subclasses, características e magias) serão adicionadas em módulos separados e com fonte identificada.

Os nomes, os dados de vida e os ajustes de atributos registrados no catálogo não significam que todas as características raciais e progressões de classe já estejam completas. A implementação completa será construída e testada por etapas.

## Criação de atributos e PV

- Compra de pontos oficial: 27 pontos, custos de 8 a 15, começando visualmente com todos os seis atributos em 10.
- Os aumentos de raça e sub-raça são aplicados depois da compra; o valor final de cada atributo não pode passar de 20.
- O modo padrão mantém os aumentos definidos na raça/sub-raça; o modo opcional de origem personalizada de Tasha permite redistribuí-los, sem colocar dois aumentos no mesmo atributo.
- O Humano padrão mantém +1 em cada um dos seis atributos.
- O dado de vida é definido pela classe e não pode ser selecionado manualmente. Por exemplo, Bárbaro d12; Mago d6.
- Os PV máximos são calculados automaticamente com o dado da classe e o modificador de Constituição.

## Recursos de jogo

- O dado de vida vem da classe, e o total de dados acompanha o nível do personagem.
- O PV máximo usa o valor máximo do dado no 1º nível e o valor médio arredondado para cima nos níveis seguintes, somando o modificador de Constituição.
- Durante descanso curto, o jogador escolhe quantos dados de vida gastar; cada dado recupera o resultado mais o modificador de Constituição, limitado aos PV máximos.
- Descanso longo restaura os PV máximos, recupera até metade dos dados de vida gastos (mínimo de um) e recupera espaços de magia.
- Espaços de pacto do Bruxo recuperam no descanso curto; espaços das demais classes conjuradoras recuperam no descanso longo.
- O rolador de dados aceita quantidade, tipo de dado e modificador.

O catálogo de magias contém 319 entradas do SRD 5.1 (318 com nome localizado e uma ainda com nome original), com filtros por classe/subclasse, círculo e escola, além de metadados de dano, cura, testes de resistência, alcance, componentes, concentração, ritual e escalonamento. O SRD cobre Bardo, Clérigo, Druida, Paladino, Patrulheiro, Feiticeiro, Bruxo e Mago; ainda não inclui a lista de magias do Artífice nem magias de suplementos como Xanathar e Tasha. O modo de jogo calcula CD e ataque mágico pelo atributo da classe/subclasse, permite escolher o espaço gasto e rola automaticamente os dados estruturados. As magias conhecidas/preparadas individualmente e os efeitos completos de cada magia serão desenvolvidos em etapas próprias.

## Executar e testar

O projeto usa ES Modules e carrega JSON por `fetch`; deve ser executado por HTTP, não abrindo o HTML diretamente com `file://`.

- Publicado: GitHub Pages.
- Local: servidor/preview do editor de código.

Com Node.js 22 ou superior, execute `npm test`. O GitHub Actions também verifica a sintaxe dos módulos e executa os testes a cada atualização.

## Salvamento

As fichas ficam inicialmente em `localStorage`, neste navegador/aparelho. Sincronização entre dispositivos exige backend e será uma etapa futura.

## Atribuição de conteúdo

This work includes material taken from the System Reference Document 5.1 ("SRD 5.1") by Wizards of the Coast LLC and available at https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International License available at https://creativecommons.org/licenses/by/4.0/legalcode.

## Manutenção

1. Ler a versão atual antes de alterar qualquer arquivo.
2. Modificar somente os módulos necessários.
3. Preservar funcionalidades já implementadas.
4. Manter conteúdo e regras separados da interface.
5. Verificar testes e publicação antes de considerar uma etapa concluída.


## Progressão de classes e subclasses

O catálogo agora contém as 13 classes, incluindo o Artífice, com a progressão do nível 1 ao 10. A escolha de subclasse respeita o nível de cada classe na regra de 2014: nível 1 para Clérigo, Feiticeiro e Bruxo; nível 2 para Druida e Mago; nível 3 para as demais classes.

As subclasses são mantidas em `data/subclasses.json`, separadas das características em `data/features.json`. O editor mostra as características desbloqueadas até o nível selecionado e registra as escolhas de aumento de atributo ou talento nos níveis apropriados. O aumento de atributo permite +2 em um atributo ou +1 em dois atributos; a escolha de talento registra o nome escolhido.

O catálogo de raças reúne as opções básicas do SRD, 33 opções revisadas de *Monstros do Multiverso* e versões históricas de Volo identificadas separadamente. As características raciais específicas ainda serão integradas como efeitos de ficha em uma etapa dedicada.
