import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { runCli, scratchDir } from './cli-run.js';

const PRUNE = resolve(import.meta.dirname, '..', 'scripts', 'e2e-fixture-prune.cjs');

const PAGES = [
  'aws-cdk-lib-readme.md',
  'aws-cdk-lib.App.md',
  'aws-cdk-lib.aws_s3.Bucket.md',
  'aws-cdk-lib.aws_s3-readme.md',
  'aws-cdk-lib.aws_sns.Topic.md',
  'aws-cdk-lib.aws_sns-readme.md',
  'aws-cdk-lib.aws_sqs.Queue.md',
  'aws-cdk-lib.region_info.Default.md',
  'aws-cdk-lib.triggers.Trigger.md',
  'constructs.Construct.md',
  'constructs-readme.md',
  '@aws-cdk_aws-codestar-alpha.GitHubRepository.md',
  '@aws-cdk_aws-glue-alpha.Job.md',
  '@aws-cdk_aws-glue-alpha-readme.md',
  // Structural modules with an overview page, and the package whose only page is its overview.
  'aws-cdk-lib.interfaces.aws_sns-readme.md',
  'aws-cdk-lib.interfaces.aws_sns.ITopicRef.md',
  'aws-cdk-lib.interfaces.aws_s3.IBucketRef.md',
  'aws-cdk-lib.aws_lambda.mixins-readme.md',
  'aws-cdk-lib.aws_lambda.Function.md',
  '@aws-cdk_metrics-facade-alpha-readme.md',
];

/** A generated-docs tree in the flat layout, plus a non-page file and a directory the prune must leave alone. */
function fakeDocs(): string {
  const root = scratchDir('e2e-fixture-');
  const docs = join(root, 'docs', 'v2', 'docs');
  mkdirSync(join(docs, 'assets'), { recursive: true });
  for (const page of PAGES) writeFileSync(join(docs, page), `# ${page}\n`);
  writeFileSync(join(docs, 'index.json'), '{}');
  return root;
}

const left = (root: string) => readdirSync(join(root, 'docs', 'v2', 'docs')).sort();
const run = (root: string, env: Record<string, string | undefined> = {}) =>
  runCli(PRUNE, { cwd: root, args: [], env: { E2E_FIXTURE_SERVICES: undefined, E2E_FIXTURE_MODULES: undefined, ...env } });

describe('e2e-fixture-prune', () => {
  let root: string;
  beforeEach(() => {
    root = fakeDocs();
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  test('by default keeps the fixture services and modules and drops every other page', async () => {
    const { stdout } = await run(root);

    expect(left(root)).toEqual([
      '@aws-cdk_aws-codestar-alpha.GitHubRepository.md',
      '@aws-cdk_metrics-facade-alpha-readme.md',
      'assets',
      'aws-cdk-lib-readme.md',
      'aws-cdk-lib.aws_lambda.mixins-readme.md',
      'aws-cdk-lib.aws_sns-readme.md',
      'aws-cdk-lib.aws_sns.Topic.md',
      'aws-cdk-lib.aws_sqs.Queue.md',
      'aws-cdk-lib.interfaces.aws_sns-readme.md',
      'aws-cdk-lib.interfaces.aws_sns.ITopicRef.md',
      'aws-cdk-lib.region_info.Default.md',
      'aws-cdk-lib.triggers.Trigger.md',
      'constructs-readme.md',
      'constructs.Construct.md',
      'index.json',
    ]);
    // The `interfaces` module of another service and the service a kept mixins module belongs to are dropped.
    expect(stdout).toBe('e2e fixture: kept 13 pages, removed 7');
  });

  test('takes services and modules from the environment, matching a module by docId or directory slug', async () => {
    const { stdout } = await run(root, { E2E_FIXTURE_SERVICES: ' aws-s3 ,', E2E_FIXTURE_MODULES: 'aws-cdk-aws-glue-alpha' });

    expect(left(root)).toEqual([
      '@aws-cdk_aws-glue-alpha-readme.md',
      '@aws-cdk_aws-glue-alpha.Job.md',
      'assets',
      'aws-cdk-lib-readme.md',
      'aws-cdk-lib.aws_s3-readme.md',
      'aws-cdk-lib.aws_s3.Bucket.md',
      'index.json',
    ]);
    expect(stdout).toBe('e2e fixture: kept 5 pages, removed 15');

    rmSync(root, { recursive: true, force: true });
    root = fakeDocs();
    await run(root, { E2E_FIXTURE_SERVICES: 'aws-sns', E2E_FIXTURE_MODULES: '@aws-cdk_aws-glue-alpha' });
    expect(left(root)).toContain('@aws-cdk_aws-glue-alpha.Job.md');
    expect(left(root)).not.toContain('constructs.Construct.md');
  });

  test('fails when a named service has no pages', async () => {
    await expect(run(root, { E2E_FIXTURE_SERVICES: 'aws-sns,aws-nope' })).rejects.toThrow(
      /Fixture services not found under .*: aws-cdk-lib\/aws_nope$/,
    );
  });

  test('fails when no service is named', async () => {
    await expect(run(root, { E2E_FIXTURE_SERVICES: ' , ' })).rejects.toThrow('must name at least one service');
    expect(left(root)).toHaveLength(PAGES.length + 2);
  });

  test('fails when the docs have not been generated', async () => {
    rmSync(join(root, 'docs'), { recursive: true });
    await expect(run(root)).rejects.toThrow('run docs:generate first');
    expect(existsSync(join(root, 'docs'))).toBe(false);
  });
});
