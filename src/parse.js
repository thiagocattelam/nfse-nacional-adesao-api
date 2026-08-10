"use strict";
/**
 * parse.js — Decodifica a resposta do endpoint /public/reports/querydata
 * do Power BI (formato comprimido "DSR v2") em uma tabela.
 *
 * A função `parseQueryData` é pura (roda no Node ou no navegador): recebe o
 * JSON já parseado e devolve { columns, rows }. Usada por client.js.
 */

/** "Sum(Final.Populacao)" -> "Populacao" ; "Final.NomeMunicipio" -> "NomeMunicipio" */
function cleanName(raw) {
  let n = raw;
  if (n.startsWith("Sum(") && n.endsWith(")")) n = n.slice(4, -1);
  if (n.includes(".")) n = n.split(".").pop();
  return n;
}

/** Primeiro objeto não-vazio (imita o `or` do Python, que trata {} como falso). */
function firstNonEmpty(...objs) {
  for (const o of objs) {
    if (o && typeof o === "object" && Object.keys(o).length > 0) return o;
  }
  return {};
}

/**
 * Testa o bit `i` de uma máscara. Usamos divisão em vez de (mask & (1<<i))
 * porque os operadores bit-a-bit do JS são de 32 bits — assim continua
 * correto mesmo que o visual tenha muitas colunas.
 */
function bitSet(mask, i) {
  return Math.floor(mask / 2 ** i) % 2 === 1;
}

/**
 * Descomprime a resposta do querydata. Desfaz os três mecanismos:
 *   1. ValueDicts : inteiro = índice num dicionário por coluna (via "DN")
 *   2. Literais   : valor cru quando não há dicionário (ou ele "estourou")
 *   3. Bitmask R  : bit i ligado = coluna i repete o valor da linha anterior
 *      (bitmask Ø, se presente, marca valor nulo explícito)
 */
function parseQueryData(data) {
  const result = data.results[0].result.data;
  const dsr = result.dsr;
  const ds0 = dsr.DS[0];
  const ph0 = ds0.PH[0];
  const dm0 = ph0.DM0;

  // ValueDicts pode aparecer em níveis diferentes conforme a versão do Power BI.
  const valueDicts = firstNonEmpty(
    ds0.ValueDicts,
    dsr.ValueDicts,
    ph0.ValueDicts,
  );

  const schema = dm0[0].S; // [{N:"G0",DN:"D0"}, ..., {N:"M0"}]
  const ncols = schema.length;
  const dictNames = schema.map((col) => col.DN ?? null);

  // Nomes amigáveis a partir do descriptor.Select, casando pelo código (G0/M0).
  const nameByCode = {};
  for (const sel of result.descriptor?.Select ?? []) {
    nameByCode[sel.Value] = cleanName(sel.Name ?? sel.Value);
  }
  const columns = schema.map((col) => nameByCode[col.N] ?? col.N);

  const rows = [];
  let prev = new Array(ncols).fill(null);

  for (const item of dm0) {
    const c = item.C ?? [];
    const rMask = item.R ?? 0; // colunas repetidas da linha anterior
    const nullMask = item["Ø"] ?? 0; // colunas nulas nesta linha (raro)

    const row = new Array(ncols).fill(null);
    let ci = 0; // ponteiro de leitura dentro de C
    for (let col = 0; col < ncols; col++) {
      if (bitSet(nullMask, col)) {
        row[col] = null; // nulo explícito
      } else if (bitSet(rMask, col)) {
        row[col] = prev[col]; // copiar de cima
      } else {
        const token = c[ci++];
        const dn = dictNames[col];
        if (
          dn !== null &&
          typeof token === "number" &&
          Number.isInteger(token)
        ) {
          row[col] = valueDicts[dn][token]; // inteiro -> índice no dicionário
        } else {
          row[col] = token; // literal (string) ou medida numérica
        }
      }
    }
    rows.push(row);
    prev = row; // vira a "anterior" da próxima
  }
  return { columns, rows };
}

module.exports = { parseQueryData };
