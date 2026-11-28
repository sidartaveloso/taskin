# 🔍 Task Markdown Linter - Guia de Uso

O Taskin inclui um linter de validação para arquivos markdown de tasks, **independente de linguagem** e utilizável em qualquer projeto.

## 📦 Instalação

### Opção 1: Global (Recomendado)

```bash
npm install -g taskin
# ou
pnpm add -g taskin
# ou
yarn global add taskin
```

### Opção 2: npx (Sem instalação)

```bash
npx taskin lint
```

### Opção 3: Como dependência do projeto

```bash
npm install --save-dev taskin
# ou
pnpm add -D taskin
# ou
yarn add -D taskin
```

## 🚀 Uso Básico

### Linha de comando

```bash
# Validar TASKS/ no diretório atual
taskin lint

# Validar diretório customizado
taskin lint --path ./meu-projeto/TASKS

# Forma curta
taskin lint -p /caminho/absoluto/TASKS
```

### Output de Exemplo

```
📋 Linting task files in: TASKS

✅ All 5 task files are valid!
```

Ou em caso de erros:

```
📋 Linting task files in: TASKS

❌ Found 3 errors in 2 files:

📄 task-001-implementar-api.md
  ❌ Invalid filename format. Expected: task-NNN-description.md

📄 task-002-criar-testes.md
  ❌ Missing required metadata field: Status
  ⚠️  Invalid status value: 'in progress' (expected: pending, in-progress, done, blocked)

✖ Validation failed with 3 errors
```

## 🐍 Integração com Python

```python
import subprocess
import sys

def validate_tasks(tasks_dir="TASKS"):
    """Valida arquivos markdown de tasks usando o Taskin CLI."""
    result = subprocess.run(
        ["npx", "taskin", "lint", "--path", tasks_dir],
        capture_output=True,
        text=True
    )

    print(result.stdout)

    if result.returncode != 0:
        print(result.stderr, file=sys.stderr)
        sys.exit(1)

    return True

if __name__ == "__main__":
    validate_tasks()
```

## 💎 Integração com Ruby

```ruby
# validate_tasks.rb
def validate_tasks(tasks_dir = 'TASKS')
  output = `npx taskin lint --path #{tasks_dir}`
  success = $?.success?

  puts output

  unless success
    puts "❌ Task validation failed"
    exit 1
  end

  true
end

validate_tasks if __FILE__ == $PROGRAM_NAME
```

## 🦀 Integração com Rust

```rust
use std::process::{Command, exit};

fn validate_tasks(tasks_dir: &str) -> Result<(), String> {
    let output = Command::new("npx")
        .args(&["taskin", "lint", "--path", tasks_dir])
        .output()
        .expect("Failed to execute taskin lint");

    println!("{}", String::from_utf8_lossy(&output.stdout));

    if !output.status.success() {
        eprintln!("{}", String::from_utf8_lossy(&output.stderr));
        return Err("Task validation failed".to_string());
    }

    Ok(())
}

fn main() {
    if let Err(e) = validate_tasks("TASKS") {
        eprintln!("{}", e);
        exit(1);
    }
}
```

## 🔧 Integração com Makefile

```makefile
.PHONY: lint-tasks
lint-tasks:
	@echo "🔍 Validating task files..."
	@npx taskin lint

.PHONY: test
test: lint-tasks
	@echo "✅ Tasks validated, running tests..."
	@npm test
```

## 🪝 Git Hooks (pre-commit)

### Usando Husky (Node.js)

```bash
# Instalar husky
npm install --save-dev husky

# Adicionar hook
npx husky add .husky/pre-commit "npx taskin lint"
```

### Hook manual

Criar `.git/hooks/pre-commit`:

```bash
#!/bin/sh

echo "🔍 Validating task files..."

npx taskin lint

if [ $? -ne 0 ]; then
    echo "❌ Task validation failed. Please fix the errors before committing."
    exit 1
fi

echo "✅ Task validation passed!"
```

Tornar executável:

```bash
chmod +x .git/hooks/pre-commit
```

## 📋 Formato de Task Esperado

### Estrutura do Arquivo

O formato que o `taskin new` gera, e o que o lint confere. Os campos de
metadado ficam logo abaixo do título, cada um como item de lista (`- `):

```markdown
# 🧩 Task 001 — Criar endpoint de usuários

- Status: pending
- Type: feat
- Assignee: joao-silva
- Priority: 150
- Group: g-api
- Difficulty: 3

## Description

Implementar endpoint REST para gerenciamento de usuários.

## Tasks

- [ ] Endpoint POST /users criado
- [ ] Validação de dados implementada
- [ ] Testes unitários escritos

## Notes

- Usar Express.js
- Validar com Zod
```

Crie tasks com `taskin new`, e não à mão: a CLI numera, resolve o responsável
pelo registro de usuários e monta o cabeçalho neste formato.

### Regras de Validação

#### Filename

- Padrão: `task-NNN-description.md`
- Exemplos válidos:
  - ✅ `task-001-criar-api.md`
  - ✅ `task-042-refatorar-testes.md`
  - ✅ `task-001.md` (sem descrição também vale)
  - ❌ `tarefa-01.md` (formato errado)
  - ❌ `task-1.md` (número deve ter 3 dígitos)
- O número é único: dois arquivos `task-027-*.md` são **erro**, com os
  caminhos dos dois. O `start`, o `review` e o `finish` recusam o número
  repetido com a mesma mensagem, em vez de pegar um dos arquivos.
- O `--fix` renumera todos menos o mais antigo (data do commit que criou o
  arquivo; sem histórico, a data do arquivo; no empate, fica com o número o que
  não está `done`) para o próximo número livre: nome do arquivo, por `git mv`,
  título e uma nota no fim. Ajusta os links ao arquivo renomeado em todo arquivo
  versionado, e só lista o que pede alguém para decidir: menções soltas como
  `task-027`, com arquivo e linha, e as branches `*/task-027*`, que não mexe.

#### Título (H1)

- O arquivo começa com um título de nível 1 no formato `# Task NNN — Título`
  (o `taskin new` põe um 🧩 na frente)
- Pede ao menos uma seção `##`; sem nenhuma, é aviso

#### Metadata

Cada campo é um item de lista (`- Status: pending`). Escrito sem o `- `, o
campo não é lido — a task aparece sem status.

**Status** (obrigatório)

- Valores válidos: `pending`, `in-progress`, `paused`, `in-review`, `blocked`, `done`, `canceled`
- Exemplo: `- Status: pending`
- `- Status: todo`, nome antigo de `pending`, é erro, e `taskin lint --fix` o reescreve para `pending`. A leitura do provider já entrega `pending`

**Type** (obrigatório)

- Valores válidos: `feat`, `fix`, `chore`, `docs`, `refactor`, `test`
- Exemplo: `- Type: feat`

**Assignee** (opcional)

- Formato: o **id** do usuário em `.taskin/.taskin-users.json`, e não o nome de exibição — o nome muda, o id é a chave do registro
- Exemplo: `- Assignee: joao-silva`
- `- Assignee: João Silva` (nome de exibição) gera aviso, e `taskin lint --fix` o reescreve para o id

**Priority** (opcional)

- Um inteiro a partir de 1, e é uma **posição na fila**, não uma nota: o
  **número menor vem primeiro**. Tarefa sem `Priority` fica atrás de todas as
  numeradas
- Exemplo: `- Priority: 150`
- Prefira `taskin priority <id> --top`, `--before <id>` ou `--after <id>` a
  escrever o número à mão: a CLI escolhe um número que cabe entre os vizinhos

**Group** (opcional)

- O id de um grupo do registro (`.taskin/.taskin-groups.json`), criado com `taskin group create`
- Exemplo: `- Group: g-api`

**Difficulty** (opcional)

- Um inteiro de 1 a 5
- Exemplo: `- Difficulty: 3`

## 🎯 CI/CD Integration

### GitHub Actions

```yaml
name: Validate Tasks

on:
  pull_request:
    paths:
      - 'TASKS/**'
  push:
    branches:
      - main
    paths:
      - 'TASKS/**'

jobs:
  lint-tasks:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3

      - name: Setup Node.js
        uses: actions/setup-node@v3
        with:
          node-version: '18'

      - name: Validate task files
        run: npx taskin lint
```

### GitLab CI

```yaml
lint-tasks:
  image: node:18
  script:
    - npx taskin lint
  only:
    changes:
      - TASKS/**
```

### Jenkins

```groovy
pipeline {
    agent any

    stages {
        stage('Validate Tasks') {
            when {
                changeset "TASKS/**"
            }
            steps {
                sh 'npx taskin lint'
            }
        }
    }
}
```

## ⚙️ Configuração VSCode

Para autocomplete e validação em tempo real, adicione ao `.vscode/settings.json`:

```json
{
  "files.associations": {
    "task-*.md": "markdown"
  },
  "yaml.schemas": {
    ".vscode/task-markdown.schema.json": "TASKS/task-*.md"
  }
}
```

O schema JSON já está incluído no repositório do Taskin em `.vscode/task-markdown.schema.json`.

## 🚦 Exit Codes

- `0` - Nenhum erro (avisos não mudam o código)
- `1` - Sobrou erro de validação — **também com `--fix`**: ele corrige o que dá e sai com `1` se restar erro que não sabe corrigir, como um anexo acima do teto

Útil para scripts e CI/CD:

```bash
taskin lint && echo "✅ Validação OK" || echo "❌ Validação falhou"
```

## 📊 Programmatic Usage (Node.js/TypeScript)

Se você está construindo ferramentas que precisam validar tasks programaticamente:

```typescript
import { TaskLinter } from 'taskin/dist/lib/task-linter';

const linter = new TaskLinter();
const result = await linter.lint('./TASKS');

if (result.errors.length > 0) {
  console.error(`Found ${result.errors.length} errors`);
  TaskLinter.printResults(result);
  process.exit(1);
}

console.log('✅ All tasks valid');
```

## 🤝 Contribuindo

Encontrou um bug ou quer sugerir melhorias no linter?

1. Abra uma issue: https://github.com/seu-usuario/taskin/issues
2. Envie um PR com testes
3. Siga o guia de contribuição

## 📚 Mais Recursos

- [README Principal](../README.md)
- [Documentação CLI](../packages/cli/README.md)
- [Exemplos de Tasks](../TASKS/)
- [JSON Schema](../.vscode/task-markdown.schema.json)
