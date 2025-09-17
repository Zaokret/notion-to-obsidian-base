function convertCsvToObsidianBase(csvString, opts = {}) {
  const viewName = opts.viewName ?? "CSV table";
  const limit = typeof opts.limit === "number" ? opts.limit : 1000;
  const createMarkdownFiles = opts.createMarkdownFiles !== false;
  const filenameColumn = typeof opts.filenameColumn === "string" ? opts.filenameColumn : null;

  function parseCSV(text) {
    const rows = [];
    let cur = "";
    let row = [];
    let inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === '"') {
        // double double-quote -> literal quote
        if (inQuotes && text[i + 1] === '"') {
          cur += '"';
          i++; // skip next quote
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        row.push(cur);
        cur = "";
      } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
        // handle CRLF
        // finish current field/row if not empty (or even if empty)
        row.push(cur);
        cur = "";
        rows.push(row);
        row = [];
        if (ch === '\r' && text[i + 1] === '\n') i++; // skip LF after CR
      } else {
        cur += ch;
      }
    }
    // end of file
    // if anything left, push
    if (cur !== "" || row.length > 0) {
      row.push(cur);
      rows.push(row);
    }
    return rows;
  }

  function sanitizeHeader(original) {
    // produce a safe YAML key: lowercase, replace non-alphanum with underscore, collapse underscores
    if (original == null) original = "";
    let s = String(original).trim();
    // If header is empty, return 'col'
    if (s.length === 0) return "col";
    s = s.normalize("NFKD");
    // replace spaces and non [a-z0-9_] with _
    s = s.toLowerCase().replace(/[^a-z0-9_]/g, "_").replace(/_+/g, "_");
    // can't start with digit
    if (/^[0-9]/.test(s)) s = "_" + s;
    // avoid empty again
    if (s.length === 0) s = "col";
    return s;
  }

  function yamlSingleQuoted(str) {
    if (str == null) return "''";
    // convert to string and escape single quotes by doubling them
    const s = String(str);
    const escaped = s.replace(/'/g, "''");
    return `'${escaped}'`;
  }

  const rows = parseCSV(csvString || "");
  if (rows.length === 0) {
    throw new Error("CSV is empty or could not be parsed.");
  }

  let headerRowIndex = 0;
  while (headerRowIndex < rows.length && rows[headerRowIndex].every(c => c === "")) headerRowIndex++;
  if (headerRowIndex >= rows.length) throw new Error("No header row found in CSV.");
  const headers = rows[headerRowIndex].map(h => (h == null ? "" : String(h).trim()));

  const dataRows = rows.slice(headerRowIndex + 1);

  const usedKeys = new Set();
  const propList = headers.map((h, idx) => {
    let key = sanitizeHeader(h || ("col" + (idx + 1)));
    let base = key;
    let count = 1;
    while (usedKeys.has(key)) {
      count++;
      key = `${base}_${count}`;
    }
    usedKeys.add(key);
    return { header: h || `column_${idx + 1}`, key };
  });

  let yamlLines = [];
  yamlLines.push(`filters: file.inFolder("vault")`);
  yamlLines.push("properties:");
  for (const p of propList) {
    yamlLines.push(`  ${p.key}:`);
    yamlLines.push(`    displayName: ${yamlSingleQuoted(p.header)}`);
  }

  yamlLines.push("views:");
  yamlLines.push("  - type: table");
  yamlLines.push(`    name: ${yamlSingleQuoted(viewName)}`);
  yamlLines.push(`    limit: ${limit}`);
  yamlLines.push("    order:");
  for (const p of propList) {
    yamlLines.push(`      - ${p.key}`);
  }

  const baseYaml = yamlLines.join("\n") + "\n";

  const mdFiles = [];
  if (createMarkdownFiles) {
    for (let i = 0; i < dataRows.length; i++) {
      const row = dataRows[i];
      const fmLines = ["---"];
      for (let c = 0; c < propList.length; c++) {
        const p = propList[c];
        const val = row[c] ?? "";
        fmLines.push(`${p.key}: ${yamlSingleQuoted(val)}`);
      }
      fmLines.push("---");
      let filename;
      if (filenameColumn) {
        const idx = headers.findIndex(h => h === filenameColumn);
        if (idx >= 0 && (dataRows[i][idx] || "").trim().length > 0) {
          const raw = String(dataRows[i][idx]).trim();
          const safe = raw.replace(/[/\\?%*:|"<>]/g, "_").slice(0, 200) || `row-${i + 1}`;
          filename = `${safe}.md`;
        }
      }
      if (!filename) {
        const firstVal = (row[0] || "").trim();
        if (firstVal.length > 0) {
          const safe = firstVal.replace(/[/\\?%*:|"<>]/g, "_").slice(0, 200);
          filename = `${safe || `row-${i + 1}`}.md`;
        } else {
          filename = `row-${i + 1}.md`;
        }
      }
      const content = fmLines.join("\n") + "\n\n";
      mdFiles.push({ filename, content });
    }
  }

  return { baseYaml, mdFiles };
}

const fs = require('fs');
const csvText = fs.readFileSync('data.csv', 'utf8');
const { baseYaml, mdFiles } = convertCsvToObsidianBase(csvText, { viewName: "Imported CSV", createMarkdownFiles: true, filenameColumn: null });
fs.writeFileSync('imported-from-csv.base', baseYaml, 'utf8');
for (const f of mdFiles) {
  fs.writeFileSync(`./vault/${f.filename}`, f.content, 'utf8');
}
console.log('Saved .base and markdown files. Place the .base in your vault and the .md files into the same vault.');

