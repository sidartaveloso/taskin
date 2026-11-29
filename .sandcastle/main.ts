import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { claudeCode, run } from '@ai-hero/sandcastle';
import { docker } from '@ai-hero/sandcastle/sandboxes/docker';
import { branchDaTarefa, escolherTarefa, tarefasDaListagem } from '../dev/scripts/rodada-do-sandcastle';

// ---------------------------------------------------------------------------
// A rodada
//
// Uma rodada trabalha **uma task**, na branch dela, e para em `in-review`. E o
// fluxo de `docs/FLUXO-DE-GIT.md`, com o agente no papel de quem desenvolve:
//
//   1. aqui, no host: escolhe a task (a primeira da fila, ou `SANDCASTLE_TASK`),
//      busca o remoto e manda o Sandcastle criar `<tipo>/task-NNN` a partir da
//      branch de integracao do remoto;
//   2. no container: o agente inicia a task, implementa, roda o `taskin review`
//      e para;
//   3. de volta ao host: a branch fica no repositorio, com os commits. Nada e
//      mesclado e nada e enviado. Quem lancou a rodada revisa, envia e integra.
//
// Ja foi `merge-to-head`, com varias tasks por rodada e o agente concluindo a
// task. Lancada da `develop`, a rodada integrava sozinha, sem revisao, e
// marcava `done` o que ainda nao tinha chegado a `staging` (task-270).
//
//   pnpm sandcastle                       # a primeira task da fila
//   SANDCASTLE_TASK=263 pnpm sandcastle   # uma task escolhida

// ---------------------------------------------------------------------------
// Perfil de ambiente
//
// Este arquivo roda em duas maquinas com custos de E/S muito diferentes, e a
// unica coisa que muda entre elas sao os prazos:
//
//   * Linux com Docker nativo — a worktree e um bind mount do proprio sistema
//     de arquivos do host. Install e build custam o que custariam fora do
//     container.
//   * macOS com Colima — a worktree atravessa a camada de compartilhamento da
//     VM (sshfs ou virtiofs), e na configuracao x86_64 emulada em Apple Silicon
//     o mesmo trabalho chega a uma ordem de grandeza mais caro. E o formato de
//     um node_modules de monorepo — muitos arquivos pequenos — que e o pior
//     caso dessa camada.
//
// O padrao vem da plataforma, e nao de um numero fixo, porque um prazo
// dimensionado para o Colima transforma um agente travado no Linux em meia hora
// de espera silenciosa. Qualquer das duas pontas pode ser sobrescrita por
// variavel de ambiente quando a maquina fugir do perfil — uma VM Linux
// carregada, um mac ja aquecido:
//
//   SANDCASTLE_SETUP_TIMEOUT_MIN=45 npx tsx .sandcastle/main.ts
//
// O que **nao** varia por ambiente esta nos comentarios de `onSandboxReady`: o
// store do pnpm e o cache do turbo fora da montagem sao corretos nos dois
// lugares, e la se explica por que.
const IS_LINUX_NATIVE = process.platform === 'linux';

const minutes = (envVar: string, fallback: number): number => {
  const raw = process.env[envVar];
  if (raw === undefined || raw === '') return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${envVar} deve ser um numero de minutos maior que zero; veio ${JSON.stringify(raw)}`);
  }
  return parsed;
};

// Teto do `pnpm install && pnpm build`. Medido: ~1m50 de install (inclui o
// `uv sync` do types-py) e ~9min de build frio nos 22 pacotes sob Colima
// emulado. O padrao do sandcastle e 60s, que estoura ainda no install.
const SETUP_TIMEOUT_MIN = minutes('SANDCASTLE_SETUP_TIMEOUT_MIN', IS_LINUX_NATIVE ? 15 : 30);

// Silencio tolerado do agente. Existe para pegar agente de fato travado, com
// folga para o silencio legitimo de um comando longo — um `pnpm test` deste
// monorepo passa minutos sem imprimir nada. O padrao do sandcastle e 600s, e
// ele ja matou uma rodada no meio da task-071.
const IDLE_TIMEOUT_MIN = minutes('SANDCASTLE_IDLE_TIMEOUT_MIN', IS_LINUX_NATIVE ? 15 : 30);

// Recorte da fila. Sem ele, a rodada pega a primeira task aberta do projeto;
// com ele, a primeira de um grupo. `SANDCASTLE_TASK` passa na frente dos dois.
//
//   SANDCASTLE_GROUP=g-n1xf2yf7 pnpm sandcastle
const envVar = (name: string): string => process.env[name] ?? '';
const GROUP = envVar('SANDCASTLE_GROUP');
const TASK = envVar('SANDCASTLE_TASK');

// Quantas vezes o agente e chamado para a mesma task. A segunda chamada existe
// para a task que nao coube numa so: ela encontra a task `in-progress` e os
// commits da primeira, e continua. Quem termina antes emite o sinal de fim.
const MAX_ITERATIONS = (() => {
  const raw = envVar('SANDCASTLE_MAX_ITERATIONS');
  if (raw === '') return 2;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`SANDCASTLE_MAX_ITERATIONS deve ser um inteiro maior que zero; veio ${JSON.stringify(raw)}`);
  }
  return parsed;
})();

// O modelo da rodada. Opus por padrao; um lote de pouca invencao — dados numa
// estrutura que outra task ja definiu — roda com um modelo mais barato:
//
//   SANDCASTLE_TASK=263 SANDCASTLE_MODEL=claude-sonnet-5-5 pnpm sandcastle
//
// Validado aqui, e nao no meio da rodada: um id errado so apareceria depois do
// setup, minutos adiante.
const MODEL = (() => {
  const raw = envVar('SANDCASTLE_MODEL');
  if (raw === '') return 'claude-opus-5-5';
  if (!/^claude-[a-z0-9-]+$/.test(raw)) {
    throw new Error(
      `SANDCASTLE_MODEL deve ser um id de modelo Claude (ex.: claude-sonnet-5-5); veio ${JSON.stringify(raw)}`,
    );
  }
  return raw;
})();

// ---------------------------------------------------------------------------
// A task e a branch da rodada, decididas no host

const diz = (linha: string): void => {
  process.stdout.write(`${linha}\n`);
};

const git = (...args: string[]): string => execFileSync('git', args, { encoding: 'utf8', stdio: 'pipe' }).trim();

type TaskinConfig = {
  automation?: { defaultBranch?: string; originBranch?: string; branchPrefixes?: Record<string, string> };
  hookConfig?: { baseBranch?: string };
};
const config = JSON.parse(readFileSync('.taskin.json', 'utf8')) as TaskinConfig;

// A branch de integracao, pela mesma ordem do `taskin start`.
const BASE_BRANCH =
  envVar('SANDCASTLE_BASE_BRANCH') ||
  config.hookConfig?.baseBranch ||
  config.automation?.originBranch ||
  config.automation?.defaultBranch ||
  'develop';

// A fila vem da CLI compilada deste checkout, e nao do `pnpm taskin`: o `tsx`
// resolve os pacotes do workspace pelo `dist` de qualquer jeito, e sem build o
// erro dele e uma pilha de ERR_MODULE_NOT_FOUND que nao diz o que fazer.
const CLI = 'packages/cli/dist/index.js';
if (!existsSync(CLI)) {
  throw new Error(`${CLI} nao existe: rode \`pnpm install && pnpm build\` antes da rodada.`);
}
const listagem: unknown = JSON.parse(
  execFileSync('node', [CLI, 'list', '--json', '--open'], { encoding: 'utf8', stdio: 'pipe' }),
);
const escolha = escolherTarefa({
  tarefas: tarefasDaListagem(listagem),
  ...(TASK && { pedida: TASK }),
  ...(GROUP && { grupo: GROUP }),
});
if (escolha.tipo === 'sem_tarefa') {
  diz(`rodada: nada a fazer, ${escolha.motivo}.`);
  process.exit(0);
}
const tarefa = escolha.tarefa;
const BRANCH = branchDaTarefa(tarefa, config.automation?.branchPrefixes);

// A branch parte de `origin/<base>`, e nao da ref local: commits que so existem
// neste clone nao entram no trabalho do agente. Por isso a task tem de estar
// publicada la; sem ela, o agente abriria uma branch sem o arquivo da task.
git('fetch', 'origin', `+refs/heads/${BASE_BRANCH}:refs/remotes/origin/${BASE_BRANCH}`);
const BASE_REF = `origin/${BASE_BRANCH}`;
const arquivosNaBase = git('ls-tree', '--full-tree', '--name-only', BASE_REF, 'TASKS/').split('\n');
if (!arquivosNaBase.some((arquivo) => arquivo.startsWith(`TASKS/task-${tarefa.id}-`))) {
  throw new Error(`a task ${tarefa.id} ainda nao esta em ${BASE_REF}: publique-a antes da rodada.`);
}

// Docker emulado e o jeito mais caro de descobrir que a rodada nao vai rodar:
// num Mac com Apple Silicon e um Docker x86_64, o setup deste monorepo passou
// de 30 minutos sem terminar (ensaio da task-270). O aviso sai antes do setup.
const arquiteturaDoDocker = (() => {
  try {
    return execFileSync('docker', ['info', '--format', '{{.Architecture}}'], {
      encoding: 'utf8',
      stdio: 'pipe',
    }).trim();
  } catch {
    throw new Error('o Docker nao respondeu: confira `docker info` (e o DOCKER_HOST, ou o contexto ativo).');
  }
})();
if (process.arch === 'arm64' && arquiteturaDoDocker === 'x86_64') {
  diz('rodada: AVISO: o Docker ativo e x86_64 e esta maquina e arm64. Emulado, o setup pode nao caber no prazo.');
  diz('rodada: AVISO: use um Docker arm64 (ver "Docker no macOS" em .sandcastle/README.md).');
}

diz(`rodada: task ${tarefa.id} (${tarefa.titulo})`);
diz(`rodada: branch ${BRANCH}, a partir de ${BASE_REF}, modelo ${MODEL}`);

const resultado = await run({
  // A name for this run, shown as a prefix in log output.
  name: 'worker',

  // Sandbox provider — runs the agent inside an isolated container.
  // O nome da imagem e fixo. O padrao do Sandcastle deriva o nome da pasta, e
  // este repositorio vive em varias worktrees com nomes diferentes: cada uma
  // pediria uma imagem propria, igual as outras.
  // O cache do turbo fora da montagem vale tambem para o agente, e nao so para
  // o setup: sem isto o `pnpm test` que ele roda tenta escrever no caminho do
  // host (ver o comentario de `onSandboxReady`) e o agente perde tempo
  // descobrindo o `TURBO_CACHE_DIR` sozinho.
  sandbox: docker({
    imageName: 'sandcastle:taskin',
    env: {
      TURBO_CACHE_DIR: '/home/agent/.turbo-cache',
      TURBO_TELEMETRY_DISABLED: '1',
    },
  }),

  // The agent provider. O modelo vem de SANDCASTLE_MODEL (ver acima).
  agent: claudeCode(MODEL),

  // Path to the prompt file. Shell expressions inside are evaluated inside the
  // sandbox at the start of each iteration, so the agent always sees fresh data.
  promptFile: './.sandcastle/prompt.md',

  // Substituido no prompt antes de expandir os blocos de shell.
  promptArgs: { TASK: tarefa.id, BRANCH, BASE_BRANCH },

  // Teto de chamadas do agente para a task da rodada (ver MAX_ITERATIONS).
  maxIterations: MAX_ITERATIONS,

  // Dimensionado pelo perfil de ambiente no topo do arquivo.
  idleTimeoutSeconds: IDLE_TIMEOUT_MIN * 60,

  // Os commits ficam na branch da task, que o Sandcastle cria a partir da
  // branch de integracao do remoto (ou reaproveita, se ja existir). Nada e
  // mesclado de volta: integrar e de quem revisa.
  branchStrategy: { type: 'branch', branch: BRANCH, baseBranch: BASE_REF },

  // Sem copyToWorktree aqui, apesar de o template sugerir: o node_modules do
  // pnpm e quase todo symlink para o store do host, e copiar isso para dentro
  // do container produz links pendurados. A instalacao roda inteira la dentro.

  // Lifecycle hooks — commands grouped by where they run (host or sandbox).
  hooks: {
    sandbox: {
      // onSandboxReady runs once after the sandbox is initialised and the repo is
      // synced in, before the agent starts.
      //
      // O build faz parte do setup, e nao e zelo: a CLI resolve as dependencias
      // do workspace pelo `dist`, entao `pnpm taskin` so enxerga o codigo atual
      // depois de compilar. Sem isso o agente comanda uma versao antiga de si
      // mesmo.
      //
      // O prazo vem de SETUP_TIMEOUT_MIN, no topo do arquivo, onde estao a
      // medicao e a diferenca entre os dois ambientes.
      //
      // O `store-dir` fora da montagem e o que faz o resto funcionar, e custou
      // duas tentativas erradas antes de aparecer.
      //
      // Deixado a si, o pnpm move o store para **dentro** da worktree montada e
      // linka por hardlink — que sobre virtiofs falha com ENOENT no meio do
      // `importPackage`. Forcar `package-import-method=copy` resolvia o install
      // e criava outro problema: os binarios copiados chegavam sem bit de
      // execucao, e a iteracao seguinte morria com `turbo: Permission denied`.
      //
      // Com o store no sistema de arquivos do proprio container, o pnpm percebe
      // que origem e destino estao em dispositivos diferentes, escolhe copiar
      // por conta propria, e as permissoes chegam certas.
      //
      // Um comando so, encadeado com `&&`, e nao duas entradas no array: o
      // install precisa **terminar** antes de o build comecar, e duas entradas
      // nao garantem isso. O sintoma de deixar solto e traicoeiro — o build
      // encontra o `node_modules` pela metade, dispara um install proprio (sem
      // a flag de copia) e morre no hardlink do virtiofs, de modo que o erro
      // aponta para o build quando o problema estava no install.
      //
      // O `TURBO_CACHE_DIR` tambem nao e gosto: a worktree e um **git
      // worktree**, cujo `.git` e um arquivo apontando para o caminho absoluto
      // do repositorio no host. O turbo lê isso para achar a raiz e tenta
      // escrever o cache la dentro — onde o sandcastle montou o repositorio
      // real como somente-leitura. O cache vai para o sistema de arquivos do
      // proprio container.
      onSandboxReady: [
        {
          command:
            'pnpm install --config.store-dir=/home/agent/.pnpm-store && ' +
            'TURBO_CACHE_DIR=/home/agent/.turbo-cache TURBO_TELEMETRY_DISABLED=1 pnpm build',
          timeoutMs: SETUP_TIMEOUT_MIN * 60_000,
        },
      ],
    },
  },
});

// ---------------------------------------------------------------------------
// Depois da rodada: o que ficou e o que falta, que e de quem lancou

diz(`\nrodada: ${resultado.iterations.length} iteracao(oes), ${resultado.commits.length} commit(s) em ${BRANCH}`);
for (const commit of resultado.commits) diz(`  ${commit.sha.slice(0, 8)}`);

// A autoria e de quem lancou a rodada. A imagem desliga a atribuicao do Claude
// Code e o prompt repete a regra; isto aqui e a conferencia, para o caso de as
// duas falharem.
const atribuidos = resultado.commits.filter((commit) =>
  /^(co-authored-by:|.*generated with)/im.test(git('log', '-1', '--format=%B', commit.sha)),
);
if (atribuidos.length > 0) {
  diz(
    `rodada: ${atribuidos.length} commit(s) com linha de atribuicao do agente ` +
      `(${atribuidos.map((commit) => commit.sha.slice(0, 8)).join(', ')}). Reescreva as mensagens antes de enviar.`,
  );
}

if (resultado.preservedWorktreePath) {
  diz(`rodada: a worktree ficou em ${resultado.preservedWorktreePath}, com mudancas nao commitadas.`);
}

if (resultado.commits.length === 0) {
  diz('rodada: nenhum commit. A task continua como estava.');
} else {
  diz(
    [
      '',
      'O que falta, e e seu:',
      `  1. revisar:  git log --stat ${BASE_REF}..${BRANCH}`,
      `  2. enviar:   git push -u origin ${BRANCH}`,
      `  3. integrar: git switch ${BASE_BRANCH} && git merge --ff-only ${BASE_REF} && \\`,
      `               git merge --no-ff ${BRANCH} -m "chore: integra ${BRANCH} no ${BASE_BRANCH}" && git push`,
    ].join('\n'),
  );
}
