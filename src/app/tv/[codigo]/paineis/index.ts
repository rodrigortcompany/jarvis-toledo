// OS PAINÉIS DA PAREDE — um por tela, lidos a 6 metros por quem passa na fábrica.
//
// Porta de entrada única: quem desenha a parede importa daqui, e cada painel
// mora no seu arquivo (eram seis num arquivo só, passando de 600 linhas).
// Os nomes exportados são os mesmos de quando tudo morava em `paineis.tsx`.

export {
  ESCALA,
  MEDIDA,
  MINUTOS_ENTRE_LEITURAS,
  MolduraPainel,
  SemLeitura,
  dataPorExtensoSP,
  horaSP,
  nomeDoPainel,
  tamanhoQueCabe,
} from '@/app/tv/[codigo]/paineis/base'
export { PainelVisaoGeral } from '@/app/tv/[codigo]/paineis/visao-geral'
export { PainelVendasMes } from '@/app/tv/[codigo]/paineis/vendas-mes'
export { PainelProducao } from '@/app/tv/[codigo]/paineis/producao'
export { PainelEntregas } from '@/app/tv/[codigo]/paineis/entregas'
export { PainelFunil } from '@/app/tv/[codigo]/paineis/funil'
export { PainelFinanceiro } from '@/app/tv/[codigo]/paineis/financeiro'
export { PainelEstoque } from '@/app/tv/[codigo]/paineis/estoque'
