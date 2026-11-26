# Workflows de integração contínua (CI) com SAST

Estes dois arquivos são os workflows do GitHub Actions do projeto:

- `ci.yml` — testes do backend, verificação das tabelas (`scripts/verificar_tabelas.py`), build e lint do
  frontend, **SAST** com Bandit (Python) e Semgrep (Python e TypeScript) e auditoria de dependências;
- `codeql.yml` — **SAST** do GitHub (CodeQL) para Python e TypeScript.

O GitHub só executa workflows que estão em `.github/workflows/`. Copie os dois arquivos para essa pasta
na raiz do repositório antes de enviar o projeto ao GitHub:

```powershell
mkdir .github\workflows -Force
copy ci\ci.yml .github\workflows\
copy ci\codeql.yml .github\workflows\
```
