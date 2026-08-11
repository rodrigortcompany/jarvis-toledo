// Blocos dos Relatórios Comerciais. Cada um recebe números PRONTOS e só desenha.
// Nenhuma conta aqui: quem calcula é `src/domain/painel-comercial`.
//
// FORMATO: os prints do Pipedrive que o Kaique mandou em 10/08/2026 — barra
// empilhada, pizza, barra por pessoa. Antes eram tabelas; ele foi explícito
// que tinha que ficar igual ao que ele já lê.

import { Card, Tabela, Td, Th, Vazio } from '@/components/ui'
import { BarrasEmpilhadas, BarrasHEmpilhadas, BarrasV, Rosca, type Ponto } from '@/components/graficos'
import { fmtNum } from '@/lib/data'
import type {
  AtividadePorUsuarioFunil,
  AtividadesBI,
  DesempenhoVendedora,
  EtapaFunilBI,
  MotivoPerdaBI,
  NegociosPorSituacao,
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

/** Paleta cíclica para listas de tamanho variável (etapas, motivos, tipos). */
const TONS = ['vermelho', 'amarelo', 'azul', 'verde', 'roxo', 'laranja', 'ouro', 'cinza'] as const
const tomPorIndice = (i: number) => TONS[i % TONS.length]

/**
 * ABERTO / PERDIDO / GANHO — o "Novo relatório de desempenho de negócio".
 *
 * A régua dos 10% é pedido do Kaique (07 e 10/08/2026): ele considera 10% de
 * conversão o patamar de excelência. É o ÚNICO julgamento de qualidade da tela,
 * e está aqui porque ele pediu duas vezes — o resto continua número cru.
 */
export function BlocoSituacao({ dados, conversao }: { dados: NegociosPorSituacao; conversao: number | null }) {
  const series: Ponto[] = [
    { rotulo: 'Aberto', valor: dados.abertos, tom: 'azul' },
    { rotulo: 'Perdido', valor: dados.perdidos, tom: 'vermelho' },
    { rotulo: 'Ganho', valor: dados.ganhos, tom: 'verde' },
  ]
  // `null` = nada fechou no período. Não há taxa para julgar contra a régua —
  // e um selo 'abaixo de 10%' aí acusaria o time por um mês que não mediu nada.
  const excelente = conversao != null && conversao >= 10
  return (
    <Bloco
      titulo="Desempenho de negócio"
      nota="Aberto é foto de AGORA; ganho e perdido são do período. Somar os três não dá o total do mês."
    >
      <div className="mb-3 flex items-center gap-2">
        <span className="text-xs text-gray-500">Saúde do funil:</span>
        <span className="tnum text-sm font-bold text-grafite">{conversao != null ? `${fmtNum(conversao)}%` : '—'}</span>
        {conversao != null && (
          <span
            className={
              excelente
                ? 'rounded-full bg-verde-claro px-2 py-0.5 text-[10px] font-bold text-verde-escuro'
                : 'rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-bold text-gray-500'
            }
            title="Patamar definido pelo Kaique: 10% de conversão é excelente."
          >
            {excelente ? 'excelente (≥ 10%)' : 'abaixo de 10%'}
          </span>
        )}
        {conversao == null && <span className="text-xs text-gray-400">nada fechou no período</span>}
      </div>
      <BarrasEmpilhadas series={series} />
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
    <Bloco titulo="Desempenho por vendedora" nota="Faturamento é pedido liberado; ganhos são o que ela fechou no funil. Divergem, e está certo. A coluna R$/atividade usa só tarefa marcada à mão — o KPI do topo inclui também as ligações com duração, então os dois não somam.">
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
                {/* `null` = nada fechou no período dela. `fmtNum(null)` já devolve '—',
                    então concatenar o % imprimiria o literal "—%". */}
                <Td className="text-right tabular-nums">{l.conversao != null ? `${fmtNum(l.conversao)}%` : '—'}</Td>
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

/** Motivo de perda — PIZZA, como no print "Motivo de perda Funil Tráfego". */
export function BlocoPerdas({ linhas }: { linhas: MotivoPerdaBI[] }) {
  const dados: Ponto[] = linhas.map((l, i) => ({ rotulo: l.motivo, valor: l.negocios, tom: tomPorIndice(i) }))
  return (
    <Bloco titulo="Por que perdemos" nota="Só negócios marcados como perdidos no período.">
      {linhas.length === 0 ? <Vazio msg="Nenhuma perda registrada no período." /> : <Rosca dados={dados} />}
    </Bloco>
  )
}

/**
 * Atividades CONCLUÍDAS e PLANEJADAS — duas barras lado a lado, como o print
 * "Atividades concluídas e planejadas", com a quebra por tipo em cada uma.
 *
 * São duas barras e não uma empilhada de propósito: concluída e planejada não
 * se somam num total que signifique algo — uma é trabalho feito, a outra é
 * fila. Empilhar sugeriria "total de atividades", que ninguém pede.
 */
export function BlocoAtividades({ dados }: { dados: AtividadesBI }) {
  const feitas: Ponto[] = dados.porTipo.map((l, i) => ({ rotulo: l.tipo, valor: l.concluidas, tom: tomPorIndice(i) }))
  const aFazer: Ponto[] = dados.porTipo.map((l, i) => ({ rotulo: l.tipo, valor: l.planejadas, tom: tomPorIndice(i) }))
  return (
    <Bloco
      titulo="Atividades concluídas e planejadas"
      nota={`${dados.verificaveis} verificada(s) pela central de ligações · ${dados.concluidas} marcada(s) à mão`}
    >
      {dados.porTipo.length === 0 ? (
        <Vazio msg="Ainda sem histórico no período." />
      ) : (
        <div className="grid grid-cols-2 gap-4">
          <div>
            <p className="mb-2 text-center text-[11px] font-bold uppercase tracking-wide text-gray-500">Concluídas</p>
            <BarrasEmpilhadas series={feitas} total={String(dados.concluidas)} altura={140} />
          </div>
          <div>
            <p className="mb-2 text-center text-[11px] font-bold uppercase tracking-wide text-gray-500">Planejadas</p>
            <BarrasEmpilhadas series={aFazer} total={String(dados.planejadas)} altura={140} />
          </div>
        </div>
      )}
    </Bloco>
  )
}

/** Progressão — empilhado por etapa alcançada, como "Progresso de negócio". */
export function BlocoProgressao({
  linhas,
  avancaram,
  etapas,
}: {
  linhas: ProgressaoBI[]
  avancaram: number
  etapas: Map<string, string>
}) {
  const series: Ponto[] = linhas.map((l, i) => ({ rotulo: rotuloDe(etapas, l.etapa), valor: l.vezes, tom: tomPorIndice(i) }))
  return (
    <Bloco
      titulo="Progresso de negócio"
      nota={`${avancaram} negócio(s) avançaram no período. A barra conta PASSAGENS: um negócio que percorreu quatro etapas aparece quatro vezes.`}
    >
      <BarrasEmpilhadas series={series} />
    </Bloco>
  )
}

/** Saúde do funil — barras verticais por etapa, com o valor parado em cada. */
export function BlocoFunil({ linhas, etapas }: { linhas: EtapaFunilBI[]; etapas: Map<string, string> }) {
  // `saudeDoFunil` devolve uma linha por etapa aberta mesmo sem negócio nenhum,
  // então `length === 0` diria "sem etapa cadastrada", não "sem negócio". E somar
  // aqui seria conta na tela — o que esta arquitetura existe para não ter.
  const semNegocio = linhas.every((l) => l.negocios === 0)
  const dados: Ponto[] = linhas.map((l, i) => ({ rotulo: rotuloDe(etapas, l.etapa), valor: l.negocios, tom: tomPorIndice(i) }))
  return (
    <Bloco titulo="Funil por etapa" nota="Foto de AGORA: onde os negócios abertos estão parados. Ganho e perdido já saíram.">
      {semNegocio ? (
        <Vazio msg="Nenhum negócio aberto." />
      ) : (
        <>
          <BarrasV dados={dados} />
          <ul className="mt-3 space-y-1 text-xs text-gray-500">
            {linhas.map((l) => (
              <li key={l.etapa} className="flex justify-between gap-2">
                <span className="truncate">{rotuloDe(etapas, l.etapa)}</span>
                <span className="tnum shrink-0">R$ {fmtNum(l.valor)} · {fmtNum(l.fatia)}%</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Bloco>
  )
}

/** "Status das atividades por usuário" — concluída × a fazer, por pessoa. */
export function BlocoStatusPorUsuario({
  linhas,
  nomes,
}: {
  linhas: AtividadePorUsuarioFunil[]
  nomes: Map<string, string>
}) {
  // A mesma pessoa aparece uma vez por funil no domínio; aqui a leitura é por
  // PESSOA, então as linhas dela se somam. `Map` preserva a ordem de inserção,
  // que já vem ordenada por usuário do domínio.
  const porPessoa = new Map<string, { rotulo: string; a: number; b: number }>()
  for (const l of linhas) {
    const nome = nomes.get(l.usuario_id) ?? l.usuario_id
    const atual = porPessoa.get(l.usuario_id) ?? { rotulo: nome, a: 0, b: 0 }
    atual.a += l.concluidas
    atual.b += l.planejadas
    porPessoa.set(l.usuario_id, atual)
  }
  return (
    <Bloco titulo="Status das atividades por usuário" nota="Quem está tocando o funil — e quanto ainda está na fila de cada um.">
      <BarrasHEmpilhadas linhas={[...porPessoa.values()]} rotuloA="Concluída" rotuloB="A fazer" />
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
