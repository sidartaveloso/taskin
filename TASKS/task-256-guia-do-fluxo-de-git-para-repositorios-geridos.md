# 🧩 Task 256 — Guia do fluxo de Git para repositórios geridos pelo taskin: integrar, promover e lançar, variações para repositório público e privado, e o bloco para o README de cada repositório

- Status: in-review
- Type: docs
- Assignee: sidartaveloso
- Group: g-p6cfbltl

## Description
O README descreve a sincronização do quadro de tasks (`autoSync`, `defaultBranch`, `originBranch`) e os hooks de revisão, mas não diz como um repositório gerido pelo taskin organiza as branches nem o que cada pessoa faz em cada passo. Cada repositório escreve o próprio documento, e o padrão completo (integrar na `develop`, promover para a `staging` em um commit por task, lançar na `main`) não está em lugar público nenhum.

Quem usa o taskin são os desenvolvedores dos repositórios que ele gerencia. Esta task escreve o guia para eles.

- **O fluxo recomendado:** as três branches, os três verbos (integrar, promover, lançar), os estados da task e quem faz cada passo, com os diagramas do Git e do ciclo da task.
- **Variações por tipo de repositório:** privado, com a equipe toda com escrita; e público, com PR, em que só mantenedores criam tasks e quem é de fora abre issue ou PR. Onde fica o quadro de tasks em cada caso, inclusive quando a `develop` é protegida.
- **Um bloco pronto para colar** no README ou no guia de contribuição de cada repositório, dizendo qual abordagem aquele repositório usa, com o diagrama.
- **O que ainda é manual:** a promoção para a `staging`, hoje feita por comando de cada repositório ou à mão.

Os exemplos são inventados: o guia não cita projeto real.

## Acceptance criteria

- [x] `docs/FLUXO-DE-GIT.md` com o fluxo, os diagramas, as variações e o bloco para colar
- [x] O README aponta para o guia, na seção de documentação e na de Git Flow
- [x] O guia diz o que o taskin faz sozinho e o que é feito à mão em cada passo
- [x] Nenhum nome de projeto ou cliente real
- [ ] Sidarta Veloso revisa

## Notes

- Relacionadas: task-019 e task-135 (autoSync e o quadro de status), task-206 (papel de revisor e branch padrão protegida).
- Ensaio de 28/11/2026, num repositório de teste com um remoto e dois clones: os comandos do guia foram rodados um a um, e o resultado está na seção "O que foi ensaiado" do guia. O ensaio achou três defeitos e dois pontos de desenho, registrados nas tasks 257 a 261, e o guia traz os limites em "Limites conhecidos".
- Tasks que saíram daqui: 257 (`new` fora da `defaultBranch`), 258 (primeira task de pessoa nova), 259 (quadro numa branch própria), 260 (promoção como comando) e 261 (`start` cria a branch).

## Nota para a promoção (28/11/2026)

O merge desta task na `develop` (`96dae1be`) foi feito a partir de uma `develop` local atrasada: a task-262 tinha sido integrada no remoto minutos antes (`02f56a7f`), e a branch desta task, rebaseada pelo `taskin review`, já a continha. Por isso o primeiro pai de `96dae1be` é a `develop` de antes da 262, e o `cherry-pick -m 1` desse merge levaria as duas tasks juntas.

- task-262: promover pelo merge dela, `git cherry-pick -m 1 02f56a7f`. Ele não aparece em `git log --first-parent --merges`, mas está no histórico.
- task-256: promover pelo intervalo da branch, `git cherry-pick --no-commit 02f56a7f..d714cbee`, que traz só o guia, os links do README e o arquivo da task.

O conteúdo da `develop` está correto; só a linha de primeiro pai ficou fora do padrão.
