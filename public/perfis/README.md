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
| `TM40/1100`     | `tm40-1100.png`      | ⚠️ ainda não enviado             |

## Enquanto o arquivo não existe

O componente cai no desenho SVG antigo. Nada quebra — mas o desenho genérico
não tem as cotas nem a norma, então some assim que a imagem real entrar.

## Formato

PNG com fundo branco ou transparente, como vieram. Não redimensionar: o
componente ajusta pela largura e a cota precisa continuar legível no papel.
