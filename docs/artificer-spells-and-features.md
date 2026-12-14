# Artífice — magias, infusões e características (D&D 5e 2014)

## O que esta alteração entrega
- A lista básica do Artífice de 2014 fica completa no catálogo: 95 magias, do truque ao 5º círculo.
- O editor já existente continua oferecendo seleção de truques conhecidos e preparação de magias; a seleção permanece gravada em `spellSelection`.
- As quatro especializações recebem dez magias sempre preparadas cada, desbloqueadas nos níveis de classe 3, 5, 9, 13 e 17.
- Um arquivo complementar fornece explicações para as vinte características de classe e dezesseis características de especialização sem editar `data/features.json`, que está sendo alterado pelo PR da loja.
- O carregador aplica essas explicações aos objetos de características em memória antes de a interface renderizar a progressão.

## Conjuração do Artífice
O Artífice de 2014 usa Inteligência. Prepara uma quantidade de magias igual ao modificador de Inteligência + metade do nível de Artífice, arredondada para baixo (mínimo 1). Pode alterar a lista ao concluir um descanso longo. Os truques conhecidos são 2 no nível 1, 3 no nível 10 e 4 no nível 14. Magias da classe com a etiqueta Ritual podem ser conjuradas como ritual se estiverem preparadas.

**Selecionar/preparar magia não é comprar com PO.** A classe escolhe e prepara magias segundo suas regras. Conjurar magia de 1º círculo ou superior gasta um espaço adequado; truques não gastam espaço.

## Infundir Item
A explicação diferencia infusões conhecidas (4 no nível 2, 6 no 6, 8 no 10, 10 no 14 e 12 no 18) de objetos que podem permanecer infundidos ao mesmo tempo (2, 3, 4, 5 e 6 nos mesmos patamares). Também explica limites por objeto, substituição de infusão ao subir de nível, sintonização e uso de item infundido como foco.

Esta alteração documenta a regra, mas **não cria ainda uma tela de seleção/gerenciamento de cada fórmula de infusão**, nem automatiza a aplicação dos efeitos em itens. Essa interface e o motor de infusões continuam sendo uma tarefa mecânica separada.

## Item Armazenador de Magia
A explicação descreve a característica de 11º nível: armazenar uma magia de 1º ou 2º círculo da lista de Artífice, com tempo de conjuração de 1 ação, em uma arma simples/marcial ou item que possa ser foco. A magia não precisa estar preparada. Qualquer criatura que segure o objeto pode gastar uma ação para produzir seu efeito. Usos máximos = 2 × modificador de Inteligência (mínimo 2). Quem ativa mantém a concentração quando necessária.

## Limites de automação
As magias novas passam a aparecer na edição e no livro de magias, com círculo, escola e resumo. Efeitos de dano, condições, áreas complexas, convocações e alterações de estado que ainda não tenham representação estruturada no motor continuam exigindo resolução conforme a descrição da magia. O PR não declara automação completa de cada magia; as entradas adicionadas com suporte de resolução textual estão marcadas internamente como `manual-resolution`.

## Fontes de regras
- *Tasha's Cauldron of Everything*, Artífice legacy 2014: lista de magias, preparação, Infuse Item, Tool Expertise, Flash of Genius e Spell-Storing Item.
- Tabela de progressão e texto das características do Artífice 2014 conferidos contra uma transcrição de referência da classe.
- A lista usa as regras legacy de 2014 e não incorpora a revisão da classe de 2024.
