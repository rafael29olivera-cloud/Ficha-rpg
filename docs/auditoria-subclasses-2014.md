# Auditoria de subclasses — D&D 5e (regras 2014)

## Escopo
Esta auditoria mantém o projeto no conjunto de regras D&D 5e de 2014. Unearthed Arcana, conteúdo de terceiros e subclasses exclusivas do Livro do Jogador 2024 não são tratadas como opções oficiais de 2014. Reimpressões são contabilizadas uma vez, pela versão de origem mais relevante.

## Estado verificado no catálogo
- 13 classes cadastradas (incluindo Artífice).
- 50 subclasses cadastradas.
- 566 características cadastradas.
- Todas as referências `featureIds` das 50 subclasses existentes resolvem para uma característica em `data/features.json`.
- A progressão básica do Livro do Jogador 2014 está representada para as 12 classes originais; o Artífice tem as quatro especializações de Eberron/Tasha.

## Cobertura confirmada por classe

| Classe | Opções atuais | Observação |
|---|---:|---|
| Bárbaro | 2 | Furioso e Guerreiro Totêmico (PHB 2014) |
| Bardo | 2 | Conhecimento e Bravura (PHB 2014) |
| Clérigo | 7 | Os sete domínios do PHB 2014 |
| Druida | 2 | Terra e Lua (PHB 2014) |
| Guerreiro | 3 | Campeão, Mestre de Batalha e Cavaleiro Arcano (PHB 2014) |
| Monge | 3 | Mão Aberta, Sombra e Quatro Elementos (PHB 2014) |
| Paladino | 3 | Devoção, Anciões e Vingança (PHB 2014) |
| Patrulheiro | 2 | Caçador e Mestre das Feras (PHB 2014) |
| Ladino | 3 | Ladrão, Assassino e Trapaceiro Arcano (PHB 2014) |
| Feiticeiro | 2 | Linhagem Dracônica e Magia Selvagem (PHB 2014) |
| Bruxo | 9 | PHB, Xanathar, Tasha, Van Richten e Sword Coast |
| Mago | 8 | As oito escolas do PHB 2014 |
| Artífice | 4 | Alquimista, Armeiro, Artilheiro e Ferreiro de Batalha |

## Lacunas confirmadas — Xanathar's Guide to Everything
As opções abaixo não aparecem no catálogo atual:

- **Bárbaro:** Guardião Ancestral; Arauto da Tempestade; Zelote.
- **Bardo:** Glamour; Espadas; Sussurros.
- **Clérigo:** Forja; Túmulo.
- **Druida:** Sonhos; Pastor.
- **Guerreiro:** Arqueiro Arcano; Cavaleiro; Samurai.
- **Monge:** Mestre Embriagado; Kensei; Alma Solar.
- **Paladino:** Conquista; Redenção.
- **Patrulheiro:** Perseguidor Sombrio; Andarilho do Horizonte; Matador de Monstros.
- **Ladino:** Inquisitivo; Mestre da Intriga; Batedor; Espadachim.
- **Feiticeiro:** Alma Divina; Magia das Sombras; Feitiçaria da Tempestade.
- **Mago:** Magia Bélica.

As opções Celestial e Lâmina Maldita do Bruxo já estão presentes.

## Lacunas confirmadas — Tasha's Cauldron of Everything
As opções abaixo não aparecem no catálogo atual:

- **Bárbaro:** Caminho da Besta; Caminho da Magia Selvagem.
- **Bardo:** Criação; Eloquência.
- **Clérigo:** Ordem; Paz; Crepúsculo.
- **Druida:** Esporos; Estrelas; Fogo Selvagem.
- **Guerreiro:** Guerreiro Psiônico; Cavaleiro Rúnico.
- **Monge:** Misericórdia; Eu Astral.
- **Paladino:** Glória; Sentinelas.
- **Patrulheiro:** Andarilho Feérico; Enxame.
- **Ladino:** Fantasma; Lâmina Psíquica.
- **Feiticeiro:** Mente Aberrante; Alma Mecânica.
- **Mago:** Canto das Lâminas; Ordem dos Escribas.

As opções Gênio e Insondável do Bruxo e Armeiro do Artífice já estão presentes.

## Pendências de fontes adicionais
O catálogo também precisa de uma passagem dedicada pelos livros que não são Xanathar/Tasha, incluindo Guia de Aventureiros da Costa da Espada, Guia de Guildmasters para Ravnica, Eberron, Explorer's Guide to Wildemount, Mythic Odysseys of Theros, Van Richten, Fizban e outros suplementos oficiais com opções de subclasse. Não se deve tratar subclasses de cenário como universais sem indicar a fonte.

## Critérios para considerar uma subclasse concluída
1. Opção cadastrada com classe, livro de origem e nível correto de seleção.
2. Todas as características nos níveis oficiais, com descrições em português e IDs válidos.
3. Escolhas obrigatórias e opcionais modeladas separadamente, com opções e níveis de desbloqueio.
4. Magias adicionais, proficiências, recursos, usos, custos e recuperação conectados à ficha quando aplicável.
5. Testes automatizados para progressão, escolhas e referências; verificação visual no editor e na ficha de jogo.

> **Importante:** esta auditoria é um inventário de cobertura, não declara as opções ausentes como implementadas. As lacunas acima precisam ser adicionadas com suas características e regras; não serão preenchidas com entradas vazias ou descrições genéricas.
