// ROTA APOSENTADA — os relatórios foram fundidos no Painel Comercial (11/08/2026).
//
// Esta tela existiu por um dia. Ela e `/painel/dashboards/comercial` mostravam
// funil, conversão e avanço cada uma com a sua conta, e o Kaique via dois
// números para a mesma pergunta. O Rodrigo mandou unificar; a outra sobreviveu
// porque é a que já estava no menu e no histórico deles.
//
// O redirecionamento fica: link já mandado no WhatsApp não pode virar 404, e
// `redirect()` do Next devolve 307, que os navegadores não guardam em cache —
// se um dia a rota voltar a ter dono, nada fica preso.
//
// O período NÃO é repassado: esta usava `?de=&ate=`, a que sobreviveu usa pills
// (`?periodo=`). Traduzir na mão daria um recorte silenciosamente diferente do
// que a pessoa escolheu — melhor cair no padrão e ela reescolher vendo a tela.

import { redirect } from 'next/navigation'

export default function RelatoriosComerciaisAposentado() {
  redirect('/painel/dashboards/comercial')
}
