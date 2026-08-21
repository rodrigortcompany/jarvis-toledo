// `server-only` só existe dentro do bundler do Next — ele é um marcador que
// EXPLODE se um módulo de servidor for arrastado para o client. Fora do Next
// não há bundle para marcar, então aqui vira um no-op.
export {}
