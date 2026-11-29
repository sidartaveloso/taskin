import { describe, expect, it } from 'vitest';
import { branchDaTarefa, escolherTarefa, tarefasDaListagem } from './rodada-do-sandcastle';
import type { TarefaDaFila } from './rodada-do-sandcastle.types';

function tarefa(id: string, extras: Partial<TarefaDaFila> = {}): TarefaDaFila {
  return { id, titulo: `Task ${id}`, status: 'pending', tipo: 'feat', ...extras };
}

describe('tarefasDaListagem', () => {
  it('le a listagem plana do taskin list --json', () => {
    const listagem = [
      { id: '014', title: 'Uma', status: 'pending', type: 'fix', priority: 30, groupId: 'g-1' },
      { id: '015', title: 'Outra', status: 'paused', type: 'docs' },
    ];

    expect(tarefasDaListagem(listagem)).toEqual([
      { id: '014', titulo: 'Uma', status: 'pending', tipo: 'fix', prioridade: 30, grupo: 'g-1' },
      { id: '015', titulo: 'Outra', status: 'paused', tipo: 'docs' },
    ]);
  });

  it('acha as tasks aninhadas em grupos, sem repetir', () => {
    const task = { id: '014', title: 'Uma', status: 'pending', type: 'feat', group: { id: 'g-1' } };
    const listagem = { groups: [{ id: 'g-1', name: 'Grupo', tasks: [task] }], tasks: [task] };

    expect(tarefasDaListagem(listagem)).toEqual([
      { id: '014', titulo: 'Uma', status: 'pending', tipo: 'feat', grupo: 'g-1' },
    ]);
  });

  it('o que nao e task fica de fora', () => {
    expect(tarefasDaListagem([{ id: 'g-1', name: 'Grupo' }, 'texto', null, 3])).toEqual([]);
  });
});

describe('escolherTarefa', () => {
  it('pega a de menor numero de prioridade', () => {
    const tarefas = [tarefa('255', { prioridade: 255 }), tarefa('030', { prioridade: 30 })];

    expect(escolherTarefa({ tarefas })).toEqual({ tipo: 'escolhida', tarefa: tarefas[1] });
  });

  it('a task sem numero fica atras de toda task numerada', () => {
    const tarefas = [tarefa('001'), tarefa('900', { prioridade: 900 })];

    expect(escolherTarefa({ tarefas })).toEqual({ tipo: 'escolhida', tarefa: tarefas[1] });
  });

  it('no empate, vale a ordem da listagem', () => {
    const tarefas = [tarefa('002'), tarefa('001')];

    expect(escolherTarefa({ tarefas })).toEqual({ tipo: 'escolhida', tarefa: tarefas[0] });
  });

  it('task em revisao, bloqueada ou concluida nao entra', () => {
    const tarefas = [
      tarefa('001', { status: 'in-review', prioridade: 1 }),
      tarefa('002', { status: 'blocked', prioridade: 2 }),
      tarefa('003', { status: 'done', prioridade: 3 }),
      tarefa('004', { status: 'in-progress', prioridade: 4 }),
    ];

    expect(escolherTarefa({ tarefas })).toEqual({ tipo: 'escolhida', tarefa: tarefas[3] });
  });

  it('o grupo recorta a fila', () => {
    const tarefas = [tarefa('001', { prioridade: 1 }), tarefa('002', { prioridade: 2, grupo: 'g-1' })];

    expect(escolherTarefa({ tarefas, grupo: 'g-1' })).toEqual({ tipo: 'escolhida', tarefa: tarefas[1] });
  });

  it('a task pedida passa na frente da fila, com ou sem o prefixo', () => {
    const tarefas = [tarefa('001', { prioridade: 1 }), tarefa('014', { prioridade: 99 })];

    expect(escolherTarefa({ tarefas, pedida: 'task-014' })).toEqual({ tipo: 'escolhida', tarefa: tarefas[1] });
    expect(escolherTarefa({ tarefas, pedida: '14' })).toEqual({ tipo: 'escolhida', tarefa: tarefas[1] });
  });

  it('a task pedida que nao esta aberta e recusada com o motivo', () => {
    expect(escolherTarefa({ tarefas: [tarefa('001')], pedida: '999' })).toEqual({
      tipo: 'sem_tarefa',
      motivo: 'a task 999 nao esta entre as abertas',
    });
  });

  it('a task pedida que esta em revisao e recusada com o motivo', () => {
    const tarefas = [tarefa('014', { status: 'in-review' })];

    expect(escolherTarefa({ tarefas, pedida: '014' })).toEqual({
      tipo: 'sem_tarefa',
      motivo: 'a task 014 esta in-review, e a rodada nao a pega',
    });
  });

  it('fila vazia diz que nao ha o que fazer', () => {
    expect(escolherTarefa({ tarefas: [] })).toEqual({ tipo: 'sem_tarefa', motivo: 'nenhuma task elegivel na fila' });
    expect(escolherTarefa({ tarefas: [tarefa('001')], grupo: 'g-9' })).toEqual({
      tipo: 'sem_tarefa',
      motivo: 'nenhuma task elegivel no grupo g-9',
    });
  });
});

describe('branchDaTarefa', () => {
  it('o tipo da task e o prefixo', () => {
    expect(branchDaTarefa(tarefa('014'))).toBe('feat/task-014');
    expect(branchDaTarefa(tarefa('014', { tipo: 'fix' }))).toBe('fix/task-014');
    expect(branchDaTarefa(tarefa('014', { tipo: 'chore' }))).toBe('chore/task-014');
  });

  it('o prefixo configurado vale para o tipo dele', () => {
    expect(branchDaTarefa(tarefa('014'), { feat: 'feature/' })).toBe('feature/task-014');
    expect(branchDaTarefa(tarefa('014', { tipo: 'fix' }), { feat: 'feature' })).toBe('fix/task-014');
  });
});
