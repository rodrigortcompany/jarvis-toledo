-- 015_enderecos_geo.sql — coordenadas de entrega pro mapa + otimização de rota.
-- Provider atual: Nominatim/OpenStreetMap (grátis). Trocável pro Google depois.
alter table public.toledo_enderecos add column if not exists lat numeric;
alter table public.toledo_enderecos add column if not exists lng numeric;
alter table public.toledo_enderecos add column if not exists geocode_em timestamptz;
