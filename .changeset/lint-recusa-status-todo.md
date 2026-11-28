---
'@opentask/taskin-file-system-provider': patch
---

O `taskin lint` recusa `Status: todo`, nome antigo de `pending`, que não faz parte do `TaskStatus`; antes o aceitava como alias, e a task chegava ao `Task` com um status fora do tipo. O `taskin lint --fix` reescreve `todo` como `pending`, no bloco inline (em qualquer estilo) e ao migrar a seção `## Status`. A leitura do provider também entrega `pending` para `todo`, para quem lê sem passar pelo lint.
