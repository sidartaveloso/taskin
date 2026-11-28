/**
 * Status que arquivos antigos ainda trazem e o nome que o dominio da a eles.
 *
 * O `lint` recusa cada um, o `lint --fix` reescreve e a leitura do provider ja
 * entrega o nome atual, para que um `Task` nunca saia do `TaskStatus`.
 *
 * @public
 */
export const STATUS_LEGADOS: Readonly<Record<string, string>> = { todo: 'pending' };

/**
 * O status atual de um status legado, ou `undefined` quando o valor nao e legado.
 *
 * @public
 */
export function statusAtualDoLegado(valor: string): string | undefined {
  return STATUS_LEGADOS[valor.trim().toLowerCase()];
}

/**
 * O valor lido do arquivo, em minusculas e com o legado ja traduzido.
 *
 * @public
 */
export function normalizarStatus(valor: string): string {
  const minusculo = valor.trim().toLowerCase();
  return statusAtualDoLegado(minusculo) ?? minusculo;
}
