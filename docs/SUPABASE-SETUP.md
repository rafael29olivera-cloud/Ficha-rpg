# Preparação da integração Supabase

O projeto Supabase está definido em `assets/js/core/supabase.js`. O módulo carrega o cliente JavaScript sob demanda e mantém a configuração fora dos módulos de regras de D&D.

## Situação atual

- A Ficha RPG ainda usa `localStorage` para salvar personagens no aparelho.
- O módulo Supabase foi preparado, mas ainda não foi conectado ao fluxo de salvamento.
- Nenhuma ficha é enviada ao banco nesta etapa.
- A sincronização da Mesa depende da criação das tabelas, autenticação e políticas de segurança (RLS).

## Segurança

A chave `sb_publishable_` pode ser usada no código do navegador. Ela não concede, por si só, permissão irrestrita aos dados: o acesso precisa ser protegido por RLS e permissões adequadas. Nunca colocar uma chave `sb_secret_`, `service_role` ou a senha do banco neste repositório.

## Próximas etapas

1. Criar no Supabase a estrutura de campanhas, participantes, personagens e encontros.
2. Configurar autenticação para Mestre e jogadores.
3. Aplicar políticas RLS que separem dados próprios do jogador e informações privadas do Mestre (por exemplo, PV e estatísticas ocultas de inimigos).
4. Integrar o salvamento e a atualização em tempo real sem remover o armazenamento local como recuperação.
5. Testar ataque, acerto/erro, dano e atualização de PV com duas contas diferentes.

A Mesa só deve ser considerada sincronizada depois que essas etapas forem concluídas e testadas.
