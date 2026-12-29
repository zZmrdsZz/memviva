# MemViva

[![npm version](https://img.shields.io/npm/v/memviva.svg)](https://www.npmjs.com/package/memviva)
[![npm downloads](https://img.shields.io/npm/dm/memviva.svg)](https://www.npmjs.com/package/memviva)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Live demo](https://img.shields.io/badge/demo-memviva.vercel.app-00c2ff.svg)](https://memviva.vercel.app)
[![CI](https://github.com/zZmrdsZz/memviva/actions/workflows/test.yml/badge.svg)](https://github.com/zZmrdsZz/memviva/actions/workflows/test.yml)

**Modelos são intercambiáveis. Memória é identidade.**

O MemViva é uma camada de memória pequena, aberta, portátil e local-first
para agentes de IA. Ele guarda a memória como afirmações explícitas
(*claims*) — cada uma com origem, confiança, validade e cadeia de
substituição — num arquivo JSONL simples, que você pode ler, comparar
(diff), copiar e levar com você.

> **Status: v0.3.2 — além da memória.** Perfil, objetivos, tarefas, skills,
> rotinas, políticas e auditoria junto das claims num JSONL com hash-chain:
> a identidade inteira do agente, portátil entre modelos. Zero dependências.
> pronta. Leia as [limitações honestas](#limitações-honestas) antes de
> construir em cima dele.

[English](README.md) · [Protocolo](docs/PROTOCOL.md) ·
[Roadmap](ROADMAP.md) · [Como contribuir](https://github.com/zZmrdsZz/memviva/blob/main/CONTRIBUTING.md) ·
[Segurança](https://github.com/zZmrdsZz/memviva/blob/main/SECURITY.md)


**Demo ao vivo:** https://memviva.vercel.app
## Por quê

Hoje, a memória dos agentes fica quase sempre presa dentro das
plataformas: opaca, difícil de inspecionar, difícil de exportar, e
perdida quando você troca de modelo ou de provedor. Mas o modelo é a
parte substituível. O que faz um agente ser *seu* — o que ele sabe sobre
você, seus projetos e suas decisões, de onde esse conhecimento veio e o
que substituiu o quê — é a memória.

A tese do MemViva é simples:

1. **Memória deve ser explícita.** Uma afirmação diz sobre quem/o quê ela
   fala, o que é afirmado, de onde veio e qual é a confiança.
2. **Memória deve ser inspecionável.** JSONL em texto puro, uma afirmação
   por linha. Sem blob binário, sem estado escondido.
3. **Memória deve ser corrigível.** Informação nova substitui a antiga
   sem apagar o histórico. Esquecer deixa uma lápide (*tombstone*), para
   você auditar o que foi removido e por quê.
4. **Memória deve ser portátil.** O mesmo arquivo funciona pela
   biblioteca, pela CLI ou por qualquer agente compatível com MCP.
   Troque de modelo; fique com a memória.

## Instalação

O MemViva está publicado no npm:

```sh
npm install memviva
# ou rode sem instalar:
npx memviva demo
npx memviva serve-mcp
```

Requer Node.js >= 20. O pacote é ESM, escrito em JavaScript com JSDoc
e declarações de tipos `.d.ts` incluídas. São **zero dependências de
runtime** e nenhuma etapa de build.

Para trabalhar a partir do código-fonte:

```sh
git clone https://github.com/zZmrdsZz/memviva.git
cd memviva
node --version
```

## Começo rápido (biblioteca)

```js
import { MemoryStore } from "memviva";

// Armazenamento persistente em arquivo JSONL:
const mem = new MemoryStore({ file: "./memory.jsonl" });

// Ou, sem argumentos, só em memória:
// const mem = new MemoryStore();

const claim = mem.remember({
  subject: "user",
  predicate: "prefers",
  value: "dark mode in every editor",
  source: "user said so in chat",
  confidence: 0.9,
  tags: ["preferences", "ui"],
});

console.log(claim.id, claim.status); // ex.: "<id> active"

const hits = mem.recall("editor preferences", { limit: 5 });
for (const { claim, score } of hits) {
  console.log(score.toFixed(3), claim.subject, claim.predicate, claim.value);
}

// Monta um bloco de contexto compacto, dentro de um orçamento de tokens:
const context = mem.buildContext("editor preferences", { tokenBudget: 500 });
console.log(context);
```

Veja [`examples/basic.mjs`](examples/basic.mjs) para uma versão executável.

## API

```js
import { MemoryStore } from "memviva";

const mem = new MemoryStore({ file: "./memory.jsonl" }); // ou new MemoryStore()
```

| Método | Retorna | Descrição |
| --- | --- | --- |
| `mem.remember({ subject, predicate, value, source, confidence, tags, validFrom, validUntil })` | claim | Guarda uma nova afirmação. Se ela conflitar com uma afirmação ativa existente de mesmo sujeito/predicado, a nova substitui a antiga; um `validFrom` futuro agenda a sucessora sem apagar a resposta de hoje. |
| `mem.recall(query, { limit })` | `[{ claim, score }]` | Ordena afirmações ativas para uma consulta em texto (léxico, estilo BM25). |
| `mem.forget(id, { reason })` | tombstone | Esquece uma afirmação. Ela ganha uma lápide, não é apagada em silêncio. |
| `mem.explain(id)` | `{ claim, chain, supersededBy, status }` | Mostra a afirmação, sua cadeia de substituição, o que a substituiu e seu status. |
| `mem.list({ status })` | claims | Lista afirmações, opcionalmente filtradas por status. |
| `mem.exportJSONL()` | `string` | Exporta todo o armazenamento como texto JSONL. |
| `mem.importJSONL(text)` | `{ imported, skipped }` | Importa texto JSONL, pulando linhas que não podem ser importadas. |
| `mem.buildContext(query, { tokenBudget })` | `string` | Monta um bloco de contexto pronto para prompt com as afirmações mais relevantes, dentro de um orçamento de tokens. |

Uma afirmação tem este formato:

```json
{
  "id": "…",
  "subject": "user",
  "predicate": "prefers",
  "value": "dark mode in every editor",
  "source": "user said so in chat",
  "confidence": 0.9,
  "createdAt": "2026-01-01T00:00:00.000Z",
  "validFrom": "2026-01-01T00:00:00.000Z",
  "validUntil": null,
  "supersedes": [],
  "tags": ["preferences", "ui"],
  "status": "active"
}
```

A semântica dos campos, os valores de status, a substituição e as
lápides estão especificados em [`docs/PROTOCOL.md`](docs/PROTOCOL.md).

## CLI

O pacote traz um binário `memviva`. Todo comando aceita
`--file <caminho>`; o arquivo padrão é `./memviva.jsonl`, ou o caminho
na variável de ambiente `MEMVIVA_FILE`, se definida.

```sh
memviva remember --subject user --predicate prefers --value "dark mode" --source "chat"
memviva recall "editor preferences"
memviva list
memviva explain <id>
memviva forget <id> --reason "user asked to forget"
memviva export > memory-backup.jsonl
memviva import memory-backup.jsonl
memviva demo
memviva serve-mcp
```

Rode `memviva --help` (ou `memviva <comando> --help`) para ver as flags
exatas suportadas pela sua cópia.

## Servidor MCP

O MemViva pode servir sua memória para qualquer agente compatível com
MCP via stdio (JSON-RPC):

```sh
memviva serve-mcp --file ./memory.jsonl
```

Ele expõe dezoito ferramentas: as de memória (`remember`, `recall`, `forget`,
`explain` e `stats`. Uma configuração de cliente pronta para adaptar está em
[`examples/mcp-config.json`](examples/mcp-config.json).

## Como funciona

- **Armazenamento:** JSONL amigável a append. Uma afirmação (ou lápide)
  por linha. Legível por humanos, comparável com diff, fácil de guardar
  no git.
- **Substituição:** quando uma afirmação nova substitui uma antiga de
  mesmo sujeito/predicado, a antiga permanece no histórico, ligada pela
  nova (`supersedes`), para o `explain` reconstruir a cadeia. Correção
  válida agora assume agora; afirmação com `validFrom` futuro é
  sucessora agendada e a atual continua ativa até aquela data.
- **Esquecimento:** o `forget` escreve uma lápide com o motivo.
  Afirmações esquecidas não aparecem mais no `recall`, mas a remoção em
  si é auditável.
- **Recall:** ordenação léxica (estilo BM25) sobre o texto das
  afirmações, ponderada por fatores como confiança e recência. Sem
  embeddings na v0.1.
- **Contexto:** o `buildContext` empacota as melhores afirmações num
  bloco de texto compacto que cabe num orçamento de tokens, pronto para
  colar num prompt.

## Limitações honestas

A v0.1 é deliberadamente pequena. Em especial:

- **Só ordenação léxica.** Pontuação estilo BM25, **sem embeddings** e
  sem busca semântica. Sinônimos e paráfrases podem não casar.
- **Sem sincronização.** O arquivo JSONL é local. Copiar entre máquinas
  é com você (git funciona bem).
- **Sem criptografia.** O arquivo é texto puro. Quem lê o arquivo, lê a
  memória. Veja [`SECURITY.md`](https://github.com/zZmrdsZz/memviva/blob/main/SECURITY.md).
- **Um único escritor.** Um processo por vez deve escrever num dado
  arquivo. Escritores simultâneos podem intercalar ou perder atualizações.
- **Não é um banco vetorial**, nem substitui sistemas como mem0, Letta
  ou Zep em escala. Eles resolvem problemas maiores, hospedados e
  multi-tenant. O MemViva resolve o pequeno, local, inspecionável e
  portátil.

Se você precisa hoje de hospedagem multiusuário, busca semântica sobre
milhões de memórias ou infraestrutura gerenciada, use um sistema feito
para isso. Se você quer uma memória que dá para ler, versionar, corrigir
e carregar entre modelos, é para isso que o MemViva existe.

## Nota sobre o nome

Este projeto foi desenvolvido por pouco tempo com o nome de trabalho
**VivaMem**. Foi renomeado para **MemViva** antes do lançamento por
colisão com um projeto existente no GitHub (`korisame/vivamem`).

## Licença

[MIT](LICENSE) © 2026 MemViva contributors.
