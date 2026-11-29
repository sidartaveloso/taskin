import { parseTaskId, type User } from '@opentask/taskin-types';
import { describe, expect, it, vi } from 'vitest';
import { ASSIGNEES_NOT_SUPPORTED, TaskManager, UNASSIGN_NOT_SUPPORTED } from './task-manager';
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

      const { task, changed } = await manager.assignTask(parseTaskId('007'), grafia);

      expect(changed).toBe(true);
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
   * tambem: sem a guarda, `taskin assign 007 "--"` entregaria a tarefa a essa
   * pessoa.
   */
  it('recusa uma grafia que dobra para o vazio, mesmo com um nome que tambem dobra para o vazio', async () => {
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

  it('quando a tarefa ja e da pessoa, diz que nada mudou e nao grava', async () => {
    const { provider, manager } = montar();
    vi.mocked(provider.findTask).mockResolvedValue(createMockTask({ id: parseTaskId('007'), assignee: sidarta }));

    const { task, changed } = await manager.assignTask(parseTaskId('007'), 'Sidarta Veloso');

    expect(changed).toBe(false);
    expect(task.assignee).toEqual(sidarta);
    expect(provider.updateTask).not.toHaveBeenCalled();
  });

  describe('com null, tira o responsavel', () => {
    function montarComRetirada() {
      const clearAssignee = vi.fn().mockResolvedValue(true);
      const provider = { ...createMockTaskProvider(), userRegistry: registro([sidarta, ana]), clearAssignee };
      vi.mocked(provider.findTask).mockResolvedValue(createMockTask({ id: parseTaskId('007'), assignee: sidarta }));
      return { provider, clearAssignee, manager: new TaskManager(provider) };
    }

    it('pede ao provider que tire, e devolve a tarefa sem responsavel', async () => {
      const { provider, clearAssignee, manager } = montarComRetirada();

      const { task, changed } = await manager.assignTask(parseTaskId('007'), null);

      expect(changed).toBe(true);
      expect(task.assignee).toBeUndefined();
      expect(clearAssignee).toHaveBeenCalledWith(expect.objectContaining({ id: '007' }));
      // Nao passa pelo updateTask: la, responsavel ausente significa "nao mexa".
      expect(provider.updateTask).not.toHaveBeenCalled();
    });

    it('quando a tarefa ja e de ninguem, repassa o "nada mudou" do provider', async () => {
      const { clearAssignee, manager } = montarComRetirada();
      clearAssignee.mockResolvedValue(false);

      expect((await manager.assignTask(parseTaskId('007'), null)).changed).toBe(false);
    });

    it('recusa uma tarefa que nao existe', async () => {
      const { provider, clearAssignee, manager } = montarComRetirada();
      vi.mocked(provider.findTask).mockResolvedValue(undefined);

      await expect(manager.assignTask(parseTaskId('999'), null)).rejects.toThrow(/999/);
      expect(clearAssignee).not.toHaveBeenCalled();
    });

    it('num provider que nao sabe tirar, recusa com a frase propria', async () => {
      const { manager } = montar();
      await expect(manager.assignTask(parseTaskId('007'), null)).rejects.toThrow(UNASSIGN_NOT_SUPPORTED);
    });
  });

  it.each(['unassigned', 'Unassigned', 'A definir', 'ninguém', '-'])(
    'recusa "%s" como pessoa, apontando o --unassign em vez do taskin user add',
    async (palavra) => {
      const { provider, manager } = montar();

      const recusa = manager.assignTask(parseTaskId('007'), palavra);

      await expect(recusa).rejects.toThrow(/taskin assign 007 --unassign/);
      await expect(recusa).rejects.not.toThrow(/taskin user add/);
      expect(provider.updateTask).not.toHaveBeenCalled();
    },
  );

  it('uma pessoa registrada com um nome desses continua sendo pessoa', async () => {
    const none: User = { id: 'none', name: 'None', email: 'none@example.com' };
    const { manager } = montar([sidarta, none]);

    expect((await manager.assignTask(parseTaskId('007'), 'none')).task.assignee).toEqual(none);
  });
});
