# Integração Supabase — Ficha RPG

## Arquivos preparados

- assets/js/core/supabase.js: cliente Supabase com a URL e a chave publishable do projeto.
- supabase/migrations/20261227000100_initial_campaign_tables.sql: estrutura do banco e políticas de acesso.

## O que esta migração cria

- Campanhas e participantes com papéis de Mestre (gm) e jogador (player).
- Convites armazenados como hash SHA-256 e uma função segura para resgatá-los.
- Fichas associadas a uma campanha e ao jogador responsável.
- Encontros, combatentes, efeitos, solicitações de ação e registro público de eventos.
- Uma tabela separada para PV, CA, resistências, vulnerabilidades, imunidades e estatísticas secretas dos combatentes.
- Políticas RLS para separar o acesso do Mestre e dos jogadores.
- Publicação Realtime das tabelas usadas pela mesa, quando supabase_realtime estiver disponível.

## Como aplicar no Supabase

1. Abra o painel do projeto Ecádia.
2. No menu lateral, abra SQL Editor.
3. Escolha New query.
4. Abra o arquivo da migração no GitHub, copie todo o conteúdo e cole no editor SQL.
5. Toque em Run.
6. Se aparecer erro, pare e envie uma captura da mensagem. Não execute pedaços aleatórios nem apague tabelas para tentar corrigir.

A migração foi adicionada ao repositório, mas ainda NÃO foi executada no banco. O GitHub Pages não executa SQL por conta própria.

## Proteção dos dados

A RLS é ativada em todas as tabelas desta migração e os privilégios de anon e authenticated são explicitamente ajustados. As funções de autorização ficam no schema private, usam search_path vazio e qualificam os objetos por schema. A função de resgate de convite verifica a sessão e só pode ser executada por usuários autenticados.

A tabela combatant_secrets é separada da tabela pública combatants. Isso é necessário porque RLS filtra linhas, não colunas. Nunca coloque PV ou estatísticas secretas de NPC em combatants, combat_effects ou combat_events.public_data.

## Limite desta etapa

Esta é a fundação do banco, não a mesa virtual pronta. A ficha ainda salva localmente no navegador. Ainda será necessário:

1. configurar autenticação e as contas do Mestre/jogadores;
2. criar o fluxo de criação e resgate de convites no site;
3. conectar o salvamento local ao banco sem perder fichas existentes;
4. implementar uma função de servidor para validar pedidos de ataque, magia, resistência e dano;
5. sincronizar a interface usando Realtime e testar com contas separadas.

O navegador poderá enviar um pedido de ataque, mas não deverá decidir sozinho que acertou nem quanto dano foi aplicado. O servidor precisa consultar a CA e os dados privados do alvo, aplicar resistências, vulnerabilidades e imunidades, e só então gravar o resultado público e os detalhes privados.

## Verificações após executar

No SQL Editor, estas consultas devem listar as tabelas principais e confirmar que RLS está ligado:

```sql
select tablename, rowsecurity
from pg_catalog.pg_tables
where schemaname = 'public'
  and tablename in (
    'campaigns', 'campaign_members', 'campaign_invites',
    'characters', 'encounters', 'combatants', 'combatant_secrets',
    'combat_effects', 'combat_action_requests',
    'combat_events', 'combat_event_secrets'
  )
order by tablename;
```

```sql
select tablename
from pg_catalog.pg_publication_tables
where pubname = 'supabase_realtime'
  and schemaname = 'public'
order by tablename;
```
