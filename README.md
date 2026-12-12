# Ficha RPG

Projeto de ficha de personagem para RPG, desenvolvido como site estático e organizado em módulos.

## Objetivo

Manter interface, lógica e conteúdo separados. Acrescentar regras ou opções não deve exigir apagar funcionalidades existentes nem reescrever a página inteira.

## Estrutura atual

- `index.html`: estrutura da interface.
- `assets/css/styles.css`: aparência e responsividade.
- `assets/js/main.js`: ponto de entrada.
- `assets/js/core/`: carregamento de catálogos, armazenamento e coordenação da aplicação.
- `assets/js/domain/`: regras de domínio independentes da interface (atributos, raças e progressão).
- `assets/js/ui/`: funções de renderização da interface.
- `data/races.json`: raças-base.
- `data/subraces.json`: sub-raças vinculadas a uma raça por `raceId`.
- `data/classes.json`: classes e, futuramente, referências à progressão.
- `data/backgrounds.json`: antecedentes.
- `data/subclasses.json`: subclasses.
- `data/features.json`: características reutilizáveis.
- `data/rules.json`: parâmetros globais das regras.

## Raças e sub-raças

O campo de sub-raça só aparece quando a raça selecionada possui opções vinculadas. A escolha pode ser obrigatória ou opcional conforme `subracePolicy`; raças sem sub-raças não exibem esse campo. Consulte `docs/ARCHITECTURE.md`.

## Estado do conteúdo

Os catálogos ainda não receberam as opções e regras completas. Essa separação é intencional: primeiro preparamos a estrutura para não misturar dados com a interface; depois cadastramos e verificamos o conteúdo de jogo.

## Como executar

O projeto usa módulos JavaScript e carrega arquivos JSON por `fetch`. Portanto, deve ser servido por HTTP, não aberto diretamente como arquivo `file://`.

- Publicado: abrir pelo endereço do GitHub Pages.
- Local: usar um servidor local, como a opção de servidor/preview do editor de código.

## Testes

Execute `npm test` com Node.js 22 ou superior para validar os cálculos de atributos e progressão. O GitHub Actions executa os testes automaticamente em cada envio para a ramificação principal.

## Salvamento

A versão inicial salva fichas em `localStorage` no navegador/aparelho atual. Isso não sincroniza automaticamente entre dispositivos. Sincronização online exige um backend e será uma etapa separada.

## Publicação no GitHub Pages

A publicação está configurada na branch principal do repositório e na pasta raiz. Alterações enviadas para essa branch serão publicadas pelo GitHub Pages.

## Regra de manutenção

1. Antes de alterar um módulo, ler sua versão atual.
2. Modificar somente os arquivos necessários.
3. Preservar funcionalidades já implementadas.
4. Atualizar a documentação quando a arquitetura mudar.
5. Verificar os fluxos afetados antes de considerar uma alteração concluída.
