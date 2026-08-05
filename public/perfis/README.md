# Desenhos técnicos dos perfis

As imagens que o Rodrigo mandou em 05/08/2026 — os desenhos com cotas e a norma
NBR de cada perfil. **Usar exatamente esses arquivos**, não recriar em SVG:
"não quero que crie outro, use exatamente como estou mandando".

## Nomes dos arquivos

O nome sai da MÁQUINA, com `/` virando `-` e tudo em minúsculo. É assim que o
componente encontra a imagem sem precisar de tabela de-para.

| Máquina (banco) | Arquivo aqui         | Desenho enviado                  |
|-----------------|----------------------|----------------------------------|
| `TM17/980`      | `tm17-980.png`       | Telha Ondulada – TM 17/980       |
| `TM25/1020`     | `tm25-1020.png`      | Telha Trapezoidal – TM 25/1020   |
| `TM40/980`      | `tm40-980.png`       | Telha Trapezoidal – TM 40/980    |
| `TM40/1020`     | `tm40-1020.png`      | Telha Trapezoidal – TM 40/1020   |
| `TM100/952`     | `tm100-952.png`      | Telha Trapezoidal – TM 100/952   |
| `TM40/1100`     | `tm40-1100.png`      | ⚠️ FALTA — não existe no site    |

## De onde vieram

Da própria biblioteca de mídia do site da Toledo (toledometais.com), apontado
pelo Rodrigo em 05/08/2026. Achados via `wp-json/wp/v2/media` — três deles
estão nomeados pela MEDIDA, não pelo modelo, e por isso não apareciam numa
busca por "perfil":

| Arquivo no site              | Perfil        |
|------------------------------|---------------|
| `medidas-1120-980.jpg`       | TM 17/980     |
| `medidas-1068-1020.jpg`      | TM 25/1020    |
| `medidas-1050-980.jpg`       | TM 40/980     |
| `PERFIL-40X1020-v2-1.jpg`    | TM 40/1020    |
| `telha-trapezio-100-v2-1.jpg`| TM 100/952    |

Cada um foi CONFERIDO contra o desenho que o Rodrigo mandou, cota por cota,
antes de entrar. Convertidos para PNG com `sips` — copiar um JPEG com extensão
`.png` faria o servidor anunciar o tipo errado.

## Enquanto o arquivo não existe

O componente cai no desenho SVG antigo. Nada quebra — mas o desenho genérico
não tem as cotas nem a norma, então some assim que a imagem real entrar.

## Formato

PNG com fundo branco ou transparente, como vieram. Não redimensionar: o
componente ajusta pela largura e a cota precisa continuar legível no papel.
