'use client'

// Formulário de funcionário (criar/editar): os dois obrigatórios (nome e
// admissão) primeiro, o resto opcional depois. Espelha jornadas/form.tsx:
// useState + useTransition, chama a action diretamente (não FormData) porque
// cargo tem duas fontes mutuamente exclusivas e o objeto tipado deixa isso
// explícito — nomear `cargo_id`/`cargo_texto` em FormData não impediria
// mandar os dois preenchidos.
//
// Quem valida de verdade é o SERVIDOR (`validarFuncionario`, chamado pela
// action) — esta tela só evita o clique óbvio (nome/admissão vazios).

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Btn, Card, Input, Label, Select, Textarea } from '@/components/ui'
import { formatarCpf, type PayloadFuncionario } from '@/domain/rh/cadastro-funcionario'
import { criarFuncionario, atualizarFuncionario } from '@/app/painel/rh/funcionarios/actions'
import type { FuncionarioCompleto, CargoOpcao, PerfilOpcao } from '@/app/painel/rh/shared'

interface OpcaoJornada {
  id: string
  nome: string
  ativo: boolean
}

interface FormFuncionarioProps {
  funcionario?: FuncionarioCompleto
  cargos: CargoOpcao[]
  jornadas: OpcaoJornada[]
  perfis: PerfilOpcao[]
}

export function FormFuncionario({ funcionario, cargos, jornadas, perfis }: FormFuncionarioProps) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [erro, setErro] = useState<string | null>(null)

  const [nome, setNome] = useState(funcionario?.nome ?? '')
  const [cpf, setCpf] = useState(formatarCpf(funcionario?.cpf ?? null) ?? '')
  const [matricula, setMatricula] = useState(funcionario?.matricula ?? '')
  const [cargoId, setCargoId] = useState(funcionario?.cargoId ?? '')
  const [cargoTexto, setCargoTexto] = useState(funcionario?.cargoTexto ?? '')
  const [setor, setSetor] = useState(funcionario?.setor ?? '')
  const [admissao, setAdmissao] = useState(funcionario?.admissao ?? '')
  const [demissao, setDemissao] = useState(funcionario?.demissao ?? '')
  // Formato BR (vírgula) para casar com o placeholder "0,00" — o domínio
  // (`numeroDoFormulario`) já sabe ler os dois formatos na volta.
  const [salario, setSalario] = useState(funcionario?.salario != null ? funcionario.salario.toFixed(2).replace('.', ',') : '')
  const [jornadaId, setJornadaId] = useState(funcionario?.jornadaId ?? '')
  const [ferias, setFerias] = useState(funcionario?.feriasInicioAquisitivo ?? '')
  const [telefone, setTelefone] = useState(funcionario?.telefone ?? '')
  const [observacao, setObservacao] = useState(funcionario?.observacao ?? '')
  const [profileId, setProfileId] = useState(funcionario?.profileId ?? '')

  // As duas fontes de cargo nunca coexistem na tela: escolher uma limpa a
  // outra. O servidor (`validarFuncionario`) reforça isso de novo — esta
  // troca é só para a pessoa não digitar um texto que o cargoId escolhido
  // vai descartar em silêncio.
  function selecionarCargo(id: string) {
    setCargoId(id)
    if (id) setCargoTexto('')
  }
  function digitarCargo(v: string) {
    setCargoTexto(v)
    if (v) setCargoId('')
  }

  function enviar(e: React.FormEvent) {
    e.preventDefault()
    setErro(null)
    if (!nome.trim()) return setErro('Informe o nome do funcionário.')
    if (!admissao) return setErro('Informe a data de admissão.')

    const payload: PayloadFuncionario = {
      nome,
      cpf: cpf || null,
      matricula: matricula || null,
      cargoId: cargoId || null,
      cargoTexto: cargoTexto || null,
      setor: setor || null,
      admissao,
      demissao: demissao || null,
      salario: salario || null,
      jornadaId: jornadaId || null,
      feriasInicioAquisitivo: ferias || null,
      telefone: telefone || null,
      observacao: observacao || null,
      profileId: profileId || null,
    }

    start(async () => {
      const r = funcionario ? await atualizarFuncionario(funcionario.id, payload) : await criarFuncionario(payload)
      if (r.ok) {
        const msg = `Funcionário "${nome.trim()}" ${funcionario ? 'atualizado' : 'cadastrado'}.`
        router.push(`/painel/rh?ok=${encodeURIComponent(msg)}`)
      } else {
        setErro(r.erro)
      }
    })
  }

  return (
    <div>
      {erro && <Card className="mb-4 border-l-4 border-l-perigo p-3 text-sm text-perigo">{erro}</Card>}

      <Card className="p-5">
        <form onSubmit={enviar} className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label>Nome *</Label>
              <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome completo" autoFocus />
            </div>
            <div>
              <Label>Admissão *</Label>
              <Input type="date" value={admissao} onChange={(e) => setAdmissao(e.target.value)} />
            </div>

            <div>
              <Label>CPF</Label>
              <Input value={cpf} onChange={(e) => setCpf(e.target.value)} placeholder="000.000.000-00" />
              <p className="mt-1 text-[11px] leading-snug text-gray-400">
                Precisa bater com o dígito verificador. É por CPF que o ponto importado (AFD) reconhece a pessoa —
                errado aqui, o ponto dela some da apuração sem nenhum aviso.
              </p>
            </div>
            <div>
              <Label>Matrícula</Label>
              <Input value={matricula} onChange={(e) => setMatricula(e.target.value)} placeholder="opcional" />
            </div>

            <div>
              <Label>Cargo do cadastro</Label>
              <Select value={cargoId} onChange={(e) => selecionarCargo(e.target.value)} disabled={!!cargoTexto}>
                <option value="">— Selecione —</option>
                {cargos.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                    {!c.ativo ? ' (inativo)' : ''}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Ou cargo em texto livre</Label>
              <Input
                value={cargoTexto}
                onChange={(e) => digitarCargo(e.target.value)}
                placeholder="ex.: Operador de perfiladeira"
                disabled={!!cargoId}
              />
              <p className="mt-1 text-[11px] leading-snug text-gray-400">
                Para função de fábrica que não existe como perfil de acesso do sistema.
              </p>
            </div>

            <div>
              <Label>Setor</Label>
              <Input value={setor} onChange={(e) => setSetor(e.target.value)} placeholder="opcional" />
            </div>
            <div>
              <Label>Telefone</Label>
              <Input value={telefone} onChange={(e) => setTelefone(e.target.value)} placeholder="opcional" />
            </div>

            <div>
              <Label>Salário</Label>
              <Input value={salario} onChange={(e) => setSalario(e.target.value)} placeholder="0,00" inputMode="decimal" />
            </div>
            <div>
              <Label>Jornada</Label>
              <Select value={jornadaId} onChange={(e) => setJornadaId(e.target.value)}>
                <option value="">— Sem jornada —</option>
                {jornadas.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.nome}
                    {!j.ativo ? ' (inativa)' : ''}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <Label>Demissão</Label>
              <Input type="date" value={demissao} onChange={(e) => setDemissao(e.target.value)} />
            </div>
            <div>
              <Label>Início do período aquisitivo de férias</Label>
              <Input type="date" value={ferias} onChange={(e) => setFerias(e.target.value)} />
              <p className="mt-1 text-[11px] leading-snug text-gray-400">
                Em branco, o cálculo de férias usa a data de admissão.
              </p>
            </div>

            <div>
              <Label>Vincular a um usuário do sistema</Label>
              <Select value={profileId} onChange={(e) => setProfileId(e.target.value)}>
                <option value="">— Sem login no sistema —</option>
                {perfis.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                  </option>
                ))}
              </Select>
              <p className="mt-1 text-[11px] leading-snug text-gray-400">
                Só quando esta pessoa também loga no sistema (vendedora, financeiro, admin).
              </p>
            </div>
          </div>

          <div>
            <Label>Observação</Label>
            <Textarea value={observacao} onChange={(e) => setObservacao(e.target.value)} placeholder="opcional" />
          </div>

          <div className="flex items-center gap-3 pt-1">
            <Btn type="submit" disabled={pending}>
              {pending ? 'Salvando…' : funcionario ? 'Salvar funcionário' : 'Cadastrar funcionário'}
            </Btn>
            <Link href="/painel/rh" className="text-sm text-gray-500 underline hover:text-gray-700">
              Cancelar
            </Link>
          </div>
        </form>
      </Card>
    </div>
  )
}
