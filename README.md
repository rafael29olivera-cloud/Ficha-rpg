# Ficha RPG

Projeto de ficha de personagem para RPG, desenvolvido como site estático e organizado em módulos.

## Objetivo

Manter interface, lógica e conteúdo separados. Acrescentar regras ou opções não deve exigir apagar funcionalidades existentes nem reescrever a página inteira.

## Estrutura atual

- `index.html`: estrutura da interface.
- `assets/css/styles.css`: aparência e responsividade.
- `assets/js/main.js`: ponto de entrada.
- `assets/js/core/`: carregamento de catálogos, armazenamento e coordenação da aplicação.
- `assets/js/ui/`: funções de renderização da interface.
- `data/`: catálogos JSON de conteúdo.

## Estado desta versão

Esta é a fundação técnica. Os catálogos de raças, classes e antecedentes estão intencionalmente vazios. Nenhuma regra de edição específica foi presumida nesta etapa. O conteúdo de jogo será inserido em módulos próprios e validado antes de ser tratado como concluído.

## Como executar

O projeto usa módulos JavaScript e carrega arquivos JSON por `fetch`. Portanto, deve ser servido por HTTP, não aberto diretamente como arquivo `file://`.

- Publicado: abrir pelo endereço do GitHub Pages.
- Local: usar um servidor local, como a opção de servidor/preview do editor de código.

## Salvamento

A versão inicial salva fichas em `localStorage` no navegador/aparelho atual. Isso não sincroniza automaticamente entre dispositivos. Sincronização online exige um backend e será uma etapa separada.

## Publicação no GitHub Pages

No repositório, abrir **Settings → Pages** e configurar **Deploy from a branch**, escolhendo a branch `main` e a pasta `/ (root)`.

## Regra de manutenção

1. Antes de alterar um módulo, ler sua versão atual.
2. Modificar somente os arquivos necessários.
3. Preservar funcionalidades já implementadas.
4. Atualizar este README e a documentação quando a arquitetura mudar.
5. Testar o fluxo afetado antes de considerar uma alteração concluída.
