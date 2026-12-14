# Implementação de mecânicas e loja — 14/12/2026

## Escopo desta branch

Esta branch contém alterações isoladas de compra, carteira e catálogo de montarias/veículos. Não modifica a versão principal nem substitui os dados de personagens. As mecânicas de Metamagia, Dádivas/Invocações do Bruxo e Caminho da Magia Selvagem do Bárbaro já estavam presentes na base consultada; foram verificadas por leitura dos catálogos e protegidas por testes direcionados, sem reescrever seus registros.

## Mecânicas existentes verificadas

- **Feiticeiro:** escolhas de Metamagia nos níveis 3 (duas), 10 (uma) e 17 (uma); catálogo contém opções do Livro do Jogador 2014 e de Tasha. O validador exige a quantidade da etapa e rejeita IDs repetidos.
- **Bruxo:** Dádiva do Pacto no nível 3; invocações em 2, 5, 7, 9, 12, 15 e 18, com validação de quantidade, duplicatas, nível, dádiva, magias e escolhas anteriores. Rajada Agonizante, Lança Mística e demais invocações de Rajada Mística registram requisito de conhecer Rajada Mística. Talismã está marcado como opção de Tasha.
- **Bárbaro:** Caminho da Magia Selvagem (Tasha) está cadastrado como subclasse bárbara, escolhido no nível 3, com características nos níveis 3, 6, 10 e 14; a tabela d8 e as ações do modo de jogo já têm testes.

## Loja e carteira alteradas

- Criado `assets/js/domain/shop.js` com funções puras para validar compras e ajustes de saldo.
- Compra registra item, quantidade, preço unitário, total, origem do preço e data; saldo e inventário são retornados na mesma atualização de personagem.
- Saldo insuficiente, quantidade inválida e preço zero/negativo são rejeitados. Moedas diferentes de PO já armazenadas em `currency` são preservadas.
- Ajuste manual do Mestre define o saldo em PO sem zerar outras denominações e grava saldo anterior, novo saldo e diferença no histórico `shopTransactions`.
- Preço digitado manualmente exige confirmação explícita e fica identificado como `custom-dm`; preço de catálogo fica identificado como `catalog`.
- Itens antigos sem `shopTransactions` continuam compatíveis: o histórico é inicializado como lista vazia, sem migração destrutiva.
- Adicionadas categorias separadas de montarias e veículos, com entradas básicas de preços/pesos do Livro do Jogador 2014. O catálogo existente foi preservado.

## Arquivos alterados

- `assets/js/domain/shop.js` — validação e registro de compra/ajuste.
- `assets/js/core/app.js` — integração da compra, confirmação de preço personalizado e ajuste manual de saldo.
- `index.html` — controle manual de saldo e filtros de montarias/veículos.
- `data/equipment.json` — catálogo de montarias e veículos.
- `tests/domain.test.js` — testes para carteira, transações, categorias, requisitos de Rajada Mística, pacto e caminho bárbaro.

## Limitações e pendências

- A ficha é uma aplicação estática com armazenamento local; não existe autenticação/controle de papéis. O controle “Mestre” é uma ação operacional com confirmação, não uma barreira de segurança contra o próprio usuário do navegador.
- O catálogo mágico contém apenas os sete itens que já estavam cadastrados. Itens mágicos sem preço continuam exigindo cotação do Mestre; esta branch não tenta completar um catálogo de itens mágicos de suplementos.
- A carteira transacional atualiza PO e preserva PP/PE/PC já existentes, mas não converte automaticamente denominações: o projeto ainda não tem motor completo de pagamentos mistos.
- A interface mostra inventário separado da loja e mantém ações existentes de equipar/desequipar; a nova compra não remove itens nem altera fichas antigas.

## Validação

- JSON de classes, subclasses, características, equipamentos e regras foi lido e analisado com `JSON.parse` sem erro nesta execução.
- Foram adicionados testes unitários direcionados em `tests/domain.test.js`.
- **Não foi possível executar `npm test` nesta execução:** o ambiente de execução não conseguiu resolver `github.com` para obter a cópia do repositório. Portanto, os testes foram adicionados, mas não há resultado de execução a declarar.
- Não foi encontrado workflow de CI no inventário consultado; a validação local permanece necessária antes do merge.


## Ajuste de experiência da loja — vitrine por categorias

A interface do mercado foi reorganizada para funcionar como uma vitrine fixa, sem recolher as categorias dentro de “Mercado e compras”. A carteira aparece primeiro, com um único campo para o Mestre adicionar PO ao saldo existente (operação cumulativa, sem sobrescrever moedas já acumuladas). Logo abaixo, as categorias permanecem visíveis em cartões com emoji e contagem de itens.

Ao tocar em uma categoria, a lista daquela seção mostra diretamente os produtos e preços. Armas corpo a corpo e à distância têm cartões próprios. Os itens que o personagem pode usar são ordenados primeiro; os detalhes mostram proficiência/restrições. Busca e filtros avançados permanecem disponíveis sem ocupar a tela principal. Quantidade, cotação personalizada e botão de compra ficam abaixo da lista, mantendo a validação transacional existente.


## Compra e ajustes no modo de edição

A vitrine de equipamentos fica na etapa **Equipamento** do editor. O Mestre define o saldo/orçamento em PO nessa etapa; as compras adicionam itens ao rascunho do inventário, descontam o saldo e registram transações no mesmo rascunho. Inventário, carteira e histórico só são persistidos juntos quando a ficha é salva. No modo de jogo, a carteira e o histórico ficam apenas para consulta.

## Invocações Místicas do Bruxo

A seleção apresenta opções com efeitos e requisitos. Invocações cujos pré-requisitos ainda não foram cumpridos continuam visíveis como bloqueadas e explicam o requisito pendente (nível, magia conhecida ou Dádiva do Pacto). Opções já selecionadas em outro marco de nível são excluídas das escolhas futuras. Transações de compras e escolhas anteriores são mantidas ao reabrir fichas existentes.


## Inventário e equipamento durante o jogo

A etapa **Equipamento** da edição é a vitrine de compras e gestão da carteira. O seletor antigo de pacotes/armaduras manuais ficou oculto para evitar um segundo fluxo de aquisição. O Mestre informa o orçamento inicial e pode somar PO ganhos posteriormente; cada compra desconta a carteira e adiciona uma transação ao rascunho. O saldo, as transações e o inventário são salvos juntos ao salvar a ficha.

Na aba **Equipamentos** do modo de jogo, a loja não aparece. A ficha lista apenas o inventário existente e permite equipar/desequipar itens que tenham um slot de equipamento. Escudos e armaduras atualizam a CA; mochilas e recipientes mostram sua capacidade interna, carga ocupada e espaço restante. Itens podem ser guardados em recipientes ou retirados deles; limites de peso/volume e a restrição de não aninhar bolsas extradimensionais são verificados.

Armas equipadas ficam disponíveis no seletor de ataque. A seleção preenche nome, atributo, proficiência, alcance, dado e tipo de dano, e a rolagem de ataque usa esses dados. Armas de acuidade escolhem automaticamente o maior modificador entre Força e Destreza; armas à distância usam Destreza. Bruxos com Pacto da Lâmina podem marcar uma arma do inventário como **Arma do Pacto**. Para Bruxos da Lâmina Maldita, a arma de pacto usa Carisma na jogada e no dano.

## Ressonância / sintonização de itens mágicos

Itens que exigem sintonização podem iniciar uma ação de ressonância e concluir ao fim de um descanso curto dedicado exclusivamente àquele item. Uma ação pendente por vez é permitida; o personagem pode manter até três sintonizações ativas. O descanso curto seguinte pode encerrar voluntariamente uma sintonização (exceto para item amaldiçoado), liberando espaço para outra. A ficha mostra o contador ativo e as ações pendentes.
