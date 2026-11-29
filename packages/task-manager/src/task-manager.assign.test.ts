import { parseTaskId, type User } from '@opentask/taskin-types';
import { describe, expect, it, vi } from 'vitest';
import { ASSIGNEES_NOT_SUPPORTED, TaskManager } from './task-manager';
import { createMockTask, createMockTaskProvider } from './task-manager.mock';
import type { IUserRegistry } from './user-registry.types';

const sidarta: User = { id: 'sidartaveloso', name: 'Sidarta Veloso', email: 'sidarta@example.com' };
const ana: User = { id: 'ana', name: 'Ana Souza', email: 'ana@example.com' };

/** Resolve pelo id e pelo nome exatos, como o registro de arquivos faz. */
function registro(users: User[]): Pick<IUserRegistry, 'resolveUser' | 'getAllUsers'> {
  return {
    resolveUser: (valor) => users.find((u) => u.id === valor || u.name === valor),
    getAllUsers: () => users,
  };
}

function montar(users: User[] = [sidarta, ana]) {
  const provider = { ...createMockTaskProvider(), userRegistry: registro(users) };
  vi.mocked(provider.findTask).mockResolvedValue(createMockTask({ id: parseTaskId('007') }));
  return { provider, manager: new TaskManager(provider) };
}

describe('TaskManager.assignTask', () => {
  it.each(['sidartaveloso', 'Sidarta Veloso', 'sidarta-veloso', 'SIDARTA VELOSO'])(
    'grava o id canonico a partir de "%s"',
    async (grafia) => {
      const { provider, manager } = montar();

      const task = await manager.assignTask(parseTaskId('007'), grafia);

      expect(task.assignee).toEqual(sidarta);
      expect(provider.updateTask).toHaveBeenCalledWith(expect.objectContaining({ assignee: sidarta }));
    },
  );

  it('recusa quem nao esta no registro, dizendo como registrar, sem gravar', async () => {
    const { provider, manager } = montar();

    await expect(manager.assignTask(parseTaskId('007'), 'Fulano de Tal')).rejects.toThrow(
      /"Fulano de Tal" is not in the user registry.*taskin user add --name "Fulano de Tal"/,
    );
    expect(provider.updateTask).not.toHaveBeenCalled();
  });

  it('recusa uma grafia que dobra sobre mais de uma pessoa', async () => {
    const { provider, manager } = montar([
      { id: 'ana-souza', name: 'Ana', email: 'a@example.com' },
      { id: 'anasouza', name: 'Outra Ana', email: 'b@example.com' },
    ]);

    await expect(manager.assignTask(parseTaskId('007'), 'Ana  Souza')).rejects.toThrow(/not in the user registry/);
    expect(provider.updateTask).not.toHaveBeenCalled();
  });

  /*
   * Dobrar tira tudo o que nao e letra sem acento ou numero. Um nome escrito
   * noutro alfabeto dobra para o texto vazio, e uma grafia so de pontuacao
   * tambem: sem a guarda, `taskin assign 007 "--"` entregava a tarefa a essa
   * pessoa.
   */
  it.fails('recusa uma grafia que dobra para o vazio, mesmo com um nome que tambem dobra para o vazio', async () => {
    const { provider, manager } = montar([sidarta, { id: 'li', name: '李明', email: 'li@example.com' }]);

    await expect(manager.assignTask(parseTaskId('007'), '--')).rejects.toThrow(/not in the user registry/);
    expect(provider.updateTask).not.toHaveBeenCalled();
  });

  it('recusa um responsavel vazio', async () => {
    const { manager } = montar();
    await expect(manager.assignTask(parseTaskId('007'), '  ')).rejects.toThrow(/assignee/i);
  });

  it('recusa uma tarefa que nao existe', async () => {
    const { provider, manager } = montar();
    vi.mocked(provider.findTask).mockResolvedValue(undefined);
    await expect(manager.assignTask(parseTaskId('999'), 'ana')).rejects.toThrow(/999/);
  });

  it('num provider sem registro de usuarios, recusa com a frase propria', async () => {
    const manager = new TaskManager(createMockTaskProvider());
    await expect(manager.assignTask(parseTaskId('007'), 'ana')).rejects.toThrow(ASSIGNEES_NOT_SUPPORTED);
  });
});
