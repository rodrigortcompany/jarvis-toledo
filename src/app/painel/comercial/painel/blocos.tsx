// Blocos do Painel Comercial. Cada um recebe números PRONTOS e só desenha.
// Nenhuma conta aqui: quem calcula é `src/domain/painel-comercial`.

import { Card, Tabela, Td, Th, Vazio } from '@/components/ui'
import { fmtNum } from '@/lib/data'
import type {
  AtividadePorUsuarioFunil,
  AtividadesBI,
  DesempenhoVendedora,
  EtapaFunilBI,
  MotivoPerdaBI,
  ProgressaoBI,
} from '@/domain/painel-comercial'

/** Título + explicação. A explicação não é enfeite: dois blocos daqui contam
 *  coisas parecidas e diferentes, e sem a frase viram "bug" todo mês. */
function Bloco({ titulo, nota, children }: { titulo: string; nota?: string; children: React.ReactNode }) {
  return (
    <Card className="p-4">
      <h2 className="text-sm font-bold uppercase tracking-wide text-gray-700">{titulo}</h2>
      {nota && <p className="mb-3 mt-0.5 text-xs text-gray-500">{nota}</p>}
      {children}
    </Card>
  )
}

const rotuloDe = (etapas: Map<string, string>, chave: string) => etapas.get(chave) ?? chave

export function BlocoFunil({ linhas, etapas }: { linhas: EtapaFunilBI[]; etapas: Map<string, string> }) {
  // `saudeDoFunil` devolve uma linha por etapa aberta mesmo sem negócio nenhum,
  // então `length === 0` diria "sem etapa cadastrada", não "sem negócio". E somar
  // aqui seria conta na tela — o que esta arquitetura existe para não ter.
  const semNegocio = linhas.every((l) => l.negocios === 0)
  return (
    <Bloco titulo="Saúde do funil" nota="Foto de AGORA: onde os negócios abertos estão parados. Ganho e perdido já saíram.">
      {semNegocio ? (
        <Vazio msg="Nenhum negócio aberto." />
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Etapa</Th>
              <Th className="text-right">Negócios</Th>
              <Th className="text-right">Valor</Th>
              <Th className="text-right">Fatia</Th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.etapa} className="hover:bg-gray-50">
                <Td className="font-medium">{rotuloDe(etapas, l.etapa)}</Td>
                <Td className="text-right tabular-nums">{l.negocios}</Td>
                <Td className="text-right tabular-nums">R$ {fmtNum(l.valor)}</Td>
                <Td className="text-right tabular-nums text-gray-500">{fmtNum(l.fatia)}%</Td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}
    </Bloco>
  )
}

export function BlocoDesempenho({
  linhas,
  nomes,
}: {
  linhas: DesempenhoVendedora[]
  nomes: Map<string, string>
}) {
  return (
    <Bloco
      titulo="Desempenho por vendedora"
      nota="Faturamento é pedido liberado; ganhos são o que ela fechou no funil. Divergem, e está certo. A coluna R$/atividade usa só tarefa marcada à mão — o KPI do topo inclui também as ligações com duração, então os dois não somam."
    >
      {linhas.length === 0 ? (
        <Vazio msg="Ainda sem histórico no período." />
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Vendedora</Th>
              <Th className="text-right">Ganhos</Th>
              <Th className="text-right">Perdidos</Th>
              <Th className="text-right">Conversão</Th>
              <Th className="text-right">Faturado</Th>
              <Th className="text-right">R$/atividade</Th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.vendedor_id} className="hover:bg-gray-50">
                <Td className="font-medium">{nomes.get(l.vendedor_id) ?? '—'}</Td>
                <Td className="text-right tabular-nums">{l.ganhos}</Td>
                <Td className="text-right tabular-nums">{l.perdidos}</Td>
                <Td className="text-right tabular-nums">{fmtNum(l.conversao)}%</Td>
                <Td className="text-right tabular-nums">R$ {fmtNum(l.faturado)}</Td>
                <Td className="text-right tabular-nums text-gray-500">R$ {fmtNum(l.valorPorAtividade)}</Td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}
    </Bloco>
  )
}

export function BlocoPerdas({ linhas }: { linhas: MotivoPerdaBI[] }) {
  return (
    <Bloco titulo="Por que perdemos" nota="Só negócios marcados como perdidos no período.">
      {linhas.length === 0 ? (
        <Vazio msg="Nenhuma perda registrada no período." />
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Motivo</Th>
              <Th className="text-right">Negócios</Th>
              <Th className="text-right">Valor</Th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.motivo} className="hover:bg-gray-50">
                <Td className="font-medium">{l.motivo}</Td>
                <Td className="text-right tabular-nums">{l.negocios}</Td>
                <Td className="text-right tabular-nums">R$ {fmtNum(l.valor)}</Td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}
    </Bloco>
  )
}

export function BlocoAtividades({ dados }: { dados: AtividadesBI }) {
  return (
    <Bloco
      titulo="Atividades"
      nota={`${dados.verificaveis} verificada(s) pela central de ligações · ${dados.concluidas} marcada(s) à mão`}
    >
      {dados.porTipo.length === 0 ? (
        <Vazio msg="Ainda sem histórico no período." />
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Tipo</Th>
              <Th className="text-right">Concluídas</Th>
              <Th className="text-right">Planejadas</Th>
            </tr>
          </thead>
          <tbody>
            {dados.porTipo.map((l) => (
              <tr key={l.tipo} className="hover:bg-gray-50">
                <Td className="font-medium">{l.tipo}</Td>
                <Td className="text-right tabular-nums">{l.concluidas}</Td>
                <Td className="text-right tabular-nums text-gray-500">{l.planejadas}</Td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}
    </Bloco>
  )
}

export function BlocoProgressao({
  linhas,
  avancaram,
  etapas,
}: {
  linhas: ProgressaoBI[]
  avancaram: number
  etapas: Map<string, string>
}) {
  return (
    <Bloco
      titulo="Progressão e avanço"
      nota={`${avancaram} negócio(s) avançaram no período. A tabela conta PASSAGENS: um negócio que percorreu quatro etapas aparece quatro vezes.`}
    >
      {linhas.length === 0 ? (
        <Vazio msg="Ainda sem histórico no período." />
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Etapa alcançada</Th>
              <Th className="text-right">Vezes</Th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.etapa} className="hover:bg-gray-50">
                <Td className="font-medium">{rotuloDe(etapas, l.etapa)}</Td>
                <Td className="text-right tabular-nums">{l.vezes}</Td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}
    </Bloco>
  )
}

export function BlocoAtividadesPorFunil({
  linhas,
  nomes,
}: {
  linhas: AtividadePorUsuarioFunil[]
  nomes: Map<string, string>
}) {
  return (
    <Bloco titulo="Atividades por pessoa e funil" nota="Novo = prospecção. Recorrência = cliente que já compra.">
      {linhas.length === 0 ? (
        <Vazio msg="Ainda sem histórico no período." />
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Pessoa</Th>
              <Th>Funil</Th>
              <Th className="text-right">Concluídas</Th>
              <Th className="text-right">Planejadas</Th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={`${l.usuario_id}|${l.funil}`} className="hover:bg-gray-50">
                <Td className="font-medium">{nomes.get(l.usuario_id) ?? l.usuario_id}</Td>
                <Td className="text-gray-500">{l.funil}</Td>
                <Td className="text-right tabular-nums">{l.concluidas}</Td>
                <Td className="text-right tabular-nums text-gray-500">{l.planejadas}</Td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}
    </Bloco>
  )
}
