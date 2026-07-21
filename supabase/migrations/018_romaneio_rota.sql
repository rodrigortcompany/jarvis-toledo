-- 018_romaneio_rota.sql — resultado da rota otimizada da carga (OSRM/OpenStreetMap).
-- A ordem das paradas é gravada em toledo_romaneio_pedidos.ordem; aqui ficam o
-- resumo (km, minutos) e quando foi otimizada. Pedágio/diesel: fora do escopo (grátis).
alter table public.toledo_romaneios add column if not exists rota_km numeric;
alter table public.toledo_romaneios add column if not exists rota_min integer;
alter table public.toledo_romaneios add column if not exists rota_otimizada_em timestamptz;
