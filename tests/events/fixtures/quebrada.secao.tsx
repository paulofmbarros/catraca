// Fixture autocontida: seção que lança erro para provar o isolamento de falha.
export const secao = {
  id: 'quebrada-contrato',
  ordem: 6,
  renderizar: (): never => {
    throw new Error('falha de proposito do contrato');
  },
};
