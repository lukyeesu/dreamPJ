const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '..');

function readRepoFile(relativePath) {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf8');
}

function stripTemplateExpressions(markup) {
  let out = '';
  for (let i = 0; i < markup.length; i += 1) {
    if (markup[i] === '$' && markup[i + 1] === '{') {
      let braceDepth = 1;
      i += 2;
      while (i < markup.length && braceDepth > 0) {
        if (markup[i] === '{') braceDepth += 1;
        else if (markup[i] === '}') braceDepth -= 1;
        if (braceDepth > 0) i += 1;
      }
    } else {
      out += markup[i];
    }
  }
  return out;
}

test('main app loads and applies Noto Sans + Noto Sans Thai with calibrated weights while Studio 3D retains IBM Plex Sans Thai', () => {
  const indexHtml = readRepoFile('index.html');
  const mainCss = readRepoFile('src/index.css');
  const studioCss = readRepoFile('studio3d/src/index.css');

  assert.match(
    indexHtml,
    /family=Noto\+Sans\+Thai:wght@300\.\.800/,
    'index.html should load Google Font Noto Sans Thai (wght 300..800)'
  );
  assert.match(
    indexHtml,
    /family=Noto\+Sans:wght@300\.\.800/,
    'index.html should load Google Font Noto Sans (wght 300..800)'
  );
  assert.doesNotMatch(
    indexHtml,
    /family=Kanit/,
    'index.html should no longer load Google Font Kanit'
  );
  assert.doesNotMatch(
    indexHtml,
    /IBM\+Plex\+Sans\+Thai|IBM Plex Sans Thai/i,
    'index.html should no longer load IBM Plex Sans Thai'
  );

  assert.match(
    mainCss,
    /--font-sans:[^;]*"Noto Sans"/,
    'src/index.css should include "Noto Sans" in --font-sans'
  );
  assert.match(
    mainCss,
    /--font-sans:[^;]*"Noto Sans Thai"/,
    'src/index.css should include "Noto Sans Thai" in --font-sans'
  );
  assert.match(
    mainCss,
    /--font-weight-medium:\s*450\b/,
    'src/index.css should set --font-weight-medium: 450'
  );
  assert.match(
    mainCss,
    /--font-weight-semibold:\s*500\b/,
    'src/index.css should set --font-weight-semibold: 500'
  );
  assert.match(
    mainCss,
    /--font-weight-bold:\s*600\b/,
    'src/index.css should set --font-weight-bold: 600'
  );
  assert.match(
    mainCss,
    /--font-weight-extrabold:\s*650\b/,
    'src/index.css should set --font-weight-extrabold: 650'
  );
  assert.match(
    mainCss,
    /--font-weight-black:\s*700\b/,
    'src/index.css should set --font-weight-black: 700'
  );
  assert.match(
    mainCss,
    /font-synthesis-weight:\s*none\b/,
    'src/index.css should set font-synthesis-weight: none'
  );

  assert.match(
    studioCss,
    /--font-sans:[^;]*"IBM Plex Sans Thai"/,
    'studio3d/src/index.css should remain on "IBM Plex Sans Thai"'
  );
});

test('Finance print form retains Sarabun font', () => {
  const financeSource = readRepoFile('src/Finance.jsx');
  const fullHtmlMatch = financeSource.match(/const fullHtml = `([\s\S]*?)`;/);
  assert.ok(fullHtmlMatch, 'Expected fullHtml template in src/Finance.jsx');

  const fullHtml = fullHtmlMatch[1];
  assert.match(fullHtml, /family=Sarabun/, 'Finance print form should load Google Font Sarabun');
  assert.match(fullHtml, /font-family:\s*'Sarabun'/, "Finance print form body should use 'Sarabun'");
});

test('Finance print form body has balanced <div> nesting and un-trapped print sections', () => {
  const financeSource = readRepoFile('src/Finance.jsx');
  const bodyMatch = financeSource.match(/<body class="mode-[\s\S]*?<\/body>/);
  assert.ok(bodyMatch, 'Expected <body class="mode-...">...</body> in src/Finance.jsx');

  const bodyWithoutScripts = bodyMatch[0].replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  const cleanedBody = stripTemplateExpressions(bodyWithoutScripts);

  const divTagRegex = /<\/?div\b[^>]*>/gi;
  let openCount = 0;
  let closeCount = 0;
  let depth = 0;
  let depthBeforePaperContainer = null;
  let depthBeforeSlipsSection = null;

  for (const match of cleanedBody.matchAll(divTagRegex)) {
    const tag = match[0];
    if (/^<div\b/i.test(tag)) {
      if (/\bclass="paper-container"/.test(tag)) {
        depthBeforePaperContainer = depth;
      }
      if (/\bid="slipsSection"/.test(tag)) {
        depthBeforeSlipsSection = depth;
      }
      openCount += 1;
      depth += 1;
    } else {
      closeCount += 1;
      depth -= 1;
      assert.ok(depth >= 0, `Unexpected closing </div> caused negative depth (${depth})`);
    }
  }

  assert.ok(openCount > 0, 'Expected <div> tags in Finance print form body');
  assert.equal(
    openCount,
    closeCount,
    `Expected equal opening (${openCount}) and closing (${closeCount}) <div> counts`
  );
  assert.equal(depth, 0, `Expected final <div> depth to be 0, got ${depth}`);
  assert.equal(
    depthBeforePaperContainer,
    0,
    `Expected depth 0 immediately before <div class="paper-container">, got ${depthBeforePaperContainer}`
  );
  assert.equal(
    depthBeforeSlipsSection,
    1,
    `Expected depth 1 immediately before <div id="slipsSection"...>, got ${depthBeforeSlipsSection}`
  );
});
