# 🧩 Task 256 — Guia do fluxo de Git para repositórios geridos pelo taskin: integrar, promover e lançar, variações para repositório público e privado, e o bloco para o README de cada repositório

- Status: pending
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

- [ ] `docs/FLUXO-DE-GIT.md` com o fluxo, os diagramas, as variações e o bloco para colar
- [ ] O README aponta para o guia, na seção de documentação e na de Git Flow
- [ ] O guia diz o que o taskin faz sozinho e o que é feito à mão em cada passo
- [ ] Nenhum nome de projeto ou cliente real
- [ ] Sidarta Veloso revisa

## Notes

- Relacionadas: task-019 e task-135 (autoSync e o quadro de status), task-206 (papel de revisor e branch padrão protegida).
- Fica para uma task própria: a promoção para a `staging` como comando do taskin.
