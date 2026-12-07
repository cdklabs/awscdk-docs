#!/usr/bin/env node
// CommonJS on purpose: these scripts require each other and the suite loads them through createRequire, so the .cjs extension is what keeps them CommonJS under an ESM package.
// Prune the generated API docs down to the small browser-e2e fixture.
//
// The full ~21k-page site is too heavy to rebuild for every browser-test run, so the e2e suite builds a small
// subset: the aws-cdk-lib services and standalone modules named in the defaults below, plus the hand-written
// pages. The
// complete client-side assets (the api-sidebar/ skeleton, chunks, symbol index and type-summary lookup) are
// left intact, so the interactive features under test see the same data as in production.
//
// Env: E2E_FIXTURE_SERVICES — comma-separated aws-cdk-lib service dirs to keep (default:
// aws-sns,aws-sqs,region-info,triggers,interfaces.aws_sns,aws_lambda.mixins).
// E2E_FIXTURE_MODULES — comma-separated standalone module docIds or their historical directory slugs (e.g.
// `constructs`, `aws-cdk-aws-glue-alpha`) to keep besides aws-cdk-lib (default:
// constructs,aws-cdk-aws-codestar-alpha,aws-cdk-metrics-facade-alpha). Every other standalone module tree is
// dropped to keep the single-process 4 GB e2e VitePress build within its heap.
'use strict';
const fs = require('fs');
const path = require('path');
const { unitFor } = require('./shard-prune.cjs');

// `region-info` is in the default set for its deprecated API: `region_info.Default` is the only small, stable-package
// submodule carrying a type whose own stability is `deprecated`, which the type-page header renders differently.
// The deprecation-marks spec also uses `region_info.FactName` (a deprecated member, `servicePrincipal`, of a type
// that is not deprecated) and the `region_info` README type list.
// `triggers` is the smallest framework module with a sidebar chunk of its own, so one fixture page is owned by a
// chunk other than `aws-cdk-lib` while its row sits under that library in the Explorer's Framework view.
// `interfaces.aws_sns` and `aws_lambda.mixins` are structural modules with an overview page of their own: the
// Explorer's Packages view lists such a page as the module's Overview row, and no other view lists it. They are the
// smallest of each kind (9 and 3 pages), and `interfaces.aws_sns` sits beside the `aws-sns` service already kept.
const DEFAULT_SERVICES = 'aws-sns,aws-sqs,region-info,triggers,interfaces.aws_sns,aws_lambda.mixins';
// `aws-codestar-alpha` is the smallest experimental package, kept so one page in the fixture carries the
// experimental banner and the Experimental stability chip.
// `metrics-facade-alpha` is the one package with no type: its only page is its overview, which the Packages view
// lists under a heading with a count of 0.
const DEFAULT_MODULES = 'constructs,aws-cdk-aws-codestar-alpha,aws-cdk-metrics-facade-alpha';

function main() {
  const keep = new Set(
    (process.env.E2E_FIXTURE_SERVICES ?? DEFAULT_SERVICES)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );
  if (keep.size === 0) {
    throw new Error('E2E_FIXTURE_SERVICES must name at least one service directory');
  }
  const keepModules = new Set(
    (process.env.E2E_FIXTURE_MODULES ?? DEFAULT_MODULES)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );
  keepModules.add('aws-cdk-lib');

  const root = process.cwd();
  const docsDir = path.join(root, 'docs', 'v2', 'docs');
  if (!fs.existsSync(docsDir)) {
    throw new Error(`Generated docs not found at ${docsDir}; run docs:generate first`);
  }

  // Fixture services name aws-cdk-lib submodules by their directory slug (`aws-sns`); the flat layout's unit key
  // uses the jsii submodule name (`aws_sns`) — identifiers cannot contain dashes, so the slug reverses losslessly.
  const keepUnits = new Set([...keep].map((s) => `aws-cdk-lib/${s.replace(/-/g, '_')}`));

  const seenUnits = new Set();
  let removed = 0;
  let keptPages = 0;
  for (const entry of fs.readdirSync(docsDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.md')) {
      continue;
    }
    const unit = unitFor(entry.name);
    if (unit === null) {
      keptPages++; // aws-cdk-lib package overview — always in the fixture
      continue;
    }
    seenUnits.add(unit);
    const [pkg] = unit.startsWith('aws-cdk-lib/') ? ['aws-cdk-lib'] : [unit];
    const kept = pkg === 'aws-cdk-lib'
      ? keepUnits.has(unit)
      : keepModules.has(unit) || keepModules.has(slugOf(unit));
    if (kept) {
      keptPages++;
      continue;
    }
    fs.rmSync(path.join(docsDir, entry.name), { force: true });
    removed++;
  }

  const missing = [...keepUnits].filter((u) => !seenUnits.has(u));
  if (missing.length > 0) {
    throw new Error(`Fixture services not found under ${docsDir}: ${missing.join(', ')}`);
  }

  // eslint-disable-next-line no-console
  console.log(`e2e fixture: kept ${keptPages} pages, removed ${removed}`);
}

/**
 * Directory slug of a standalone module docId (`@aws-cdk_aws-glue-alpha` -> `aws-cdk-aws-glue-alpha`), accepted
 * in E2E_FIXTURE_MODULES.
 */
function slugOf(docId) {
  return docId.replace(/^@/, '').replace(/[/_]/g, '-');
}

main();
