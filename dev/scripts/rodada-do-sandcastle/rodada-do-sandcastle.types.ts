/**
 * A rodada do Sandcastle: uma task, na branch dela (task-270).
 */

/** Uma task como a fila da rodada a enxerga, tirada do `taskin list --json`. */
export type TarefaDaFila = {
  readonly id: string;
  readonly titulo: string;
  readonly status: string;
  readonly tipo: string;
  /** Posicao na fila: o menor numero vem primeiro. Sem numero, fica atras. */
  readonly prioridade?: number;
  readonly grupo?: string;
};

export type PedidoDeRodada = {
  readonly tarefas: readonly TarefaDaFila[];
  /** `SANDCASTLE_TASK`: a task pedida, com ou sem o prefixo `task-`. */
  readonly pedida?: string;
  /** `SANDCASTLE_GROUP`: so tasks deste grupo entram na fila. */
  readonly grupo?: string;
};

export type EscolhaDaRodada =
  | { readonly tipo: 'escolhida'; readonly tarefa: TarefaDaFila }
  | { readonly tipo: 'sem_tarefa'; readonly motivo: string };
