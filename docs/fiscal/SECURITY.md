# Segurança — Módulo Fiscal

## Certificado digital A1

**Regras absolutas (prompt §17):**

| Nunca | Por quê |
|---|---|
| Gravar senha em log | log é lido por muita gente e vai para serviço externo |
| Colocar certificado no repositório | repositório é copiado, clonado e fica no histórico para sempre |
| Colocar segredo no código | mesmo motivo, e vaza em build |
| Retornar a senha pela API | não existe caso de uso legítimo |
| Expor certificado a usuário sem permissão | assinar nota é assinar em nome da empresa |

**Como fica:** `toledo_fiscal_certificados` guarda **metadado** (validade,
estabelecimento, ambiente) e uma **referência** ao segredo. O `.pfx` e a senha
vivem no cofre de variáveis de ambiente do Vercel, segregados por estabelecimento.

O `.gitignore` do projeto precisa barrar `*.pfx`, `*.p12`, `*.cer`, `*.key`
**antes** de o primeiro certificado existir — depois é tarde.

**Alerta de vencimento:** certificado vencido derruba a emissão sem aviso. Aviso
em 30, 15 e 7 dias, no mesmo canal dos avisos que o sistema já tem.

## Imutabilidade fiscal

Documento autorizado, XML, evento e auditoria **não podem ser apagados por
operação comum** (prompt §26).

> ⚠️ Hoje o sistema não tem essa proteção. RLS está ligada em todas as tabelas
> `toledo_*`, mas **sem policy**, e o acesso é por service role — ou seja, um
> `delete` no código chega no banco sem resistência.
>
> Recomendação: `REVOKE DELETE, UPDATE` nas tabelas fiscais e alteração só por
> função `SECURITY DEFINER` com motivo. Ver
> [DATABASE_MODEL.md](./DATABASE_MODEL.md).

## Permissões

O projeto já tem o mecanismo certo: papel + **tela** (cargos configuráveis por
tela, `exigirTelaDaRota`). O fiscal entra nesse mesmo mecanismo.

| Tela proposta | Quem deveria ver |
|---|---|
| `/painel/fiscal/cadastros` | fiscal, admin |
| `/painel/fiscal/entradas` | fiscal, financeiro, admin |
| `/painel/fiscal/documentos` | fiscal, financeiro, admin |
| `/painel/fiscal/apuracao` | fiscal, admin |
| `/painel/fiscal/certificados` | **admin apenas** |

> Segue a fronteira que o sistema já respeita: `producao` e `motorista` não veem
> valor. A folha de produção e o romaneio nunca mostram preço — o fiscal não
> muda isso.

## Ambientes

Homologação e produção **separados por estabelecimento**, com o ambiente gravado
no documento. Nota de homologação jamais pode ser contada como fiscal.

> Regra do prompt (§25): código de homologação não se mistura com produção.

## Dados de produção em teste

Proibido. Teste usa massa própria e mock de SEFAZ — nunca o ambiente real
(prompt §24).
