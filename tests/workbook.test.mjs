import { test } from "node:test";
import assert from "node:assert/strict";
import { strFromU8, unzipSync } from "fflate";
import { workbook } from "../lib/workbook.ts";

test("etapa 4: Excel empaqueta hojas y escribe texto de clientes como texto", () => {
  const files = unzipSync(
    workbook([
      {
        name: "Cobros & primas",
        rows: [
          ["Cliente", "Monto"],
          ["=2+2 <cliente>", 4500],
        ],
      },
    ]),
  );
  assert.match(
    strFromU8(files["xl/workbook.xml"]),
    /name="Cobros &amp; primas"/,
  );
  const sheet = strFromU8(files["xl/worksheets/sheet1.xml"]);
  assert.match(
    sheet,
    /t="inlineStr"><is><t xml:space="preserve">=2\+2 &lt;cliente&gt;/,
  );
  assert.match(sheet, /<c r="B2"><v>4500<\/v><\/c>/);
  assert.doesNotMatch(sheet, /<f>/);
});
