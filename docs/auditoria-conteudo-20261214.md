# Auditoria de conteúdo de jogo — 14/12/2026

## Estado e critério de leitura

Esta é uma auditoria estrutural integral dos catálogos presentes em `main`, com leitura de todos os registros dos arquivos listados abaixo e verificação automática de IDs, referências internas, cobertura de níveis e presença de campos. **Não é uma certificação de fidelidade regra a regra de todos os livros**: isso exige comparar individualmente cada característica com a redação oficial da fonte correspondente. Os achados abaixo distinguem o que foi efetivamente contado do que ainda depende dessa conferência editorial.

Regras adotadas no repositório: D&D 5e 2014; SRD 5.1, Player's Handbook 2014 e suplementos de 2014 que aparecem identificados nos registros. O Artífice está cadastrado como opção de Eberron/Tasha. Nenhuma regra de 2024 foi usada para declarar lacunas ou corrigir conteúdo.

A branch foi criada a partir de `main` depois da inspeção das branches e PRs existentes. O PR #1 (`feature/mechanics-store-20261214`) contém alterações em `app.js`, `shop.js`, `index.html`, `tests/domain.test.js`, documentação da loja e `data/equipment.json`. Para não sobrescrever esse trabalho concorrente, esta auditoria não alterou nenhum catálogo de equipamento nem código compartilhado. A branch deste relatório é `audit/content-catalog-20261214`.

## Arquitetura e mapa dos catálogos

Conforme `docs/ARCHITECTURE.md`, conteúdo de jogo fica em JSON separado da UI e do motor. Relações centrais:
- `classes.json` aponta para características em `features.json`; `subclasses.json` aponta para características por nível.
- `races.json` e `subraces.json` apontam para características raciais em `features.json`.
- `backgrounds.json` e `class-equipment.json` referenciam IDs em `equipment.json`.
- `spells.json` contém listas de classes/subclasses e metadados de conjuração; `spellcasting-rules.json` contém progressão de magias conhecidas/preparadas.
- `feats.json`, `skills.json`, `rules.json` e os catálogos acima completam as opções de personagem.

Arquivos percorridos integralmente:
`data/classes.json`, `data/subclasses.json`, `data/features.json`, `data/races.json`, `data/subraces.json`, `data/backgrounds.json`, `data/feats.json`, `data/skills.json`, `data/spells.json`, `data/equipment.json`, `data/class-equipment.json`, `data/rules.json` e `data/spellcasting-rules.json`, além de `docs/ARCHITECTURE.md`.

---

## Etapa 1 — Classes e subclasses

### Matriz de cobertura estrutural

| Classe | Níveis 1–20 presentes | Subclasses cadastradas |
|---|---:|---:|
| Bárbaro | 20/20 | 7 |
| Bardo | 20/20 | 7 |
| Clérigo | 20/20 | 12 |
| Druida | 20/20 | 7 |
| Guerreiro | 20/20 | 8 |
| Monge | 20/20 | 8 |
| Paladino | 20/20 | 7 |
| Patrulheiro | 20/20 | 7 |
| Ladino | 20/20 | 9 |
| Feiticeiro | 20/20 | 7 |
| Bruxo | 20/20 | 9 |
| Mago | 20/20 | 11 |
| Artífice | 20/20 | 4 |
| **Total** | **260 níveis de classe** | **103 subclasses** |

Foram percorridos todos os 13 registros de classe, todos os 103 registros de subclasse e todas as 899 entradas de características. Todas as classes possuem um registro para cada nível de 1 a 20. Todas as subclasses possuem níveis cadastrados; não foi encontrada referência a nível inexistente na progressão da classe. IDs de classe, subclasse e característica não apresentam duplicatas. Não foram encontrados IDs de características órfãos ou referências de característica quebradas. Todos os `classId` de subclasse correspondem a uma classe cadastrada.

### Achados de conteúdo

- Das 899 características, **618 não possuem o objeto `documentation`**.
- **559/899** não possuem `activationType`.
- **230/899** têm descrição ausente ou com menos de 50 caracteres; **127** descrições são essencialmente um rótulo genérico no formato “Classe: nome da característica”.
- Nenhuma das 899 características contém uma lista `effects` preenchida. Existem campos auxiliares como `resource`, `resources`, `choices`, `usage`, `recovery`, `wildMagicRules` e `wildMagicTable`, mas eles não substituem uma representação mecânica padronizada e abrangente para todos os efeitos.
- Portanto, a presença dos 260 níveis e dos 103 registros de subclasse **não prova que os efeitos de cada característica estejam implementados**. É uma cobertura de referências e progressão, não de execução mecânica.
- Os recursos especiais citados no escopo (Fúria, Inspiração, Canalizar Divindade, Forma Selvagem, Ki, Metamagia, Magia Selvagem, pactos, invocações e Infusões) exigem conferência individual de custos, gatilhos, limites, escalonamento, duração e recuperação. Esta passagem estrutural não certifica esses detalhes nem a completude das listas oficiais de subclasses em cada suplemento.

### Resultado da etapa

**Cobertura estrutural:** 13/13 classes, 103/103 subclasses e 899/899 características percorridas.  
**Correções de catálogo:** nenhuma. Não foram inseridos efeitos especulativos nem texto de regra sem conferência fonte a fonte.  
**Pendência técnica para auditoria separada:** definir e validar um vocabulário estruturado de efeitos/ações/gatilhos no motor, e conectar cada característica que hoje só possui texto ou documentação narrativa.  
**Pendência de conteúdo:** comparar individualmente as 899 características e as 103 subclasses com os livros de origem e erratas para confirmar valores e identificar opções oficiais ausentes.

---

## Etapa 2 — Raças, sub-raças e opções de personagem

### Matriz de cobertura

| Catálogo | Registros percorridos | Resultado estrutural |
|---|---:|---|
| Raças | 54 | Todos os registros têm nome, tamanho, deslocamento e campo de bônus de atributo |
| Sub-raças/linhagens | 24 | Todos os vínculos `raceId` apontam para raça existente |
| Antecedentes | 13 | Equipamentos iniciais referenciam itens existentes |
| Talentos | 42 | Todos percorridos |
| Perícias | 18 | Todos percorridos |

### Achados

- A raça **Humano** é a única das 54 sem `featureIds`; precisa confirmar se seus traços foram omitidos ou se a implementação usa apenas bônus de atributo e regras globais.
- **23 das 24 sub-raças** não possuem descrição textual própria.
- Os 76 vínculos de características raciais e 30 vínculos de características de sub-raça não apresentam referências quebradas.
- Os 42 talentos não possuem `automaticEffects` preenchido. O arquivo tem `effectSummary`, `abilityScoreIncrease`, `activationType` e `prerequisiteText`, mas os resumos não equivalem a efeitos automáticos executáveis. Vinte e oito talentos não declaram aumento de atributo; isso não é necessariamente erro, pois nem todo talento concede aumento.
- Os antecedentes possuem referências de equipamento inicial válidas. A presença de `featureName` não comprova que o benefício do antecedente esteja descrito ou operacionalizado.
- IDs de raça e sub-raça não apresentam duplicatas; não foram encontrados `raceId` desconhecidos.

### Resultado da etapa

**Cobertura estrutural:** 54/54 raças, 24/24 sub-raças, 13/13 antecedentes, 42/42 talentos e 18/18 perícias percorridos.  
**Correções de catálogo:** nenhuma. A ausência de descrição/efeito foi registrada, sem inventar conteúdo.  
**Pendência técnica:** representação e aplicação dos efeitos de talentos e traços raciais; validar escolhas de atributos, proficiências, resistências, sentidos, idiomas, magias e recursos limitados no motor.  
**Pendência de conteúdo:** comparar cada traço, variante e herança com a fonte/errata exata e confirmar se a lista de opções suportadas está completa.

---

## Etapa 3 — Magias, itens, economia e demais catálogos

### Magias

Foram percorridas as **325 magias**. Os campos centrais `level`, `school`, `castingTime`, `range`, `components`, `duration`, `concentration`, `ritual`, `classes`, `source` e `description` estão preenchidos em todos os registros. Não foram encontradas classes ou subclasses desconhecidas nos vínculos, nem IDs de magia referenciados por características que estejam ausentes.

Distribuição por lista de classe: Mago 207, Feiticeiro 123, Clérigo 105, Druida 108, Bardo 113, Bruxo 67, Patrulheiro 38 e Paladino 32. **O Artífice tem zero magias marcadas na propriedade `classes`** entre as 325 entradas. Isso precisa ser confrontado com a lista própria do Artífice na fonte adotada; não foi presumido que a lista de outra classe seja equivalente.

Fontes registradas nas magias: 319 SRD 5.1, 1 magia adicional do Player's Handbook 2014 e 5 magias de linhagem racial. Campos como dano, cura, salvaguarda e área são condicionais ao tipo de magia; sua ausência isolada não foi classificada automaticamente como erro. Duas magias têm componente M sem `materialComponent`, o que requer revisão pontual.

### Equipamentos e economia

Foram percorridos **241 itens** em 13 categorias:
- armaduras 13; escudos 2; armas 39; munições 4;
- pacotes 7; recipientes 17; itens mágicos 7; roupas 6;
- equipamento de aventura 86; ferramentas 35; jogos 3; instrumentos 10; consumíveis 12.

Todos os 241 registros possuem `priceGp`, `weight` e `source`. Isso confirma preenchimento de campos, **não confirma que cada preço, peso, raridade ou propriedade foi confrontado com a tabela oficial**. O catálogo de `main` não contém categorias separadas de montarias e veículos. O PR #1 aberto contém uma alteração concorrente em `data/equipment.json`; ela foi deixada intacta e não incorporada nesta branch.

### Demais catálogos

- `class-equipment.json`: 13 configurações de equipamento inicial; todas as referências a IDs de itens existem.
- `spellcasting-rules.json`: 11 configurações de conjuração (classes e arquétipos); todas as classes com objeto `spellcasting` têm uma regra correspondente.
- `rules.json`: parâmetros globais de criação, atributos e proficiência.
- Não há arquivos/catálogos independentes de condições ou ações no diretório `data`; se a ficha precisar de um compêndio completo desses elementos, será necessário definir escopo e modelo de dados.

### Resultado da etapa

**Cobertura estrutural:** 325/325 magias, 241/241 itens, 13/13 configurações de equipamento inicial e 11/11 regras de conjuração percorridas.  
**Correções de catálogo:** nenhuma. Não foram inventados preços, propriedades, magias do Artífice ou categorias ausentes.  
**Pendência técnica:** conectar metadados de magia e recursos ao consumo/efeitos no modo de jogo; modelar condições/ações se forem necessárias; integrar categorias adicionais sem conflito com o PR da loja.  
**Pendência de conteúdo:** conferir individualmente listas por classe/subclasse, progressões, componentes materiais, escalonamentos, preços, pesos, propriedades e itens mágicos com as fontes de 2014.

---

## Validações executadas

- Todos os 13 arquivos JSON acima foram baixados da branch `main` e analisados com `JSON.parse`; não houve erro de sintaxe JSON.
- Verificados IDs duplicados em classes, subclasses, características, raças, sub-raças, magias e equipamentos: nenhum encontrado.
- Verificadas referências de características, subclasses, raças, magias, antecedentes e equipamento inicial: nenhuma referência quebrada encontrada nos relacionamentos testados.
- Verificada presença de todos os níveis 1–20 em cada classe: nenhum nível ausente.
- `npm test` não foi executado neste relatório: o conector GitHub permite leitura/escrita de arquivos, mas não fornece um checkout executável do projeto nesta etapa. Nenhum resultado de teste de aplicação é alegado.

## Fontes de referência consultadas

1. Wizards of the Coast, **System Reference Document 5.1** (fonte aberta oficial; delimita parte do conteúdo 2014 disponível para comparação): https://media.wizards.com/2023/downloads/dnd/SRD_CC_v5.1.pdf
2. Wizards of the Coast, **Player's Handbook Errata**: https://media.wizards.com/2016/downloads/DND/PH-Errata-V1.pdf
3. Wizards of the Coast, **Sage Advice Compendium**: https://media.wizards.com/2020/dnd/downloads/SA-Compendium.pdf
4. D&D Beyond, **Player's Handbook (2014)**: https://www.dndbeyond.com/sources/dnd/phb-2014
5. D&D Beyond, **Basic Rules (2014)**: https://www.dndbeyond.com/sources/dnd/basic-rules-2014

As referências acima são pontos de comparação; a leitura estrutural dos arquivos não substitui a consulta individual às páginas de cada livro suplementar. Não foram usadas regras de 2024 para corrigir o conteúdo 2014.

## Conclusão geral

A estrutura tem 13 classes com níveis 1–20, 103 subclasses e referências internas consistentes nos relacionamentos testados. Entretanto, há uma lacuna ampla entre cadastro e implementação: 618 características sem documentação, 559 sem tipo de ativação, 230 descrições muito curtas/genéricas e nenhum campo `effects` preenchido; os 42 talentos também não têm `automaticEffects`. O catálogo racial tem 23 sub-raças sem descrição e o Humano sem `featureIds`. O Artífice não tem magias associadas no catálogo de magias.

**Não declarar o conteúdo completo ou pronto para jogo.** A auditoria estrutural das três etapas foi concluída; a auditoria normativa exaustiva, característica por característica e item por item, continua pendente. Nenhum dado de jogo foi alterado nesta entrega porque não havia base suficiente para corrigir mecanicamente sem comparar cada regra com sua fonte oficial.
