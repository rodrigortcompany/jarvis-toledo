// /painel/orcamentos/importar — CAMINHO CANÔNICO. Importar PDF do ERP gera
// ORÇAMENTO, não pedido: a rota tem que acender a aba certa no menu.
import { TelaImportarOrcamento } from '@/app/painel/pedidos/importar/tela'

export default async function ImportarOrcamentoPage() {
  return <TelaImportarOrcamento />
}
