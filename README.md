# Simulador de Içamento – Guindastes MD 300L e TM 130

Sistema web para simular a instalação do guindaste, o posicionamento da carga e verificar, com base
nas **tabelas de carga dos fabricantes**, se o içamento está:

| Cor | Situação | Critério (carga efetiva ÷ capacidade da tabela) |
|---|---|---|
| 🟢 Verde | **Ok** | abaixo de 75% |
| 🟡 Amarelo | **Próximo do limite** | de 75% a 90% |
| 🟠 Laranja | **No limite máximo** | de 90% a 100% |
| 🔴 Vermelho | **Ultrapassou o limite** | acima de 100% |
| ⚪ Cinza | **Inviável** | fora do alcance, fora da área de giro, altura insuficiente, célula vazia na tabela ou **carga colidindo com o guindaste** |

Os percentuais acima são o padrão. Em cada projeto, o dono e quem tem permissão de edição podem
alterá-los em **Limites de situação** (sempre crescentes e no máximo 100% da tabela do fabricante).

> ⚠️ Ferramenta de apoio acadêmico. Não substitui o plano de rigging assinado por profissional habilitado.

---

## Arquitetura

```
┌──────────── navegador ────────────┐        ┌─────────── nuvem (docker compose) ───────────┐
│ React + TypeScript + Vite         │  HTTPS │ web  : nginx (arquivos do React + proxy /api) │
│ React Three Fiber (three.js) → 3D │ ─────► │ api  : FastAPI (Python) + motor de cálculo    │
│ Zustand (estado) · Tailwind (UI)  │        │ db   : PostgreSQL 16 (não exposto à internet) │
└───────────────────────────────────┘        └───────────────────────────────────────────────┘
```

```
backend/
  app/
    engine/calc.py         ← motor de cálculo (raio, giro, geometria da lança, consulta à tabela)
    engine/charts.py       ← leitura/validação das tabelas
    data/cranes/*.json     ← tabelas de carga digitalizadas (MD 300L e TM 130)
    routers/               ← auth, admin, projects (+ compartilhamento, PDF), cranes/simulate, users
    security.py            ← Argon2id, JWT, refresh token, rate limit
    report.py              ← relatório PDF (ReportLab)
  tests/                   ← pytest
frontend/
  src/editor/              ← cena 3D, modelo do guindaste, painéis de entrada e resultado
  src/pages/               ← login, troca de senha, projetos, editor, administração
  nginx.conf               ← proxy + cabeçalhos de segurança (CSP etc.)
```

### Como a cena funciona
- O **guindaste fica fixo** no centro da cena. A carga é posicionada pelo **raio** e pela **rotação do eixo (giro)**,
  digitando os valores ou arrastando a carga.
- Medidas do projeto: peso da carga, dimensões da carga, relevo da carga, relevo do guindaste, raio,
  comprimento da lança e rotação do eixo (além de gancho, acessórios, elevação e lingas).
- **Clique** no guindaste ou na carga para abrir uma janelinha com os dados de cada um.
- **Vistas** (como em programas de CAD): barra no canto da cena ou **barra de espaço** → frente, trás, laterais,
  topo, 45° e enquadrar. Botão esquerdo ou do meio gira, direito move, roda dá zoom.
- **Colisão:** se a carga encostar no caminhão, na cabine, nas sapatas, na base giratória ou na lança, o sistema
  avisa, pinta a parte atingida de vermelho e marca a posição como inviável.

### Fluxo da simulação
1. O usuário arrasta a carga na cena 3D ou digita os valores (raio, giro, peso, alturas…).
2. O frontend envia a cena para `POST /api/simulate` (~90 ms após a última alteração; durante o arraste, ~40 ms).
3. O backend calcula e devolve a situação, os números e o **mapa de capacidade** (os anéis coloridos no chão).
4. Ao salvar, o projeto vai para o banco com um resumo do resultado (usado nos cartões da lista).

---

## Como o cálculo funciona (`backend/app/engine/calc.py`)

1. **Raio** = distância horizontal do **centro de giro** do guindaste ao centro da carga.
2. **Ângulo de giro** = ângulo da carga em relação à frente do caminhão (0° = frente, 180° = traseira).
   Define a área/zona da tabela:
   - **MD 300L:** *Área frontal* (±55° da frente, conforme o desenho de 110° do catálogo) ou *Áreas lateral e traseira*.
   - **TM 130:** giro de 120° na traseira: *Zona I* (0°–16° do eixo) e *Zona II* (16°–60°). Fora disso = inviável.
3. **Carga efetiva** = peso da carga + gancho/moitão + acessórios (lingas, manilhas…).
   A tabela da MD informa que a capacidade *inclui* o gancho (235 kg principal / 67 kg JIB), por isso ele é somado.
4. **Geometria da lança:** com o comprimento informado pelo operador, calcula o ângulo que coloca a ponta sobre a carga
   (`cos θ = R / L`; com JIB, resolve numericamente) e a altura disponível do gancho. Compara com a
   **altura necessária** = diferença de cota do terreno + altura de elevação + altura da carga + altura das lingas.
5. **Consulta à tabela (regras conservadoras):**
   - raio entre duas linhas → usa a **próxima linha maior**;
   - comprimento de lança entre duas colunas → usa a **próxima coluna maior**;
   - tabela por ângulo (JIB da TM) → usa o **menor** valor entre os ângulos vizinhos;
   - célula vazia → **não permitido**.
6. O **comprimento da lança é sempre informado pelo operador**: o sistema não escolhe, não sugere e não ajusta esse valor. Sem ele (ou fora da faixa do guindaste) o cálculo não é feito. Com JIB, a lança principal é considerada totalmente estendida, como exige a tabela.
7. **Utilização** = carga efetiva ÷ capacidade → cor/situação, conforme os limites do projeto.
8. **Colisão:** a carga é tratada como um bloco (comprimento no sentido da lança × largura × altura) que sobe na
   vertical do piso até a altura de elevação. Se esse volume cruzar o caminhão, a cabine, as sapatas, a base
   giratória ou a lança, a posição é **inviável**. Carga apoiada *sobre* a carroceria (relevo da carga = altura
   da carroceria) não conta como colisão. Os volumes do guindaste são aproximados pelas medidas do catálogo.

### Tabelas digitalizadas e premissas (confirme com a empresa)
- **MD 300L:** lança principal (10,5 m a 32,1 m, áreas frontal e lateral/traseira) e JIB 9,0 / 15,5 / 20,0 m
  com offsets de 10°, 25° e 40°. Sapatas totalmente estendidas. O valor *JIB 20 m / 25° / lateral / 26 m = 100 kgf*
  foi transcrito como está impresso (parece erro de impressão).
- **TM 130:** lança principal pelo diagrama radial (4 a 12 m) e JIB 5,1 m pela tabela por ângulo.
  O catálogo **não informa o peso do gancho**: o sistema usa **150 kg** (principal) e **50 kg** (JIB) como estimativa,
  editável em cada projeto. A área de trabalho foi considerada na **traseira** do caminhão.
- Alturas de articulação da lança (1,5 m na MD, 2,9 m na TM) e folga de gancho foram estimadas pelos desenhos
  do catálogo. Ficam em `data/cranes/*.json` → `geometry`.

### Adicionar outro modelo de guindaste
Crie um novo arquivo em `backend/app/data/cranes/` seguindo o formato dos existentes
(`sectors`, `configurations[].tables[setor] = {axis, keys, columns[{boom_length_m, values}]}`).
Na inicialização ele é validado e **cadastrado no banco**: modelo, configurações e uma tabela normalizada por
configuração e setor (`load_charts`), cada uma com o **hash SHA-256** do conteúdo.

Tabelas já cadastradas não são sobrescritas pelos arquivos. Para recadastrar depois de corrigir uma transcrição
(novo hash), rode com a conexão do dono do banco:
`python -c "from app.db import SessionLocal; from app.engine.registry import register_catalog; register_catalog(SessionLocal(), replace=True)"`

---

## Segurança

| Tema | Implementação |
|---|---|
| Senhas | **Argon2id**; mínimo 10 caracteres com letras e números; senha temporária obrigatoriamente trocada no 1º acesso |
| Sessão | Token de acesso JWT de **15 min** mantido só em memória (não fica em localStorage) + **refresh token** opaco em cookie `HttpOnly; Secure; SameSite=Strict; Path=/api/auth` |
| Roubo de sessão | Refresh token com **rotação** (vale uma vez); reutilização detectada → **todas as sessões do usuário são derrubadas** |
| Força bruta | Conta bloqueada 15 min após 5 erros; limite por IP no backend e no nginx; mesmo tempo de resposta p/ e-mail inexistente |
| Revogação imediata | Desativar usuário, trocar/resetar senha ou mudar perfil invalida na hora os tokens já emitidos (`token_version`) |
| Autorização | Todo acesso a projeto verifica dono/compartilhamento no backend. Sem acesso → **404** (não revela que o projeto existe). IDs são UUID |
| Compartilhamento | Por e-mail exato (não existe lista pública de usuários). Permissões **Pode ver** / **Pode editar**; só o dono recompartilha ou exclui; quem recebeu pode sair do projeto |
| Privacidade | Administradores gerenciam contas mas **não veem projetos de outros** |
| Edição simultânea | Controle de versão: se outra pessoa salvou antes, o sistema avisa (HTTP 409) em vez de sobrescrever |
| Auditoria | Login, falhas, criação/alteração de usuários, compartilhamentos, exclusões e relatórios ficam em **Admin → Registro de atividades** |
| Navegador | CSP restritiva, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, HSTS |
| Infra | API roda como usuário não-root no container; documentação `/api/docs` desativada em produção; segredos só no `.env` |
| Validação | Todos os dados de entrada validados com Pydantic (faixas numéricas, tamanhos, e-mails); fora do domínio → bloqueio explícito |

### Diretrizes de cibersegurança

| Eixo | Diretriz | Onde está |
|---|---|---|
| Integridade das tabelas | Hash **SHA-256** de cada tabela calculado no cadastro e **conferido a cada carregamento**; divergência **bloqueia** a tabela (simulação "Inviável" com o motivo) e gera o evento `integridade_tabela_violada` | `engine/registry.py`; **Admin → Integridade** |
| Criptografia em trânsito | **Somente HTTPS com TLS 1.3** (`ssl_protocols TLSv1.3`); HTTP só redireciona; HSTS | `frontend/nginx.conf` |
| Criptografia em repouso | Histórico de simulações encriptado com **AES-256-GCM** (chave `DATA_ENCRYPTION_KEY` ou derivada da `SECRET_KEY` por HKDF) | `app/crypto.py`, `app/history.py` |
| Segurança em nuvem | Banco numa **rede Docker interna** (`internal: true`, sem porta publicada), acessível só pela API; a API usa um **papel de menor privilégio** (`APP_DB_USER`): sem DDL, só leitura nas tabelas de carga e só INSERT/SELECT no histórico e no registro de atividades; **WAF na borda** (nginx: assinaturas de SQL injection, XSS, path traversal, varredores, métodos e tamanhos) repetido na API | `docker-compose.yml`, `db/init/`, `app/main.py` (`APP_GRANTS`), `frontend/nginx.conf`, `app/waf.py` |
| Não repúdio e rastreabilidade | Histórico de simulações (criação, salvamento, relatório) com **encadeamento de hash** e **assinatura Ed25519** de cada registro; sessões com **JWT assinado digitalmente (EdDSA/Ed25519)**, chave pública em `/api/auth/public-key` | `app/history.py`, `app/security.py`; botão **Histórico** no projeto |
| Segurança no código | Entradas fora do domínio → bloqueio explícito; **SAST no CI**: Bandit (Python), Semgrep (Python e TypeScript), CodeQL (Python e TypeScript), auditoria de dependências | `ci/ci.yml` e `ci/codeql.yml` (copiar para `.github/workflows/` no repositório — ver `ci/LEIA-ME.md`) |

> A `SECRET_KEY` (ou `DATA_ENCRYPTION_KEY`/`SIGNING_KEY_FILE`) precisa ser preservada: trocá-la impede decifrar
> o histórico antigo e faz as assinaturas antigas aparecerem como inválidas na verificação.

---
