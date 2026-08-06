-- CREDENCIAIS DE INTEGRAÇÃO, editáveis pelo admin.
--
-- Rodrigo (06/08/2026): "deixa algum lugar em Configurações do sistema (ADM
-- somente) pra colocar os tokens, acesso, etc".
--
-- ⚠️ SEGREDO NO BANCO É UM TRADE-OFF CONSCIENTE. Variável de ambiente é mais
-- segura (não vaza por SQL, não aparece em backup, não trafega em query), mas
-- exige acesso ao Vercel a cada troca de token — e quem opera o sistema não
-- tem, nem deveria ter. A troca fica com estas defesas:
--   · só admin abre a tela (guard no servidor, não no menu)
--   · o valor NUNCA volta para a tela — a leitura devolve os últimos 4 dígitos
--   · RLS ligada sem policy: só o service role do servidor lê
--   · toda gravação passa por auditar()
-- O env continua funcionando como fallback, então quem já configurou lá não
-- precisa mexer.

create table if not exists toledo_integracoes (
  id int primary key default 1 check (id = 1),
  api4com_token text,
  api4com_webhook_secret text,
  api4com_ativo boolean not null default false,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid
);

insert into toledo_integracoes (id) values (1) on conflict (id) do nothing;

comment on table toledo_integracoes is
  'Credenciais de integração. NUNCA devolver o segredo para a tela — só os últimos dígitos.';
