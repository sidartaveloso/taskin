# 🧩 Task 271 — O teste da defaultBranch do config falha de forma intermitente dentro do container

- Status: pending
- Type: fix
- Assignee: To be defined
- Difficulty: 2

## Description
packages/cli/src/commands/config.default-branch.test.ts cria o repositório de teste numa pasta fixa dentro do pacote (.test-config-default-branch, em process.cwd()). Dentro de um container com o repositório montado do macOS, o git init dessa pasta falha em cerca de metade das execuções, com 'not in a git directory' ou 'detected dubious ownership', um caso diferente a cada vez. Com isso o taskin review não passa no pnpm test, e uma rodada do Sandcastle para em in-progress (visto no ensaio da task-270, três tentativas seguidas). Causa provável, a confirmar: a pasta fica na montagem do host e é apagada e recriada a cada caso. Proposta: comprovar a falha com um teste, criar o repositório num diretório temporário do sistema (mkdtemp em os.tmpdir()), como os testes de integração já fazem, e conferir os outros testes de config que usam pasta fixa dentro do pacote (config.test.ts, config.commit-language, config.ci-skip-tag, config.option-keys, config-manager.test.ts).

## Tasks
<!-- [x] feito · [ ] em aberto · [ ] ... — adiado: <razão> para o que se decidiu não fazer -->
- [ ] Task 1
- [ ] Task 2
- [ ] Task 3

## Notes
Add any relevant notes or links here.
