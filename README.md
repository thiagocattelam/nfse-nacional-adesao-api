# nfse-nacional-adesao-api

Cliente Node.js **não oficial** para consultar, "por baixo dos panos", o relatório
público em Power BI de **Adesão dos municípios ao Ambiente Nacional de NFS-e**
(Nota Fiscal de Serviço eletrônica) e devolver os dados como JSON/objetos comuns,
prontos para você usar como quiser (planilha, banco de dados, dashboard próprio,
etc.).

> ⚠️ **Este projeto não tem qualquer vínculo com o governo, com a Receita
> Federal, com a ENOTAS/ambiente nacional de NFS-e ou com a Microsoft.** Ele
> apenas replica, em código, a mesma chamada de rede que o seu navegador faz
> quando você abre o relatório público no `app.powerbi.com`. Use por sua conta
> e risco — endpoints e formatos podem mudar sem aviso (veja [Limitações](#limitações-e-avisos)).

## Índice

- [Como funciona](#como-funciona)
- [Requisitos](#requisitos)
- [Instalação](#instalação)
- [Uso rápido](#uso-rápido)
- [Estrutura do projeto](#estrutura-do-projeto)
- [Entendendo o `payload.json`](#entendendo-o-payloadjson)
- [Como adaptar para outro relatório Power BI público](#como-adaptar-para-outro-relatório-power-bi-público)
- [API (uso como biblioteca)](#api-uso-como-biblioteca)
- [Formato dos dados retornados](#formato-dos-dados-retornados)
- [Limitações e avisos](#limitações-e-avisos)
- [Licença](#licença)

## Como funciona

Relatórios públicos do Power BI (aqueles abertos via link `app.powerbi.com/view?r=...`,
sem exigir login) renderizam no navegador, mas por trás disso o frontend do
Power BI faz uma chamada HTTP `POST` para um endpoint interno:

```
POST https://<cluster>.analysis.windows.net/public/reports/querydata?synchronous=true
```

enviando um "payload" que descreve a consulta (quais colunas, filtros,
agregações, ordenação) e recebendo de volta uma resposta comprimida em um
formato proprietário chamado **DSR v2**, onde valores repetidos e valores que
se repetem entre linhas são compactados em dicionários e bitmasks para reduzir
o tamanho da resposta.

Este projeto faz duas coisas:

1. **`src/client.js`** — extrai a `resourceKey` da URL pública do relatório e
   chama o endpoint `querydata`, exatamente como o navegador faria.
2. **`src/parse.js`** — descompacta a resposta DSR v2 (dicionários de valores +
   bitmask de repetição/nulos) e devolve uma tabela simples: `columns` (nomes
   das colunas) e `rows` (arrays de valores), além de uma versão já em objetos
   `{ coluna: valor }`.

Não é usada nenhuma API oficial nem chave de acesso — é o mesmo dado que
qualquer pessoa vê ao abrir o relatório público no navegador, só que extraído
de forma programática.

## Requisitos

- **Node.js 18 ou superior** (o projeto usa a função `fetch` nativa do Node,
  não há dependências de terceiros).

Verifique sua versão:

```bash
node --version
```

## Instalação

```bash
git clone <url-deste-repositório>
cd nfse-nacional-adesao-api
```

Não há dependências em `package.json`, então não é necessário `npm install`.

## Uso rápido

O projeto já vem configurado por padrão para consultar o relatório de adesão
ao Ambiente Nacional de NFS-e (entidade `AcompanhamentoNFSe`), retornando por
município: UF, nome, status, porte, CNPJ, se aderiu ao ambiente nacional, se
aderiu como emissor nacional e população.

```bash
# Executa a consulta e imprime o JSON resultante no stdout
npm start

# Mesma coisa, mas salvando o resultado em dados.json
npm run save

# Roda só o parser (decodificador do DSR v2), útil para testar
# com uma resposta já salva em disco
npm run parse
```

Exemplo de saída (`dados.json`, um array de objetos — uma linha por município):

```json
[
  {
    "UF": "SP",
    "NomeMunicipio": "SAO PAULO",
    "StatusPersonalizado": "Ativo operacional",
    "Porte": "Metrópole",
    "CNPJ": "46395000000139",
    "AderenteAmbienteNacional": "Sim",
    "AderenteEmissorNacional": "Sim",
    "Populacao": 11895578
  },
  {
    "UF": "RJ",
    "NomeMunicipio": "RIO DE JANEIRO",
    "StatusPersonalizado": "Ativo operacional",
    "Porte": "Metrópole",
    "CNPJ": "42498733000148",
    "AderenteAmbienteNacional": "Sim",
    "AderenteEmissorNacional": "Não",
    "Populacao": 6729894
  }
]
```

O binário/CLI (`node src/client.js`) imprime no `stderr` um resumo (`N linhas
recebidas.`) e no `stdout` o JSON puro — assim dá para usar `npm start > dados.json`
sem misturar os dois, ou fazer pipe direto para outra ferramenta, como `jq`:

```bash
npm start 2>/dev/null | jq '.[] | select(.UF == "SP")'
```

## Estrutura do projeto

```
.
├── src/
│   ├── client.js   # Faz a requisição HTTP ao Power BI e monta o resultado final
│   └── parse.js    # Decodifica a resposta comprimida (DSR v2) em columns/rows
├── payload.json    # Corpo da consulta enviada ao Power BI (quais colunas, filtros, etc.)
├── dados.json       # (gerado) saída de `npm run save`, ignorado no git
└── package.json
```

## Entendendo o `payload.json`

Esse arquivo é o corpo exato que vai no `POST` para o Power BI. Ele segue o
formato interno `SemanticQueryDataShapeCommand`, e as partes mais importantes
para customizar são:

- **`Select`** — lista das colunas/medidas que você quer trazer. Cada item tem
  um `Column` (campo direto da tabela) ou uma `Aggregation` (ex.: soma de
  população), e um `Name`/`NativeReferenceName` que vira o nome da coluna na
  saída (ver `cleanName` em [`src/parse.js`](src/parse.js)).
- **`From`** — a "tabela"/entidade do modelo semântico de onde os dados vêm
  (no exemplo, `AcompanhamentoNFSe`).
- **`OrderBy`** — ordenação aplicada (no exemplo, por população, decrescente).
- **`Binding.DataReduction.Primary.Window.Count`** — limite de linhas
  retornadas (está em `1000000`, ou seja, "traga tudo").
- **`ApplicationContext.DatasetId` / `Sources[].ReportId` / `Sources[].VisualId`**
  — identificam o dataset e o visual (gráfico/tabela) de origem dentro do
  relatório. São específicos deste relatório do Power BI.

Você pode editar o `Select` para trazer outras colunas do mesmo dataset (por
exemplo, remover `Populacao` ou adicionar outro campo existente na entidade
`AcompanhamentoNFSe`), sem precisar mudar nada em `src/client.js` ou
`src/parse.js`.

## Como adaptar para outro relatório Power BI público

A técnica usada aqui não é exclusiva deste relatório de NFS-e — funciona para
**qualquer relatório público do Power BI** (`app.powerbi.com/view?r=...`).
Para replicar em outro relatório:

1. **Abra o relatório público no navegador** e abra as ferramentas de
   desenvolvedor (F12) → aba **Network/Rede**.
2. **Filtre por `querydata`** e interaja com o relatório (aplique um filtro,
   troque de página, etc.) até uma requisição `POST` para
   `.../public/reports/querydata?synchronous=true` aparecer.
3. **Copie a URL da requisição** — dela você pega o cluster (ex.:
   `wabi-brazil-south-b-primary-api.analysis.windows.net`) para usar em
   `clusterUrl`.
4. **Copie o corpo (`Request Payload`) da requisição** e salve como o seu novo
   `payload.json`.
5. **Copie a URL pública do relatório** (a mesma que está na barra de
   endereço, algo como `https://app.powerbi.com/view?r=eyJr...`) — é dela que
   `resourceKeyFromUrl` extrai a `resourceKey` automaticamente, então você só
   precisa trocar a constante `url` em [`src/client.js`](src/client.js).

Com isso, `queryReport({ resourceKey, payload, clusterUrl })` funciona para
qualquer outro relatório público, sem precisar reescrever o decodificador —
`parse.js` é genérico para o formato DSR v2 usado pelo Power BI.

## API (uso como biblioteca)

Além do CLI, o pacote exporta funções que podem ser importadas em outro
script Node:

```js
const { queryReport, resourceKeyFromUrl } = require("./src/client.js");
const payload = require("./payload.json");

const resourceKey = resourceKeyFromUrl(
  "https://app.powerbi.com/view?r=eyJrIjoiN...",
);

const { columns, rows, data } = await queryReport({ resourceKey, payload });
```

### `resourceKeyFromUrl(url: string): string`

Extrai a `resourceKey` (parâmetro `k`) codificada em base64 no parâmetro `?r=`
da URL pública de um relatório Power BI. Lança erro se a URL não tiver `?r=`
ou se não conseguir extrair a chave.

### `queryReport({ resourceKey, payload, clusterUrl? }): Promise<{ columns, rows, data }>`

Executa a consulta contra o endpoint `querydata` do Power BI.

| Parâmetro    | Tipo     | Obrigatório | Descrição                                                                 |
| ------------ | -------- | ----------- | -------------------------------------------------------------------------- |
| `resourceKey`| `string` | sim         | Chave do relatório (ver `resourceKeyFromUrl`).                             |
| `payload`    | `object` | sim         | Corpo da query no formato `SemanticQueryDataShapeCommand` (ver `payload.json`). |
| `clusterUrl` | `string` | não         | Cluster do Power BI. Padrão: `DEFAULT_CLUSTER_URL` (Brazil South).         |

Retorna:

- `columns: string[]` — nomes das colunas, na ordem.
- `rows: any[][]` — linhas cruas, cada uma um array alinhado com `columns`.
- `data: object[]` — as mesmas linhas, já convertidas em objetos `{ coluna: valor }`
  (o formato usado no `dados.json` de exemplo).

### `parseQueryData(json: object): { columns, rows }` (em `src/parse.js`)

Função pura que recebe o JSON já parseado da resposta do `querydata` e
devolve `columns`/`rows`. Não faz nenhuma chamada de rede — pode ser reusada
no navegador ou para reprocessar uma resposta já salva em disco.

## Formato dos dados retornados

Para o relatório padrão deste repositório, cada item de `data` representa um
município e tem este formato:

| Campo                      | Tipo               | Exemplo               |
| --------------------------- | ------------------ | ---------------------- |
| `UF`                         | `string`            | `"SP"`                 |
| `NomeMunicipio`              | `string`            | `"SAO PAULO"`          |
| `StatusPersonalizado`        | `string`            | `"Ativo operacional"`  |
| `Porte`                      | `string`            | `"Metrópole"`          |
| `CNPJ`                       | `string`            | `"46395000000139"`     |
| `AderenteAmbienteNacional`   | `string` (`"Sim"`/`"Não"`) | `"Sim"`         |
| `AderenteEmissorNacional`    | `string` (`"Sim"`/`"Não"`) | `"Sim"`         |
| `Populacao`                  | `number`            | `11895578`              |

Esses campos vêm diretamente do `Select` do `payload.json` — se você alterar
a consulta, as colunas retornadas mudam de acordo.

## Limitações e avisos

- **Não oficial**: não há garantia de estabilidade. A Microsoft/o governo
  podem mudar o cluster, o formato da resposta ou desativar o relatório
  público a qualquer momento.
- **Cluster fixo**: `DEFAULT_CLUSTER_URL` está fixo para o cluster que atende
  este dataset hoje (Brazil South). Se passar a retornar erro `400`/`404`,
  capture a URL novamente pelo navegador (passo 3 da seção anterior) e
  atualize a constante ou passe `clusterUrl` explicitamente.
- **Sem autenticação/limite de taxa documentado**: evite bater no endpoint em
  loops agressivos; trate-o como faria com qualquer scraping de terceiros —
  com moderação e cache local dos resultados.
- **Dados são os públicos do relatório**: não há campos além dos expostos
  pelo próprio relatório Power BI; não é possível obter dados que o relatório
  público não exibe.

## Licença

Distribuído sob a licença MIT — veja [LICENSE](LICENSE).
