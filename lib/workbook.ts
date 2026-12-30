import { strToU8, zipSync } from "fflate";

type Cell = string | number;
export type Sheet = { name: string; rows: Cell[][] };
const workbookNamespace =
  "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const officeRels =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const packageRels =
  "http://schemas.openxmlformats.org/package/2006/relationships";

function xml(value: string) {
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function sheetXml(sheet: Sheet) {
  const rows = sheet.rows
    .map((row, index) => {
      const cells = row
        .map((cell, column) => {
          const ref = `${String.fromCharCode(65 + column)}${index + 1}`;
          return typeof cell === "number"
            ? `<c r="${ref}"><v>${cell}</v></c>`
            : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(cell)}</t></is></c>`;
        })
        .join("");
      return `<row r="${index + 1}">${cells}</row>`;
    })
    .join("");
  return `<worksheet xmlns="${workbookNamespace}"><sheetData>${rows}</sheetData></worksheet>`;
}

export function workbook(sheets: Sheet[]) {
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml":
      strToU8(`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="xml" ContentType="application/xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
      ${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}
    </Types>`),
    "_rels/.rels": strToU8(
      `<Relationships xmlns="${packageRels}"><Relationship Id="rId1" Type="${officeRels}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    "xl/workbook.xml":
      strToU8(`<workbook xmlns="${workbookNamespace}" xmlns:r="${officeRels}"><sheets>
      ${sheets.map((sheet, i) => `<sheet name="${xml(sheet.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}
    </sheets></workbook>`),
    "xl/_rels/workbook.xml.rels":
      strToU8(`<Relationships xmlns="${packageRels}">
      ${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${officeRels}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}
    </Relationships>`),
  };
  sheets.forEach((sheet, index) => {
    files[`xl/worksheets/sheet${index + 1}.xml`] = strToU8(sheetXml(sheet));
  });
  return zipSync(files);
}
