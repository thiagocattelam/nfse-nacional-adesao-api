"use strict";

const { parseQueryData } = require("./parse.js");

// Cluster que atende esse dataset (Brazil South). Se o relatório for movido
// pela Microsoft para outro cluster, a chamada volta 400/404 e é só trocar aqui.
const DEFAULT_CLUSTER_URL =
  "https://wabi-brazil-south-b-primary-api.analysis.windows.net";

// Extrai a resourceKey ("k") da URL pública .../view?r=<base64 de {k,t}>
function resourceKeyFromUrl(url) {
  const match = /[?&]r=([^&#]+)/.exec(url);
  if (!match) throw new Error("URL sem parâmetro ?r=...");
  const decoded = Buffer.from(decodeURIComponent(match[1]), "base64").toString(
    "utf8",
  );
  const { k } = JSON.parse(decoded);
  if (!k) throw new Error("Não foi possível extrair a resourceKey da URL");
  return k;
}

// Executa a query no endpoint querydata e devolve tanto a tabela crua
// (columns/rows) quanto as linhas já como objetos { coluna: valor }.
async function queryReport({
  resourceKey,
  payload,
  clusterUrl = DEFAULT_CLUSTER_URL,
}) {
  const res = await fetch(
    `${clusterUrl}/public/reports/querydata?synchronous=true`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json;charset=UTF-8",
        "X-PowerBI-ResourceKey": resourceKey,
        Origin: "https://app.powerbi.com",
        Referer: "https://app.powerbi.com/",
      },
      body: JSON.stringify(payload),
    },
  );

  if (!res.ok) {
    throw new Error(`querydata falhou: HTTP ${res.status} ${res.statusText}`);
  }

  const json = await res.json();
  const { columns, rows } = parseQueryData(json);
  const data = rows.map((row) =>
    Object.fromEntries(columns.map((c, i) => [c, row[i]])),
  );
  return { columns, rows, data };
}

module.exports = { queryReport, resourceKeyFromUrl, DEFAULT_CLUSTER_URL };

// --- CLI: só executa quando chamado como 'node client.js' ---
if (require.main === module) {
  const url =
    "https://app.powerbi.com/view?r=eyJrIjoiNGQ4YTcxNmMtMzdhNC00Mzc5LTllM2EtMjY1MTM3NWQyZDgyIiwidCI6IjZmNDlhYTQzLTgyMmEtNGMyMC05NjcwLWRiNzcwMGJmMWViMCJ9&pageName=608609c2e0a53d7a3c6e"; // a URL pública
  const payload = require("../payload.json");

  (async () => {
    const resourceKey = resourceKeyFromUrl(url); // deriva a chave sozinho
    const { data } = await queryReport({ resourceKey, payload });
    console.error(`${data.length} linhas recebidas.`);
    console.log(JSON.stringify(data, null, 2));
  })().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
