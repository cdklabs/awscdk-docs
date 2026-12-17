import type { ApiSidebarNode } from '../docs/.vitepress/theme/api-sidebar';
import { decodePackageModules, moduleEnterTarget, moduleStems } from '../docs/.vitepress/theme/module-enter';

// Page-id stems as the served skeleton lists them (`src/docgen/links.ts`: `/` in a package name flattened to `_`).
const STEMS = [
  'aws-cdk-lib',
  'aws-cdk-lib.aws_s3',
  'aws-cdk-lib.aws_s3_assets',
  'aws-cdk-lib.aws_s3.mixins',
  'aws-cdk-lib.interfaces.aws_s3',
  'aws-cdk-lib.pipelines',
  'aws-cdk-lib.mixins',
  '@aws-cdk_cfn-property-mixins.aws_s3',
  '@aws-cdk_mixins-preview.aws_s3.mixins',
  '@aws-cdk_aws-codestar-alpha',
  'constructs',
];
const target = (text: string) => moduleEnterTarget(text, STEMS, '/v2/docs/');

describe("Enter opens a module's Overview", () => {
  test('s3, aws-s3 and aws_s3 open the aws_s3 Overview', () => {
    for (const text of ['s3', 'aws-s3', 'aws_s3', 'AWS-S3', '  aws-s3 ']) {
      expect(target(text)).toEqual({ name: 'aws_s3', suffix: 'Overview', link: '/v2/docs/aws-cdk-lib.aws_s3-readme' });
    }
  });

  test('a module of aws-cdk-lib and a package of its own are candidates', () => {
    expect(target('pipelines')).toEqual({
      name: 'pipelines',
      suffix: 'Overview',
      link: '/v2/docs/aws-cdk-lib.pipelines-readme',
    });
    expect(target('aws-codestar-alpha')).toEqual({
      name: '@aws-cdk/aws-codestar-alpha',
      suffix: 'Overview',
      link: '/v2/docs/@aws-cdk_aws-codestar-alpha-readme',
    });
    expect(target('constructs')?.link).toBe('/v2/docs/constructs-readme');
  });

  test('a structural submodule and another package’s submodule are not candidates', () => {
    expect(target('interfaces.aws_s3')).toBeUndefined();
    expect(target('mixins')).toBeUndefined();
    expect(target('cfn_property_mixins.aws_s3')).toBeUndefined();
  });

  test('a text that is not exactly one module’s short name keeps the symbol rule', () => {
    expect(target('bucket')).toBeUndefined();
    expect(target('s3 bucket')).toBeUndefined();
    expect(target('s3_asset')).toBeUndefined();
    expect(target('aws')).toBeUndefined();
    // Two modules with one short name: neither.
    expect(moduleEnterTarget('s3', [...STEMS, '@aws-cdk_aws-s3'], '/v2/docs/')).toBeUndefined();
  });

  test('a module the skeleton flags as having no Overview page is left out', () => {
    // One flag per stem: 2 has an Overview, 0 has types and no Overview (a synthetic mixins-only module), 8 no record.
    const nodes: ApiSidebarNode[] = [
      {
        text: 'Services',
        packageModules: ['208', []],
        items: [{ text: 'S3', modules: ['aws-cdk-lib.aws_s3', 'aws-cdk-lib.shared_mixins', 'aws-cdk-lib.pipelines'] }],
      },
    ];
    const stems = moduleStems(nodes);
    expect(stems).toEqual(['aws-cdk-lib.aws_s3', 'aws-cdk-lib.pipelines']);
    expect(moduleEnterTarget('shared_mixins', stems, '/v2/docs/')).toBeUndefined();
    expect(moduleEnterTarget('pipelines', stems, '/v2/docs/')?.link).toBe('/v2/docs/aws-cdk-lib.pipelines-readme');
  });

  test('the stems come from every section of the skeleton, and only from sections', () => {
    const nodes: ApiSidebarNode[] = [
      {
        text: 'Services',
        modules: ['aws-cdk-lib.root_only'],
        items: [
          { text: 'S3', modules: ['aws-cdk-lib.aws_s3', 'aws-cdk-lib.interfaces.aws_s3'] },
          { text: 'Deep', items: [{ text: 'Deeper', modules: ['aws-cdk-lib.deep_only'] }] },
        ],
      },
      { text: 'Framework', items: [{ text: 'Core', modules: ['aws-cdk-lib', 'aws-cdk-lib.aws_s3'] }] },
    ];
    // A root's own `modules` and a `modules` list below a section have no Overview flag in the skeleton data.
    expect(moduleStems(nodes)).toEqual(['aws-cdk-lib.aws_s3', 'aws-cdk-lib.interfaces.aws_s3', 'aws-cdk-lib']);
  });
});

describe('the skeleton\'s package-module data', () => {
  const skeleton = (...entries: ReadonlyArray<readonly [string, string]>): ApiSidebarNode[] => [{
    text: 'Services',
    items: entries.map(([stem, chunk]) => ({ text: stem, modules: [stem], chunk })),
  }];

  test('decodes compact module rows from the existing skeleton', () => {
    expect(decodePackageModules([
      '678',
      ['@aws-cdk/aws-only-alpha'],
    ], skeleton(
      ['aws-cdk-lib.aws_s3', 's3.js'],
      ['@aws-cdk_aws-only-alpha', 'only.js'],
      ['aws-cdk-lib.unlisted', 'unlisted.js'],
    ), '/v2/')).toEqual([
      {
        fqn: 'aws-cdk-lib.aws_s3',
        assembly: 'aws-cdk-lib',
        service: true,
        cloudFormationOnly: false,
        overview: '/v2/docs/aws-cdk-lib.aws_s3-readme',
        sectionStems: ['aws-cdk-lib.aws_s3'],
      },
      {
        fqn: '@aws-cdk/aws-only-alpha',
        assembly: '@aws-cdk/aws-only-alpha',
        service: true,
        cloudFormationOnly: true,
        overview: '/v2/docs/@aws-cdk_aws-only-alpha-readme',
        sectionStems: ['@aws-cdk_aws-only-alpha'],
      },
    ]);
  });
});
