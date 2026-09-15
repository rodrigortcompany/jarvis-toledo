'use client'

/**
 * CAMPOS DE ENDEREÇO DO GANHO — a entrega e o cadastro do cliente usam o mesmo.
 *
 * Rodrigo, 15/09/2026:
 *  - "PUXAR endereço automático ao digitar o CEP no GANHO" → ao completar os 8
 *    números, busca (`lib/buscar-cep`) e preenche rua, bairro, cidade e estado,
 *    e o cursor pula para o número, que é o que o CEP não sabe.
 *  - "Bloquear de digitar coisas NADA A VER" → símbolo e emoji nem entram
 *    (`limparDigitacao`); digitação sem sentido fica marcada no campo ao sair
 *    dele, e o Confirmar não libera (a regra é a do domínio, a mesma do servidor).
 *
 * ⚠️ CEP INEXISTENTE ≠ BUSCA FORA DO AR. O primeiro trava (quem avisa o pai é
 * `onCepInexistente`); o segundo só pede para digitar à mão — internet ruim não
 * pode segurar uma venda.
 */

import { useEffect, useRef, useState } from 'react'
import { Input, Label, Obrigatorio, Select, cls } from '@/components/ui'
import { UFS } from '@/domain/acordo-do-ganho'
import { mascararCep, soDigitosDoCep } from '@/domain/cep'
import { contarLetras, limparDigitacao, temCaractereEstranho, textoSemSentido } from '@/domain/texto-sem-sentido'
import { buscarCep } from '@/lib/buscar-cep'

export const ENDERECO_VAZIO = { cep: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '', referencia: '' }
export type CamposDoEndereco = typeof ENDERECO_VAZIO

type StatusCep = 'OCIOSO' | 'BUSCANDO' | 'ACHOU' | 'NAO_EXISTE' | 'FORA_DO_AR'

/** Mínimo de letras por campo — o mesmo de `validarCamposDoEndereco`. */
const MINIMO_DE_LETRAS: Partial<Record<keyof CamposDoEndereco, number>> = { logradouro: 3, bairro: 2, cidade: 3, referencia: 4 }

function avisoDoCampo(nome: keyof CamposDoEndereco, valor: string): string | null {
  const v = valor.trim()
  if (!v || nome === 'cep' || nome === 'uf') return null
  if (temCaractereEstranho(v)) return 'Tem símbolo que não existe em endereço.'
  if (nome === 'numero') return /\d/.test(v) || /^(s\s*[./]?\s*n\.?|sem\s+n[uú]mero)$/i.test(v) ? null : 'Use os números da placa, ou "s/n".'
  if (contarLetras(v) < (MINIMO_DE_LETRAS[nome] ?? 0) || textoSemSentido(v)) return 'Isso não parece um endereço de verdade — confira.'
  return null
}

export function CamposEndereco({
  prefixo,
  valor,
  onChange,
  exigeCep,
  comReferencia,
  onCepInexistente,
}: {
  /** Distingue os ids quando os dois blocos estão na tela (entrega e cliente). */
  prefixo: string
  valor: CamposDoEndereco
  onChange: (novo: CamposDoEndereco) => void
  exigeCep: boolean
  comReferencia: boolean
  onCepInexistente: (inexistente: boolean) => void
}) {
  const [statusCep, setStatusCep] = useState<StatusCep>('OCIOSO')
  const [tocados, setTocados] = useState<Set<keyof CamposDoEndereco>>(new Set())
  // O último CEP buscado: resposta atrasada de um CEP antigo não sobrescreve o novo.
  const cepDaBusca = useRef('')
  const valorRef = useRef(valor)
  valorRef.current = valor

  useEffect(() => {
    onCepInexistente(statusCep === 'NAO_EXISTE')
  }, [statusCep, onCepInexistente])

  function mudar(nome: keyof CamposDoEndereco, texto: string) {
    onChange({ ...valorRef.current, [nome]: nome === 'uf' ? texto : limparDigitacao(texto) })
  }

  async function mudarCep(texto: string) {
    const mascarado = mascararCep(texto)
    onChange({ ...valorRef.current, cep: mascarado })
    const digitos = soDigitosDoCep(mascarado)
    if (digitos.length < 8) {
      cepDaBusca.current = ''
      setStatusCep('OCIOSO')
      return
    }
    if (digitos === cepDaBusca.current) return
    cepDaBusca.current = digitos
    setStatusCep('BUSCANDO')
    const r = await buscarCep(digitos)
    if (cepDaBusca.current !== digitos) return
    if (!r.ok) {
      setStatusCep(r.motivo)
      return
    }
    setStatusCep('ACHOU')
    const atual = valorRef.current
    // CEP de cidade pequena não traz rua nem bairro: não apaga o que já foi digitado.
    onChange({
      ...atual,
      logradouro: r.endereco.logradouro || atual.logradouro,
      bairro: r.endereco.bairro || atual.bairro,
      cidade: r.endereco.cidade,
      uf: r.endereco.uf,
    })
    document.getElementById(`${prefixo}-numero`)?.focus()
  }

  const tocar = (nome: keyof CamposDoEndereco) => setTocados((t) => (t.has(nome) ? t : new Set(t).add(nome)))

  function campoTexto(
    nome: keyof CamposDoEndereco,
    rotulo: string,
    extra: { classe: string; placeholder?: string; autoComplete?: string; maxLength?: number; opcional?: boolean },
  ) {
    const aviso = tocados.has(nome) ? avisoDoCampo(nome, valor[nome]) : null
    const id = `${prefixo}-${nome}`
    return (
      <div className={extra.classe}>
        <label className="block">
          <Label>
            {rotulo}
            {extra.opcional ? <span className="font-normal text-gray-500"> (opcional)</span> : <Obrigatorio />}
          </Label>
          <Input
            id={id}
            aria-required={extra.opcional ? undefined : true}
            value={valor[nome]}
            onChange={(e) => mudar(nome, e.target.value)}
            onBlur={() => tocar(nome)}
            placeholder={extra.placeholder}
            autoComplete={extra.autoComplete}
            maxLength={extra.maxLength ?? 120}
            aria-invalid={aviso ? true : undefined}
            aria-describedby={aviso ? `${id}-aviso` : undefined}
            className={cls(aviso && '!border-red-400 focus:!ring-red-300')}
          />
        </label>
        {aviso && (
          <p id={`${id}-aviso`} className="mt-1 text-[11px] font-semibold text-perigo">
            {aviso}
          </p>
        )}
      </div>
    )
  }

  const avisoCep =
    statusCep === 'NAO_EXISTE'
      ? { texto: 'CEP não encontrado — confira os números.', perigo: true }
      : statusCep === 'FORA_DO_AR'
        ? { texto: 'Não consegui buscar este CEP agora. Preencha o endereço à mão.', perigo: false }
        : null

  return (
    <div className="mt-3 grid grid-cols-6 gap-3">
      <div className="col-span-6 sm:col-span-2">
        <label className="block">
          <Label>
            CEP{exigeCep ? <Obrigatorio /> : <span className="font-normal text-gray-500"> (opcional)</span>}
          </Label>
          <Input
            aria-required={exigeCep || undefined}
            inputMode="numeric"
            value={valor.cep}
            onChange={(e) => void mudarCep(e.target.value)}
            placeholder="00000-000"
            autoComplete="postal-code"
            maxLength={9}
            aria-invalid={avisoCep?.perigo ? true : undefined}
            aria-describedby={avisoCep || statusCep === 'BUSCANDO' ? `${prefixo}-cep-aviso` : undefined}
            className={cls(avisoCep?.perigo && '!border-red-400 focus:!ring-red-300')}
          />
        </label>
        {statusCep === 'BUSCANDO' && (
          <p id={`${prefixo}-cep-aviso`} className="mt-1 text-[11px] text-gray-500" aria-live="polite">
            Buscando o endereço…
          </p>
        )}
        {avisoCep && (
          <p id={`${prefixo}-cep-aviso`} className={cls('mt-1 text-[11px] font-semibold', avisoCep.perigo ? 'text-perigo' : 'text-amber-800')}>
            {avisoCep.texto}
          </p>
        )}
      </div>
      {campoTexto('logradouro', 'Rua', { classe: 'col-span-6 sm:col-span-4', autoComplete: 'address-line1' })}
      {campoTexto('numero', 'Número', { classe: 'col-span-2', placeholder: 'ou s/n', maxLength: 20 })}
      {campoTexto('complemento', 'Complemento', { classe: 'col-span-4', opcional: true })}
      {campoTexto('bairro', 'Bairro', { classe: 'col-span-6 sm:col-span-3' })}
      {campoTexto('cidade', 'Cidade', { classe: 'col-span-4 sm:col-span-2', autoComplete: 'address-level2' })}
      <label className="col-span-2 block sm:col-span-1">
        <Label>
          UF
          <Obrigatorio />
        </Label>
        <Select aria-required="true" value={valor.uf.toUpperCase()} onChange={(e) => mudar('uf', e.target.value)}>
          <option value="">—</option>
          {UFS.map((uf) => (
            <option key={uf} value={uf}>
              {uf}
            </option>
          ))}
        </Select>
      </label>
      {comReferencia && campoTexto('referencia', 'Ponto de referência', { classe: 'col-span-6', placeholder: 'Ex.: portão azul ao lado do mercado' })}
    </div>
  )
}
