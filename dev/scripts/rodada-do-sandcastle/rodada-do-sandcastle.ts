import type { EscolhaDaRodada, PedidoDeRodada, TarefaDaFila } from './rodada-do-sandcastle.types';

/**
 * Status em que uma task pode ser pega por uma rodada. `in-review` fica de
 * fora: esta com quem revisa. `blocked` tambem: depende de outra coisa.
 */
const STATUS_ELEGIVEIS: readonly string[] = ['pending', 'paused', 'in-progress'];

function texto(valor: unknown): string | undefined {
  return typeof valor === 'string' && valor !== '' ? valor : undefined;
}

function tarefaDe(objeto: Record<string, unknown>): TarefaDaFila | undefined {
  const id = texto(objeto.id);
  const titulo = texto(objeto.title);
  const status = texto(objeto.status);
  if (!id || !titulo || !status) return undefined;

  const grupoAninhado = objeto.group;
  const grupo =
    texto(objeto.groupId) ??
    (typeof grupoAninhado === 'object' && grupoAninhado !== null
      ? texto((grupoAninhado as Record<string, unknown>).id)
      : undefined);
  return {
    id,
    titulo,
    status,
    tipo: texto(objeto.type) ?? 'feat',
    ...(typeof objeto.priority === 'number' && { prioridade: objeto.priority }),
    ...(grupo && { grupo }),
  };
}

/**
 * As tasks de uma saida do `taskin list --json`. A listagem pode vir plana ou
 * aninhada por grupo; entra todo objeto que tenha id, titulo e status.
 */
export function tarefasDaListagem(listagem: unknown): TarefaDaFila[] {
  const tarefas: TarefaDaFila[] = [];
  const vistas = new Set<string>();
  const visitar = (valor: unknown): void => {
    if (Array.isArray(valor)) {
      for (const item of valor) visitar(item);
      return;
    }
    if (typeof valor !== 'object' || valor === null) return;
    const objeto = valor as Record<string, unknown>;
    const tarefa = tarefaDe(objeto);
    if (tarefa && !vistas.has(tarefa.id)) {
      vistas.add(tarefa.id);
      tarefas.push(tarefa);
    }
    for (const filho of Object.values(objeto)) visitar(filho);
  };
  visitar(listagem);
  return tarefas;
}

/** `task-014`, `14` e `014` sao a mesma task. */
function mesmoId(a: string, b: string): boolean {
  const numero = (id: string): string => id.replace(/^task-/i, '').replace(/^0+(?=\d)/, '');
  return numero(a) === numero(b);
}

/**
 * A task da rodada: a pedida, se houver; senao a primeira elegivel da fila,
 * pelo menor numero de prioridade. O empate fica na ordem da listagem.
 */
export function escolherTarefa(pedido: PedidoDeRodada): EscolhaDaRodada {
  if (pedido.pedida) {
    const pedida = pedido.pedida;
    const tarefa = pedido.tarefas.find(({ id }) => mesmoId(id, pedida));
    if (!tarefa) return { tipo: 'sem_tarefa', motivo: `a task ${pedida} nao esta entre as abertas` };
    if (!STATUS_ELEGIVEIS.includes(tarefa.status)) {
      return { tipo: 'sem_tarefa', motivo: `a task ${tarefa.id} esta ${tarefa.status}, e a rodada nao a pega` };
    }
    return { tipo: 'escolhida', tarefa };
  }

  const fila = pedido.tarefas
    .filter(({ status }) => STATUS_ELEGIVEIS.includes(status))
    .filter(({ grupo }) => !pedido.grupo || grupo === pedido.grupo)
    .map((tarefa, ordem) => ({ tarefa, ordem }))
    .sort(
      (a, b) =>
        (a.tarefa.prioridade ?? Number.POSITIVE_INFINITY) - (b.tarefa.prioridade ?? Number.POSITIVE_INFINITY) ||
        a.ordem - b.ordem,
    );
  const primeira = fila[0];
  if (!primeira) {
    return {
      tipo: 'sem_tarefa',
      motivo: pedido.grupo ? `nenhuma task elegivel no grupo ${pedido.grupo}` : 'nenhuma task elegivel na fila',
    };
  }
  return { tipo: 'escolhida', tarefa: primeira.tarefa };
}

/**
 * A branch da task, como o `taskin start` a nomeia: `<prefixo>/task-<id>`, com
 * o prefixo de `automation.branchPrefixes` ou, sem ele, o proprio tipo.
 */
export function branchDaTarefa(tarefa: TarefaDaFila, prefixos: Readonly<Record<string, string>> = {}): string {
  const prefixo = (prefixos[tarefa.tipo] ?? tarefa.tipo).replace(/^\/+|\/+$/g, '');
  return prefixo ? `${prefixo}/task-${tarefa.id}` : `task-${tarefa.id}`;
}
