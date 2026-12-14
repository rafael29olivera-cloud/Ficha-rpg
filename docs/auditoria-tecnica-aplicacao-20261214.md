# Auditoria técnica da aplicação — 14/12/2026

## Escopo e método

Auditoria estática inicial da branch `main`, com leitura de `docs/ARCHITECTURE.md`, árvore recursiva do repositório (41 entradas; 22 arquivos de código/teste/configuração identificados), inspeção direta dos módulos centrais de domínio, persistência, catálogo, entrada da aplicação, renderização, HTML, testes e workflow. Foram verificados os PRs abertos e suas listas de arquivos antes da criação desta branch.

**Limite importante:** esta execução não teve checkout executável do repositório. Não foi possível rodar Node, npm, navegador ou testes ponta a ponta. A leitura do arquivo monolítico `assets/js/core/app.js` foi parcial (início, imports, final e inventário de funções); não equivale à revisão linha a linha de seus ~307 KB. Portanto, este documento é um relatório de achados confirmados e cobertura parcial, não certificação de funcionamento integral.

## Concorrência e isolamento

- PR #1 `feature/mechanics-store-20261214` altera `assets/js/core/app.js`, `index.html`, `tests/domain.test.js`, adiciona `assets/js/domain/shop.js` e altera `data/equipment.json`.
- PR #2 `audit/content-catalog-20261214` adiciona `docs/auditoria-conteudo-20261214.md`.
- Para não sobrescrever trabalho concorrente, esta auditoria não alterou os arquivos do PR #1 nem catálogos. A branch foi criada a partir de `main`; logo, ela não contém automaticamente as alterações ainda não integradas dos PRs. A integração deverá reavaliar app, testes e loja quando os PRs forem revistos.

## Mapa arquitetural observado

- Aplicação estática JavaScript ES Modules, HTML/CSS, publicada com caminhos relativos compatíveis com GitHub Pages.
- Entrada: `assets/js/main.js` importa `startApp` de `assets/js/core/app.js`.
- Núcleo: `core/app.js` coordena DOM, estado do editor, modo de jogo, eventos, catálogos e persistência.
- Catálogos: `core/catalogs.js` carrega JSON por `fetch`, resolve URLs relativas a `import.meta.url` e valida parte das relações.
- Persistência: `core/storage.js` usa `localStorage` sob a chave `ficha-rpg.characters.v1`.
- Domínio: módulos separados para atributos, combate, dados, equipamento, talentos, metamagia, compra de atributos, progressão, raças, recursos, magias, bruxo e magia selvagem.
- UI: `ui/render.js` renderiza lista de personagens e seletores.
- Dados: arquivos JSON em `data/`; documentação em `docs/`; testes em `tests/domain.test.js`.
- Teste automatizado: `.github/workflows/test.yml`; `package.json` declara somente `npm test: node --test`. Não há dependências declaradas nem scripts de build, lint ou typecheck no package.json observado.
- Não foi identificado backend, API de aplicação, banco remoto, autenticação, autorização de papéis ou migração formal na arquitetura/documentação consultada. O armazenamento é local ao navegador/origem.

## Etapa 1 — Arquitetura, dados e persistência

### Percorrido
`docs/ARCHITECTURE.md`, árvore completa do repositório, `core/storage.js`, `core/catalogs.js`, `main.js`, estrutura de `app.js`, `ui/render.js`, `index.html`, `package.json` e workflow de testes. A documentação descreve editor, modo de jogo, persistência local, progressão e compatibilidade esperada.

### Achados confirmados
1. **Persistência sem validação de esquema:** `loadCharacters()` aceita qualquer array JSON como coleção de fichas; não valida campos, IDs, versões ou invariantes de personagem. Objetos incompatíveis podem chegar ao restante da aplicação.
2. **Falha de leitura indistinguível de coleção vazia:** JSON corrompido, acesso negado ou erro de leitura é capturado e retorna `[]`. A interface pode aparentar não ter personagens, em vez de diferenciar erro de armazenamento de ausência de fichas. Isso cria risco operacional de o usuário salvar depois sobre um estado percebido como vazio.
3. **Falha de gravação apenas sinalizada por booleano/log:** `saveCharacters` retorna `false` e registra no console. O chamador precisa sempre tratar o retorno. A cobertura completa de todos os chamadores ainda não foi verificada.
4. **Sem versionamento/migração de fichas:** a chave tem sufixo `v1`, mas o formato individual não apresenta camada de migração na persistência inspecionada. A arquitetura promete compatibilidade, porém o módulo de storage não a implementa por si só.
5. **Armazenamento é local por origem/dispositivo:** não existe sincronização entre aparelhos nem recuperação central. Limpeza de dados do navegador, troca de dispositivo ou origem HTTP/HTTPS distinta pode separar ou eliminar dados locais. O comportamento e as cotas do Web Storage são documentados pela MDN.
6. **Sem autenticação/controle de acesso:** a arquitetura é estática e local. Qualquer controle visual de Mestre/Admin não pode ser tratado como autorização segura contra alteração pelo próprio navegador; não há servidor validando identidade ou permissões.
7. **Validação de catálogos é parcial:** `catalogs.js` verifica vínculos de sub-raças, subclasses, IDs de características referenciadas, perícias e alguns campos/regras de talentos. Não foi encontrada, nesse módulo, validação geral de IDs duplicados em todos os catálogos, formato completo de cada característica, pré-requisitos de todos os efeitos ou schema versionado por catálogo.
8. **Carregamento falha como conjunto:** `Promise.all` rejeita o carregamento se qualquer catálogo falhar. É preferível a prosseguir silenciosamente com catálogo parcial, mas a experiência de erro e recuperação no bootstrap não foi percorrida integralmente.

### Correções nesta etapa
Nenhuma alteração funcional foi feita. Os pontos 1–8 requerem mudanças que afetam compatibilidade, fluxo de salvamento e mensagens; sem checkout/testes e sem leitura integral dos chamadores, não é seguro alterar o armazenamento nesta execução.

## Etapa 2 — Motor de regras e cálculos

### Módulos percorridos
`abilities.js`, `combat.js`, `dice.js` (referenciado), `equipment.js` (inspecionado em grande parte), `feats.js`, `point-buy.js` (identificado no mapa), `progression.js`, `resources.js` (assinaturas e parte do conteúdo), `spells.js` (assinaturas e conteúdo parcial), `warlock.js`, `metamagic.js`, `wild-magic.js`.

### Matriz catálogo → motor (cobertura verificada no código consultado)

| Área/efeito | Suporte encontrado | Ativação/cálculo/persistência | Lacuna ou limite |
|---|---|---|---|
| Atributos/modificadores | Funções de domínio | Cálculo de modificadores; aplicação geral depende do app | Não foi rastreado cada campo visual até o salvamento |
| Bônus de proficiência | Progressão por nível 1–20 | Cálculo puro | Não verificado em todos os usos de perícia/ataque |
| PV máximos | Dado máximo no 1º nível e média arredondada para cima depois | Fórmula em `progression.js` | Multiclasse e mudanças históricas de Constituição exigem validação ponta a ponta |
| Testes d20/ataques | Normal, vantagem/desvantagem; 1 natural erra e crítico conforme limiar | Rolagem pura; resultado inclui total/acerto/crítico | Interação e ações/reações não mapeadas completamente |
| Dano | Parser de dados e MOD, dados dobrados em crítico | Plano/rolagem de dano | Parser aceita fórmula textual; não cobre todos os tipos de efeito narrativo |
| CA | Armadura, escudo, bônus mágicos e defesa sem armadura de bárbaro/monge | Cálculo a partir de equipamento equipado e atributos | Empilhamento de bônus, efeitos temporários e exceções requerem testes adicionais |
| Equipamento/inventário | Adicionar, equipar, remover, quantidade, venda; peso e carga | Funções puras transformam personagem | Transação com saldo/compra está no PR #1, não em main; não foi validada aqui |
| Descansos/recursos | Funções de estado, gasto, descanso curto/longo, dados de vida e slots | Estado do personagem | Efeito de cada recurso catalogado não foi rastreado individualmente |
| Magias | Habilidade de conjuração, espaços, limites de seleção, fórmula de dano/cura e sumários | Seleção e cálculo parcial | Conjuração completa, concentração, componentes, duração e efeitos de controle não estão demonstrados por estes planos de dano/cura |
| Talentos | Verificação de elegibilidade | Pré-requisitos | Efeito mecânico de cada talento não comprovado no motor |
| Invocações do Bruxo | Marcos e pré-requisitos (nível, pacto, magias, subclasse, invocações anteriores) | Validação de escolhas | Ativação/execução dos efeitos das invocações não comprovada |
| Metamagia | Marcos e validação de quantidade, opções e duplicatas | Seleção | Aplicação de custo em pontos de feitiçaria e transformação da magia não comprovadas pelo módulo consultado |
| Magia Selvagem | Gatilho por d20, rolagem de tabela e seleção de resultado | Rolagem de tabela | Aplicação automática do efeito resultante e controle completo de gatilhos não comprovados |
| Raças/sub-raças/antecedentes/características | Relações e referências são carregadas/validadas parcialmente | Dados são desbloqueados pelo app | Motor genérico de efeitos não foi identificado na superfície de módulos de domínio consultada |

### Defeitos/riscos confirmados
- O motor tem funções específicas para cálculos e seleção, mas a presença de dados e seletores não demonstra execução dos efeitos. A documentação da arquitetura reconhece que efeitos raciais especiais ainda não são todos automatizados.
- `calculateArmorClass` aplica fórmulas específicas para Bárbaro e Monge quando não há armadura, e soma escudo/bônus mágicos; é necessário cobrir combinação de armadura, escudo, proficiência, requisitos de Força e itens mágicos com testes de regressão.
- `warlock.js` valida pré-requisitos de invocação, mas a validação não constitui motor de ativação das características.
- `metamagic.js` valida seleção; não há nesse módulo cálculo de custo/execução de metamagia.
- `wild-magic.js` determina resultado de tabela, mas não aplica por si só o efeito narrado/mecânico no personagem.
- Os dados de features podem conter texto sem efeito executável; a matriz acima é deliberadamente conservadora. Não foi possível mapear os 899+ registros individualmente nesta execução.

## Etapa 3 — Interface e fluxos

### Percorrido
Imports, início e final de `app.js`, inicialização, estrutura de formulários em `index.html`, renderização da lista e assinaturas dos módulos de domínio.

### Evidência disponível
A aplicação possui editor e modo de jogo; o app importa serviços para progressão, inventário, magias, recursos, metamagia, invocações e magia selvagem. O fim de `startApp` registra eventos para PV, PV temporários, gasto de dados de vida, descanso curto/longo e rolagem de dados. Em gasto de dados de vida, há tentativa de rollback em memória se `saveCharacters` falhar.

### Limites/pendências
- Não houve execução em navegador, teste de responsividade, teclado/leitor de tela, nem fluxo real de criar→salvar→reabrir→editar→jogar.
- Não foi comprovado o fluxo completo de compra→desconto de moeda→inventário→persistência na branch main. A implementação do PR #1 ainda está isolada.
- `app.js` é um arquivo monolítico de aproximadamente 307 KB, concentrando a coordenação de muitos fluxos; isso aumenta o custo de revisão e o risco de regressão.
- Acessibilidade, estados vazios, mensagens de erro, foco, filtros e coerência entre editor e jogo exigem inspeção visual/interativa não disponível nesta execução.

## Etapa 4 — Integração, testes e confiabilidade

### Comandos e resultados reais
- Leitura da árvore GitHub: concluída; 41 entradas, sem truncamento.
- Leitura de arquitetura e arquivos via API GitHub: concluída para os arquivos descritos.
- `npm test`: **não executado** (não houve checkout executável nesta sessão).
- Build: **não executado**; `package.json` não declara script de build.
- Lint/typecheck: **não executados**; não há scripts correspondentes no `package.json` consultado.
- Testes de navegador/E2E: **não executados**.
- Validação dinâmica de todos os JSONs: **não executada nesta auditoria**. O PR #2 relata validação estrutural própria de JSON, mas isso não substitui teste de aplicação.
- Documentação técnica consultada: MDN Web Storage (disponibilidade, exceções, escopo por origem, sincronismo e cotas) e GitHub Docs para GitHub Pages/Actions.

### Riscos prioritários
1. Perda aparente de fichas quando a leitura falha e retorna coleção vazia.
2. Ausência de schema/migração de personagens salvos.
3. Sem backup/sincronização remota; armazenamento exclusivamente local.
4. Ausência de autorização real para papéis de Mestre/Admin em aplicação estática.
5. Recursos catalogados podem ser apenas texto/seleção sem efeito executável.
6. Alterações concorrentes em app/testes/HTML nos PRs devem ser integradas com cuidado.

## Próximos passos recomendados

1. Criar testes de contrato/migração para fichas antigas e validação de esquema antes de endurecer o storage.
2. Fazer o carregamento expor erro de persistência separadamente de lista vazia; oferecer exportação/backup antes de qualquer migração destrutiva.
3. Definir matriz formal de tipos de efeito aceitos pelo motor e testar cada tipo com exemplos de catálogo.
4. Separar o app monolítico em controladores de editor, modo de jogo, inventário, magias e recursos, com testes de integração.
5. Integrar os PRs #1 e #2 somente após revisão de conflito; reexecutar a suíte na árvore combinada.
6. Adicionar testes de navegador para criar/editar/salvar/recarregar, compra e venda, descanso, slots, equipar/desequipar e efeitos ativos.

## Fontes técnicas

- MDN — Using the Web Storage API: https://developer.mozilla.org/en-US/docs/Web/API/Web_Storage_API/Using_the_Web_Storage_API
- MDN — Storage quotas and eviction criteria: https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria
- MDN — Window.localStorage: https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage
- GitHub Docs — Deploying your website automatically / GitHub Pages: https://docs.github.com/en/get-started/start-your-journey/deploying-your-website-automatically

## Status

**Auditoria técnica parcial, não certificada como completa.** As quatro etapas foram organizadas e percorridas no nível de arquitetura/módulos, mas não foi possível executar o código, percorrer integralmente o monólito nem validar todos os fluxos e efeitos. Nenhuma correção funcional foi feita nesta branch; este commit registra achados verificáveis e pendências para uma rodada com checkout e execução real.
