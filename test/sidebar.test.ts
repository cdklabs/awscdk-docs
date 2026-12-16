import { moduleReadmeLink } from '../src/docgen/links.js';
import { assemblyOwner, buildPackageSidebarModules, buildServiceSidebar, CONSTRUCTS_SECTION, encodePackageSidebarModules, frameworkSectionCompare, frameworkSectionName, FRAMEWORK_SECTION, isConstructsPackage, isCore, isEventsSubmodule, isPackageServiceModule, isServiceSubmodule, packageSidebarKind, resourceStem, sectionName, SERVICES_SECTION, serviceSubmodule, shortTypeName, SidebarEntry, SidebarItem, splitSidebarChunks } from '../src/docgen/sidebar.js';
import { constructCount, decodeFactCounts, sumFactCounts } from '../src/sidebar-rows.js';

function entry(overrides: Partial<SidebarEntry>): SidebarEntry {
  return {
    name: 'Thing',
    kind: 'Class',
    assemblyName: 'aws-cdk-lib',
    submodule: 'aws_s3',
    indexLink: '/api/modules/aws-cdk-lib/aws-s3',
    ...overrides,
  };
}

/**
 * Adds a second, unrelated resource to a fixture.
 *
 * A section with at most one resource collapses its resource wrappers
 * away. Tests whose subject is what happens INSIDE a resource
 * group — kind groups, the trailing Others group, leaf labels, ordering,
 * collapsed state — would silently stop exercising that path on a
 * single-resource fixture: they would still pass shapes back, just not the
 * shapes they were written to assert. Wrapping the fixture keeps them on the
 * two-or-more path they describe.
 */
function withSibling(entries: SidebarEntry[]): SidebarEntry[] {
  // TWO siblings, not one: some of these fixtures contribute no resource at
  // all (their subject is types that match none), so a single sibling would
  // still leave the section on the collapsing side of the condition.
  // Inherit the fixture's own module context, or a sibling lands in a
  // DIFFERENT section and the assertions read the wrong one.
  const first = entries[0];
  const sibling = (name: string) =>
    entry({
      assemblyName: first?.assemblyName,
      submodule: first?.submodule,
      indexLink: first?.indexLink,
      name,
      kind: 'Construct (L2)',
      link: `/${name.toLowerCase()}`,
    });
  return [...entries, sibling('Sibling'), sibling('Zzsibling')];
}

/**
 * The service/feature sections across the two top-level Framework /
 * Services groupings, in tree order. Framework precedes Services and Core
 * leads Framework, so the flattened order matches the section order and
 * section-level assertions are unaffected by the grouping level.
 */
function sidebarSections(
  entries: SidebarEntry[],
  languages: Parameters<typeof buildServiceSidebar>[1] = [],
): SidebarItem[] {
  return buildServiceSidebar(entries, languages).flatMap((top) => top.items ?? []);
}

describe('frameworkSectionName', () => {
  test('is the package-qualified module name', () => {
    expect(frameworkSectionName('aws-cdk-lib', 'assertions')).toBe('aws-cdk-lib.assertions');
    expect(frameworkSectionName('@aws-cdk/app-staging-synthesizer-alpha', '')).toBe(
      '@aws-cdk/app-staging-synthesizer-alpha',
    );
    expect(frameworkSectionName('constructs', '')).toBe('constructs');
  });

  test('Core folds to the bare package name, never a submodule suffix', () => {
    // The Core group holds the '', core and assets submodules; all
    // three label as `aws-cdk-lib`.
    expect(frameworkSectionName('aws-cdk-lib', '')).toBe('aws-cdk-lib');
    expect(frameworkSectionName('aws-cdk-lib', 'core')).toBe('aws-cdk-lib');
    expect(frameworkSectionName('aws-cdk-lib', 'assets')).toBe('aws-cdk-lib');
  });

  test('keeps the scope, the -alpha suffix and the dashes verbatim', () => {
    // assemblyOwner() is lossy in exactly these three ways, so a label
    // routed through it could never be reconstructed.
    expect(assemblyOwner('@aws-cdk/integ-tests-alpha')).toBe('integ_tests');
    expect(frameworkSectionName('@aws-cdk/integ-tests-alpha', '')).toBe('@aws-cdk/integ-tests-alpha');
  });
});

describe('frameworkSectionCompare', () => {
  test('sorts @-scoped package names after unscoped ones', () => {
    // Default string ordering gets this backwards: '@' is U+0040, before 'A'.
    expect('@aws-cdk/integ-tests-alpha'.localeCompare('aws-cdk-lib')).toBeLessThan(0);
    expect(frameworkSectionCompare('@aws-cdk/integ-tests-alpha', 'aws-cdk-lib')).toBeGreaterThan(0);
    expect(frameworkSectionCompare('aws-cdk-lib', '@aws-cdk/integ-tests-alpha')).toBeLessThan(0);
  });

  test('orders unscoped names case-insensitively and numerically', () => {
    expect(
      ['constructs', 'aws-cdk-lib.pipelines', 'aws-cdk-lib', 'aws-cdk-lib.assertions']
        .sort(frameworkSectionCompare),
    ).toEqual(['aws-cdk-lib', 'aws-cdk-lib.assertions', 'aws-cdk-lib.pipelines', 'constructs']);
    // sensitivity: 'base' — case does not reorder neighbors.
    expect(frameworkSectionCompare('aws-cdk-lib.Assertions', 'aws-cdk-lib.assertions')).toBe(0);
    // numeric: true — 'v2' before 'v10'.
    expect(frameworkSectionCompare('pkg.v2', 'pkg.v10')).toBeLessThan(0);
  });

  test('sorts a whole scoped group after the unscoped ones', () => {
    expect(
      [
        '@aws-cdk/integ-tests-alpha',
        'constructs',
        '@aws-cdk/app-staging-synthesizer-alpha',
        'aws-cdk-lib',
      ].sort(frameworkSectionCompare),
    ).toEqual([
      'aws-cdk-lib',
      'constructs',
      '@aws-cdk/app-staging-synthesizer-alpha',
      '@aws-cdk/integ-tests-alpha',
    ]);
  });
});

describe('sectionName', () => {
  test('maps aws_ submodules to service names', () => {
    expect(sectionName('aws_s3')).toBe('S3');
    expect(sectionName('aws_lambda')).toBe('Lambda');
    expect(sectionName('aws_dynamodb')).toBe('DynamoDB');
    expect(sectionName('aws_iam')).toBe('IAM');
    expect(sectionName('aws_stepfunctions')).toBe('Step Functions');
  });

  test('folds integration submodules into their service', () => {
    expect(sectionName('aws_s3_deployment')).toBe('S3');
    expect(sectionName('aws_lambda_event_sources')).toBe('Lambda');
    expect(sectionName('aws_stepfunctions_tasks')).toBe('Step Functions');
  });

  test('splits the two EKS modules into EKS V2 and EKS (legacy), and keeps the kubectl layer in Lambda', () => {
    expect(sectionName('aws_eks_v2')).toBe('EKS V2');
    expect(sectionName('aws_eks')).toBe('EKS (legacy)');
    expect(sectionName(assemblyOwner('@aws-cdk/aws-eks-v2-alpha'))).toBe('EKS V2');
    expect(sectionName('lambda_layer_kubectl')).toBe('Lambda');
  });

  test('title-cases non-service submodules without folding', () => {
    expect(sectionName('custom_resources')).toBe('Custom Resources');
    expect(sectionName('pipelines')).toBe('Pipelines');
    expect(sectionName('region_info')).toBe('Region Info');
  });

  test('service names use the approved display labels', () => {
    const approvedNames: Record<string, string> = {
      accountaccess: 'Account Access Manager',
      agentregistry: 'Agent Registry',
      appfabric: 'AppFabric',
      appstream: 'WorkSpaces Applications',
      awsexternalanthropic: 'External Anthropic',
      bedrockmantle: 'Bedrock Mantle',
      cassandra: 'Keyspaces',
      cloudhsm: 'CloudHSM',
      dataexchange: 'Data Exchange',
      devopsagent: 'DevOps Agent',
      elementalinference: 'Elemental Inference',
      eventsv2: 'Events V2',
      gamelift: 'GameLift Servers',
      healthagent: 'Health Agent',
      iotsecuretunneling: 'IoT Secure Tunneling',
      kinesisanalytics: 'Managed Service for Apache Flink',
      kinesisanalyticsv2: 'Managed Service for Apache Flink V2',
      kinesisfirehose: 'Data Firehose',
      licensemanagerlinuxsubscriptions: 'License Manager Linux Subscriptions',
      networkmonitor: 'Network Monitor',
      networksecuritymanager: 'Network Security Manager',
      neptunegraph: 'Neptune Analytics',
      omics: 'HealthOmics',
      opensearch: 'OpenSearch',
      osis: 'OpenSearch Ingestion',
      pricingplanmanager: 'Pricing Plan Manager',
      s3files: 'S3 Files',
      sagemaker: 'SageMaker AI',
      securityagent: 'Security Agent',
      securityhub: 'Security Hub CSPM',
      serverlessrepo: 'Serverless Application Repository',
      servicediscovery: 'Cloud Map',
      sso: 'IAM Identity Center',
      supportauthz: 'Support Authorization',
      workspacesweb: 'WorkSpaces Secure Browser',
    };

    for (const [token, name] of Object.entries(approvedNames)) {
      expect(sectionName(`aws_${token}`)).toBe(name);
    }
  });

  test('established names and token paths stay covered', () => {
    expect(sectionName('aws_amazonmq')).toBe('Amazon MQ');
    expect(sectionName('aws_dynamodb')).toBe('DynamoDB');
    expect(sectionName('aws_elasticache')).toBe('ElastiCache');
    expect(sectionName('aws_iot')).toBe('IoT');
    expect(sectionName('aws_fsx')).toBe('FSx');
    expect(sectionName('aws_quicksight')).toBe('QuickSight');
    expect(sectionName('aws_lex')).toBe('Lex');
    expect(sectionName('aws_ce')).toBe('Cost Explorer');
    expect(sectionName('alexa_ask')).toBe('Alexa ASK');
  });

  test('lambda_layer_* packages fold into the Lambda service', () => {
    expect(sectionName('lambda_layer_awscli')).toBe('Lambda');
    expect(sectionName('lambda_layer_node_proxy_agent')).toBe('Lambda');
  });
});

describe('serviceSubmodule', () => {
  test('strips the interfaces mirror prefix to the owning service', () => {
    expect(serviceSubmodule('interfaces.aws_s3')).toBe('aws_s3');
    expect(serviceSubmodule('interfaces.aws_lambda')).toBe('aws_lambda');
    expect(serviceSubmodule('interfaces.alexa_ask')).toBe('alexa_ask');
  });

  test('the bare interfaces submodule folds to the module root', () => {
    expect(serviceSubmodule('interfaces')).toBe('');
  });

  test('strips the per-service mixins suffix to the owning service', () => {
    expect(serviceSubmodule('aws_s3.mixins')).toBe('aws_s3');
    expect(serviceSubmodule('aws_ecs.mixins')).toBe('aws_ecs');
  });

  test('the bare mixins submodule folds to the module root', () => {
    expect(serviceSubmodule('mixins')).toBe('');
  });

  test('strips the per-service events suffix to the owning service', () => {
    expect(serviceSubmodule('aws_dlm.events')).toBe('aws_dlm');
    expect(serviceSubmodule('aws_ec2.events')).toBe('aws_ec2');
  });

  test('the bare events submodule folds to the module root', () => {
    expect(serviceSubmodule('events')).toBe('');
  });

  test('service and feature submodules pass through unchanged', () => {
    expect(serviceSubmodule('aws_s3')).toBe('aws_s3');
    expect(serviceSubmodule('aws_s3_deployment')).toBe('aws_s3_deployment');
    expect(serviceSubmodule('custom_resources')).toBe('custom_resources');
    expect(serviceSubmodule('')).toBe('');
  });

  test('does not strip an interfaces-like prefix that is a real name part', () => {
    // Only the exact structural segment counts, not substrings.
    expect(serviceSubmodule('interfaces_v2')).toBe('interfaces_v2');
    expect(serviceSubmodule('aws_mixinsvc')).toBe('aws_mixinsvc');
    expect(serviceSubmodule('aws_events')).toBe('aws_events');
    expect(serviceSubmodule('aws_events_targets')).toBe('aws_events_targets');
  });
});

describe('isEventsSubmodule', () => {
  test('matches the per-service and bare events groupings only', () => {
    expect(isEventsSubmodule('aws_ec2.events')).toBe(true);
    expect(isEventsSubmodule('events')).toBe(true);
    // The EventBridge service module itself is a real service, not a generated events grouping.
    expect(isEventsSubmodule('aws_events')).toBe(false);
    expect(isEventsSubmodule('aws_events_targets')).toBe(false);
    expect(isEventsSubmodule('aws_ec2.mixins')).toBe(false);
    expect(isEventsSubmodule('')).toBe(false);
  });
});

describe('isCore', () => {
  test('the constructs package is its own section, not Core', () => {
    expect(isCore('constructs', '')).toBe(false);
    expect(isConstructsPackage('constructs')).toBe(true);
    expect(isConstructsPackage('aws-cdk-lib')).toBe(false);
  });

  test('module root, core, and assets submodules are core', () => {
    expect(isCore('aws-cdk-lib', '')).toBe(true);
    expect(isCore('aws-cdk-lib', 'core')).toBe(true);
    expect(isCore('aws-cdk-lib', 'assets')).toBe(true);
  });

  test('service submodules are not core', () => {
    expect(isCore('aws-cdk-lib', 'aws_s3')).toBe(false);
  });

  test('standalone package root is not core', () => {
    expect(isCore('some-standalone-pkg', '')).toBe(false);
  });
});

describe('resourceStem', () => {
  test('construct names are their own stem', () => {
    expect(resourceStem('Bucket')).toBe('Bucket');
    expect(resourceStem('BucketPolicy')).toBe('BucketPolicy');
  });

  test('strips the Cfn L1 prefix', () => {
    expect(resourceStem('CfnBucket')).toBe('Bucket');
    expect(resourceStem('CfnBucketProps')).toBe('Bucket');
  });

  test('strips the I interface prefix', () => {
    expect(resourceStem('IBucket')).toBe('Bucket');
    expect(resourceStem('IQueue')).toBe('Queue');
  });

  test('does not strip a leading I followed by lowercase', () => {
    expect(resourceStem('Instance')).toBe('Instance');
    expect(resourceStem('IpAddresses')).toBe('IpAddresses');
  });

  test('strips the Props suffix', () => {
    expect(resourceStem('BucketProps')).toBe('Bucket');
    expect(resourceStem('BucketPolicyProps')).toBe('BucketPolicy');
  });

  test('nested type names stem from their owner', () => {
    expect(resourceStem('CfnBucket.PolicyProperty')).toBe('Bucket');
  });

  test('does not strip when the whole name would vanish', () => {
    expect(resourceStem('Props')).toBe('Props');
  });
});

describe('shortTypeName', () => {
  test('plain names pass through', () => {
    expect(shortTypeName('Bucket')).toBe('Bucket');
    expect(shortTypeName('IBucket')).toBe('IBucket');
  });

  test('nested names shorten to their last segment', () => {
    expect(shortTypeName('CfnBucket.PolicyProperty')).toBe('PolicyProperty');
    expect(shortTypeName('A.B.C')).toBe('C');
  });
});

describe('isServiceSubmodule', () => {
  test('aws_ submodules are services', () => {
    expect(isServiceSubmodule('aws_s3')).toBe(true);
    expect(isServiceSubmodule('aws_lambda')).toBe(true);
    expect(isServiceSubmodule('aws_s3_deployment')).toBe(true);
  });

  test('vendored alexa_ service bindings are services', () => {
    expect(isServiceSubmodule('alexa_ask')).toBe(true);
  });

  test('lambda_layer_* packages count as services', () => {
    expect(isServiceSubmodule('lambda_layer_awscli')).toBe(true);
    expect(isServiceSubmodule('lambda_layer_node_proxy_agent')).toBe(true);
  });

  test('framework feature submodules are not services', () => {
    expect(isServiceSubmodule('assertions')).toBe(false);
    expect(isServiceSubmodule('custom_resources')).toBe(false);
    expect(isServiceSubmodule('cx_api')).toBe(false);
    expect(isServiceSubmodule('pipelines')).toBe(false);
    expect(isServiceSubmodule('region_info')).toBe(false);
    expect(isServiceSubmodule('cloud_assembly_schema')).toBe(false);
    expect(isServiceSubmodule('triggers')).toBe(false);
  });

  test('the module root is not a service', () => {
    expect(isServiceSubmodule('')).toBe(false);
  });
});

describe('assemblyOwner', () => {
  test('derives a service owner for aws-* alpha packages', () => {
    expect(assemblyOwner('@aws-cdk/aws-lambda-python-alpha')).toBe('aws_lambda_python');
    expect(assemblyOwner('@aws-cdk/aws-bedrock-alpha')).toBe('aws_bedrock');
    expect(isServiceSubmodule(assemblyOwner('@aws-cdk/aws-glue-alpha'))).toBe(true);
  });

  test('derives a framework owner for non-service packages', () => {
    expect(assemblyOwner('@aws-cdk/integ-tests-alpha')).toBe('integ_tests');
    expect(assemblyOwner('@aws-cdk/cloud-assembly-schema')).toBe('cloud_assembly_schema');
    expect(isServiceSubmodule(assemblyOwner('@aws-cdk/cloud-assembly-schema'))).toBe(false);
  });

  test('aws-cdk-lib maps to the empty owner so its root types stay Core', () => {
    expect(assemblyOwner('aws-cdk-lib')).toBe('');
  });

  test('the two EKS modules are two Services sections, each with its own Overview and resources', () => {
    const sidebar = buildServiceSidebar([
      entry({
        name: 'Cluster',
        kind: 'Construct (L2)',
        submodule: 'aws_eks',
        link: '/eks-cluster',
        indexLink: '/v2/docs/aws-cdk-lib.aws_eks-readme',
      }),
      entry({
        name: 'Cluster',
        kind: 'Construct (L2)',
        submodule: 'aws_eks_v2',
        link: '/eks-v2-cluster',
        indexLink: '/v2/docs/aws-cdk-lib.aws_eks_v2-readme',
      }),
      entry({ name: 'Bucket', kind: 'Construct (L2)', link: '/bucket' }),
      entry({
        name: 'BucketDeployment',
        kind: 'Construct (L2)',
        submodule: 'aws_s3_deployment',
        link: '/bucket-deployment',
        indexLink: '/v2/docs/aws-cdk-lib.aws_s3_deployment-readme',
      }),
    ]);
    const services = sidebar.find((s) => s.text === SERVICES_SECTION)!.items!;
    expect(services.map((s) => s.text)).toEqual(['EKS (legacy)', 'EKS V2', 'S3']);
    const legacy = services[0].items!;
    const v2 = services[1].items!;
    expect(legacy[0]).toEqual({ text: 'Overview', link: '/v2/docs/aws-cdk-lib.aws_eks-readme' });
    expect(v2[0]).toEqual({ text: 'Overview', link: '/v2/docs/aws-cdk-lib.aws_eks_v2-readme' });
    expect(JSON.stringify(legacy)).toContain('/eks-cluster');
    expect(JSON.stringify(legacy)).not.toContain('/eks-v2-cluster');
    expect(JSON.stringify(v2)).toContain('/eks-v2-cluster');
    expect(JSON.stringify(v2)).not.toContain('/eks-cluster"');
  });

  test('alpha service packages fold into the same Services section as the stable submodule', () => {
    const sidebar = buildServiceSidebar([
      entry({ submodule: 'aws_lambda', indexLink: '/api/modules/ts/aws-cdk-lib/aws-lambda' }),
      entry({
        name: 'PythonFunction',
        assemblyName: '@aws-cdk/aws-lambda-python-alpha',
        submodule: '',
        indexLink: '/api/modules/ts/aws-cdk-aws-lambda-python-alpha/',
      }),
    ]);
    expect(sidebar.map((s) => s.text)).toEqual([SERVICES_SECTION]);
    expect(sidebar[0].items!.map((s) => s.text)).toEqual(['Lambda']);
    // Both packages contribute a readme leaf to the shared section; the alpha one is named by its package.
    const overviews = sidebar[0].items![0].items!.filter((i) => !i.items);
    expect(overviews.map((i) => [i.text, i.link])).toEqual([
      ['Overview', '/api/modules/ts/aws-cdk-lib/aws-lambda'],
      ['@aws-cdk/aws-lambda-python-alpha', '/api/modules/ts/aws-cdk-aws-lambda-python-alpha/'],
    ]);
  });

  test('a standalone service package\'s bare mixins submodule folds into its Services section', () => {
    const sidebar = buildServiceSidebar([
      entry({
        name: 'KnowledgeBaseEmbeddingsModel',
        kind: 'Mixin',
        assemblyName: '@aws-cdk/aws-bedrock-alpha',
        submodule: 'mixins',
        indexLink: '/api/modules/ts/aws-cdk-aws-bedrock-alpha/mixins',
      }),
    ]);
    expect(sidebar.map((s) => s.text)).toEqual([SERVICES_SECTION]);
    expect(sidebar[0].items!.map((s) => s.text)).toEqual(['Bedrock']);
  });

  test('standalone non-service packages become their own Framework section', () => {
    const sidebar = buildServiceSidebar([
      entry({
        name: 'RunnerImage',
        assemblyName: '@aws-cdk/cloud-assembly-schema',
        submodule: '',
        indexLink: '/api/modules/ts/aws-cdk-cloud-assembly-schema/',
      }),
    ]);
    expect(sidebar.map((s) => s.text)).toEqual([FRAMEWORK_SECTION]);
    expect(sidebar[0].items!.map((s) => s.text)).toEqual(['@aws-cdk/cloud-assembly-schema']);
  });
});

describe('buildServiceSidebar', () => {
  test('partitions the nav into Framework and Services top-level sections', () => {
    const sidebar = buildServiceSidebar([
      entry({ submodule: 'aws_sqs', indexLink: '/api/modules/aws-cdk-lib/aws-sqs' }),
      entry({ submodule: 'aws_lambda', indexLink: '/api/modules/aws-cdk-lib/aws-lambda' }),
      entry({ submodule: 'pipelines', indexLink: '/api/modules/aws-cdk-lib/pipelines' }),
      entry({ assemblyName: 'constructs', submodule: '', indexLink: '/api/modules/constructs/' }),
    ]);
    expect(sidebar.map((s) => s.text)).toEqual([FRAMEWORK_SECTION, SERVICES_SECTION]);
    // Listed Framework sections lead in allow-list order; `aws-cdk-lib.pipelines` has no documented parent here
    // (the build has no aws-cdk-lib core types), so it stays on the top level after them instead of disappearing.
    expect(sidebar[0].items!.map((s) => s.text)).toEqual([CONSTRUCTS_SECTION, 'aws-cdk-lib.pipelines']);
    // Services stay alphabetical.
    expect(sidebar[1].items!.map((s) => s.text)).toEqual(['Lambda', 'SQS']);
  });

  test('Framework and Services are fixed non-collapsible sections', () => {
    const sidebar = buildServiceSidebar([
      entry({ submodule: 'aws_sqs', indexLink: '/api/modules/aws-cdk-lib/aws-sqs' }),
      entry({ assemblyName: 'constructs', submodule: '', indexLink: '/api/modules/constructs/' }),
    ]);
    for (const top of sidebar) {
      // Structural headers, rendered non-collapsible by the theme;
      // collapsed:false is kept for backward compatibility.
      expect(top.section).toBe(true);
      expect(top.collapsed).toBe(false);
      for (const section of top.items!) {
        expect(section.section).toBeUndefined();
        expect(section.collapsed).toBe(true);
      }
    }
  });

  test('the constructs package gets its own kind-grouped Framework section', () => {
    const sidebar = buildServiceSidebar([
      entry({
        name: 'Stack',
        kind: 'Construct',
        assemblyName: 'aws-cdk-lib',
        submodule: '',
        link: '/api/modules/aws-cdk-lib/core/stack',
        indexLink: '/api/modules/aws-cdk-lib/',
      }),
      entry({
        name: 'Construct',
        kind: 'Construct',
        assemblyName: 'constructs',
        submodule: '',
        link: '/api/modules/constructs/core/construct',
        indexLink: '/api/modules/constructs/',
      }),
      entry({
        name: 'IConstruct',
        kind: 'Interface',
        assemblyName: 'constructs',
        submodule: '',
        link: '/api/modules/constructs/core/iconstruct',
        indexLink: '/api/modules/constructs/',
      }),
    ]);
    // Core leads (as `aws-cdk-lib`), constructs follows as its own section.
    expect(sidebar[0].items!.map((s) => s.text)).toEqual(['aws-cdk-lib', CONSTRUCTS_SECTION]);
    const constructs = sidebar[0].items![1];
    // Flat kind grouping like Core — not resource groups.
    expect(constructs.items!.map((g) => g.text)).toEqual(['Overview', 'Constructs', 'Others']);
  });

  test('lambda_layer_* packages land under the Lambda service', () => {
    const sidebar = buildServiceSidebar([
      entry({
        name: 'Function',
        kind: 'Construct (L2)',
        submodule: 'aws_lambda',
        link: '/api/modules/aws-cdk-lib/aws-lambda/function',
        indexLink: '/api/modules/aws-cdk-lib/aws-lambda',
      }),
      entry({
        name: 'AwsCliLayer',
        kind: 'Construct (L2)',
        submodule: 'lambda_layer_awscli',
        link: '/api/modules/aws-cdk-lib/lambda-layer-awscli/awsclilayer',
        indexLink: '/api/modules/aws-cdk-lib/lambda-layer-awscli',
      }),
    ]);
    // Not in Framework: both live under Services -> Lambda.
    expect(sidebar.map((s) => s.text)).toEqual([SERVICES_SECTION]);
    expect(sidebar[0].items!.map((s) => s.text)).toEqual(['Lambda']);
    const lambda = sidebar[0].items![0];
    // The layer package keeps its own readme link and its resource.
    expect(lambda.items!.slice(0, 2).map((i) => i.text)).toEqual([
      'Overview',
      'lambda_layer_awscli',
    ]);
    const resources = lambda.items!.filter((i) => i.items).map((i) => i.text);
    expect(resources).toEqual(['AwsCliLayer', 'Function']);
  });

  test('omits an empty top-level grouping', () => {
    const servicesOnly = buildServiceSidebar([entry({})]);
    expect(servicesOnly.map((s) => s.text)).toEqual([SERVICES_SECTION]);
    const frameworkOnly = buildServiceSidebar([
      entry({ assemblyName: 'constructs', submodule: '', indexLink: '/api/modules/constructs/' }),
    ]);
    expect(frameworkOnly.map((s) => s.text)).toEqual([FRAMEWORK_SECTION]);
  });

  test('no module is dropped or duplicated by the partition', () => {
    const sidebar = buildServiceSidebar([
      entry({ name: 'Bucket', kind: 'Construct (L2)', link: '/bucket' }),
      entry({
        name: 'Pipeline',
        kind: 'Construct (L2)',
        submodule: 'pipelines',
        link: '/pipeline',
        indexLink: '/api/modules/aws-cdk-lib/pipelines',
      }),
    ]);
    const leaves: string[] = [];
    const walk = (items: readonly SidebarItem[]) => {
      for (const item of items) {
        if (item.link && !item.items) leaves.push(item.link);
        if (item.items) walk(item.items);
      }
    };
    walk(sidebar);
    // Each type page appears exactly once, with its canonical URL untouched.
    expect(leaves.filter((l) => l === '/bucket')).toHaveLength(1);
    expect(leaves.filter((l) => l === '/pipeline')).toHaveLength(1);
  });

  test('a structural submodule of a service stays in Services after rollup', () => {
    const sidebar = buildServiceSidebar([
      entry({
        name: 'IBucketRef',
        kind: 'Interface',
        submodule: 'interfaces.aws_s3',
        link: '/api/modules/aws-cdk-lib/interfaces-aws-s3/ibucket-ref',
        indexLink: '/api/modules/aws-cdk-lib/interfaces-aws-s3',
      }),
    ]);
    // Classification happens on the OWNER submodule (aws_s3), not the
    // structural name — so the type lands under Services -> S3.
    expect(sidebar.map((s) => s.text)).toEqual([SERVICES_SECTION]);
    expect(sidebar[0].items!.map((s) => s.text)).toEqual(['S3']);
  });

  test('pins the full Framework heading order: allow list on top, the rest nested alphabetically, @-scoped last', () => {
    const sidebar = buildServiceSidebar([
      entry({ submodule: 'aws_sqs', indexLink: '/api/modules/aws-cdk-lib/aws-sqs' }),
      entry({ submodule: 'aws_lambda', indexLink: '/api/modules/aws-cdk-lib/aws-lambda' }),
      entry({ assemblyName: 'aws-cdk-lib', submodule: '', indexLink: '/api/modules/aws-cdk-lib/' }),
      entry({ assemblyName: 'aws-cdk-lib', submodule: 'assertions', indexLink: '/api/modules/aws-cdk-lib/assertions' }),
      entry({ assemblyName: 'aws-cdk-lib', submodule: 'pipelines', indexLink: '/api/modules/aws-cdk-lib/pipelines' }),
      entry({ assemblyName: 'constructs', submodule: '', indexLink: '/api/modules/constructs/' }),
      entry({
        assemblyName: '@aws-cdk/app-staging-synthesizer-alpha',
        submodule: '',
        indexLink: '/api/modules/aws-cdk-app-staging-synthesizer-alpha/',
      }),
      entry({
        assemblyName: '@aws-cdk/integ-tests-alpha',
        submodule: '',
        indexLink: '/api/modules/aws-cdk-integ-tests-alpha/',
      }),
    ]);
    // The top level is the curated allow list in its own order (missing entries skipped); the unlisted modules nest
    // under `aws-cdk-lib`, after its own groups, sorted unscoped-alphabetical with @-scoped packages last.
    expect(sidebar[0].items!.map((s) => s.text)).toEqual(['aws-cdk-lib', 'aws-cdk-lib.assertions', 'constructs']);
    const lib = sidebar[0].items![0];
    expect(lib.items!.filter((i) => i.items && !i.kindGroup).map((i) => i.text)).toEqual([
      'aws-cdk-lib.pipelines',
      '@aws-cdk/app-staging-synthesizer-alpha',
      '@aws-cdk/integ-tests-alpha',
    ]);
    // Services headings and their ordering are unaffected.
    expect(sidebar[1].items!.map((s) => s.text)).toEqual(['Lambda', 'SQS']);
  });

  test('Services headings keep the service-name heuristic and its ordering', () => {
    const sidebar = buildServiceSidebar([
      entry({ submodule: 'aws_apigatewayv2', indexLink: '/api/modules/aws-cdk-lib/aws-apigatewayv2' }),
      entry({ submodule: 'aws_s3', indexLink: '/api/modules/aws-cdk-lib/aws-s3' }),
      entry({ submodule: 'aws_dynamodb', indexLink: '/api/modules/aws-cdk-lib/aws-dynamodb' }),
      entry({ submodule: 'aws_stepfunctions_tasks', indexLink: '/api/modules/aws-cdk-lib/aws-stepfunctions-tasks' }),
    ]);
    expect(sidebar.map((s) => s.text)).toEqual([SERVICES_SECTION]);
    expect(sidebar[0].items!.map((s) => s.text)).toEqual([
      'API Gateway V2',
      'DynamoDB',
      'S3',
      'Step Functions',
    ]);
  });

  test('structural interfaces.* and *.mixins produce no Framework heading of their own', () => {
    const sidebar = buildServiceSidebar([
      entry({
        name: 'Stack',
        kind: 'Construct',
        assemblyName: 'aws-cdk-lib',
        submodule: '',
        indexLink: '/api/modules/aws-cdk-lib/',
      }),
      entry({
        name: 'IStackRef',
        kind: 'Interface',
        assemblyName: 'aws-cdk-lib',
        submodule: 'interfaces',
        indexLink: '/api/modules/aws-cdk-lib/interfaces',
      }),
      entry({
        name: 'ITemplate',
        kind: 'Interface',
        assemblyName: 'aws-cdk-lib',
        submodule: 'interfaces.assertions',
        indexLink: '/api/modules/aws-cdk-lib/interfaces-assertions',
      }),
      entry({
        name: 'IMatcherMixin',
        kind: 'Mixin',
        assemblyName: 'aws-cdk-lib',
        submodule: 'assertions.mixins',
        indexLink: '/api/modules/aws-cdk-lib/assertions-mixins',
      }),
    ]);
    // `interfaces` resolves to the module root, so it joins Core's
    // `aws-cdk-lib` heading; `interfaces.assertions` and
    // `assertions.mixins` both resolve to the `assertions` owner. No
    // `aws-cdk-lib.interfaces` or `aws-cdk-lib.assertions.mixins`.
    expect(sidebar[0].items!.map((s) => s.text)).toEqual(['aws-cdk-lib', 'aws-cdk-lib.assertions']);
  });

  test('puts Core first, then constructs, then services alphabetically', () => {
    const sidebar = sidebarSections([
      entry({ submodule: 'aws_sqs', indexLink: '/api/modules/aws-cdk-lib/aws-sqs' }),
      entry({ submodule: 'aws_lambda', indexLink: '/api/modules/aws-cdk-lib/aws-lambda' }),
      entry({ assemblyName: 'aws-cdk-lib', submodule: '', indexLink: '/api/modules/aws-cdk-lib/' }),
      entry({ assemblyName: 'constructs', submodule: '', indexLink: '/api/modules/constructs/' }),
    ]);
    expect(sidebar.map((s) => s.text)).toEqual(['aws-cdk-lib', CONSTRUCTS_SECTION, 'Lambda', 'SQS']);
  });

  test('groups a service by resource with constructs flat and kinds behind it', () => {
    // Two resources: this test is about the resource WRAPPER and its
    // internals, and a section with one resource collapses the wrapper away,
    // so a single-resource fixture would not exercise the path being
    // asserted.
    const sidebar = sidebarSections([
      entry({ name: 'BucketProps', kind: 'Struct', link: '/api/modules/aws-cdk-lib/aws-s3/bucket-props' }),
      entry({ name: 'IBucketMixin', kind: 'Mixin', link: '/api/modules/aws-cdk-lib/aws-s3/ibucket-mixin' }),
      entry({ name: 'Bucket', kind: 'Construct (L2)', link: '/api/modules/aws-cdk-lib/aws-s3/bucket' }),
      entry({ name: 'Queue', kind: 'Construct (L2)', link: '/api/modules/aws-cdk-lib/aws-s3/queue' }),
    ]);
    expect(sidebar).toHaveLength(1);
    expect(sidebar[0].items!.map((g) => g.text)).toEqual(['Overview', 'Bucket', 'Queue']);
    const bucket = sidebar[0].items!.find((g) => g.text === 'Bucket')!;
    // The construct type is listed directly — no "Constructs" heading —
    // followed by the remaining kind groups.
    expect(bucket.items!.map((g) => g.text)).toEqual(['Bucket', 'Mixins', 'Others']);
    expect(bucket.items![0].link).toBe('/api/modules/aws-cdk-lib/aws-s3/bucket');
    expect(bucket.items![0].items).toBeUndefined();
  });

  test('splits facades and traits into their own kind groups', () => {
    const sidebar = sidebarSections(withSibling([
      entry({ name: 'Bucket', kind: 'Construct (L2)', link: '/bucket' }),
      entry({ name: 'IBucketMixin', kind: 'Mixin', link: '/ibucket-mixin' }),
      entry({ name: 'BucketGrants', kind: 'Facade', link: '/bucket-grants' }),
      entry({ name: 'BucketMetrics', kind: 'Facade', link: '/bucket-metrics' }),
      entry({ name: 'BucketProps', kind: 'Struct', link: '/bucket-props' }),
    ]));
    const bucket = sidebar[0].items!.find((g) => g.text === 'Bucket')!;
    // Constructs flat first, then the building-block order
    // per the design guidelines: Mixins, Facades, (Traits,) Others.
    expect(bucket.items!.map((g) => g.text)).toEqual(['Bucket', 'Mixins', 'Facades', 'Others']);
    const facades = bucket.items!.find((g) => g.text === 'Facades')!;
    expect(facades.items!.map((i) => i.text)).toEqual(['BucketGrants', 'BucketMetrics']);
    // Facades do not leak into Others.
    const others = bucket.items!.find((g) => g.text === 'Others')!;
    expect(others.items!.map((i) => i.text)).toEqual(['BucketProps']);
  });

  test('trait interfaces and factories group under Traits', () => {
    const sidebar = sidebarSections(withSibling([
      entry({ submodule: 'aws_iam', name: 'Role', kind: 'Construct (L2)', link: '/role' }),
      entry({ submodule: 'aws_iam', name: 'IResourceWithPolicyV2', kind: 'Trait', link: '/irwp' }),
      entry({ submodule: 'aws_iam', name: 'IResourcePolicyFactory', kind: 'Trait', link: '/irpf' }),
    ]));
    // Traits are service-agnostic: their stems match no resource, so
    // they land in the service-level General group, under Traits.
    const general = sidebar[0].items!.find((g) => g.text === 'General')!;
    expect(general.items!.map((g) => g.text)).toEqual(['Traits']);
    const traits = general.items!.find((g) => g.text === 'Traits')!;
    expect(traits.items!.map((i) => i.text)).toEqual(['IResourcePolicyFactory', 'IResourceWithPolicyV2']);
  });

  test('empty Facades and Traits groups are omitted', () => {
    const sidebar = sidebarSections(withSibling([
      entry({ name: 'Bucket', kind: 'Construct (L2)', link: '/bucket' }),
      entry({ name: 'IBucket', kind: 'Interface', link: '/ibucket' }),
    ]));
    const bucket = sidebar[0].items!.find((g) => g.text === 'Bucket')!;
    expect(bucket.items!.map((g) => g.text)).toEqual(['Bucket', 'Others']);
  });

  test('associates related types with their resource', () => {
    const sidebar = sidebarSections(withSibling([
      entry({ name: 'Bucket', kind: 'Construct (L2)', link: '/bucket' }),
      entry({ name: 'BucketProps', kind: 'Struct', link: '/bucket-props' }),
      entry({ name: 'IBucket', kind: 'Interface', link: '/ibucket' }),
      entry({ name: 'BucketEncryption', kind: 'Enum', link: '/bucket-encryption' }),
    ]));
    const bucket = sidebar[0].items!.find((g) => g.text === 'Bucket')!;
    const others = bucket.items!.find((g) => g.text === 'Others')!;
    expect(others.items!.map((i) => i.text)).toEqual(['BucketEncryption', 'BucketProps', 'IBucket']);
  });

  test('pairs L1 and L2 constructs directly under the same resource', () => {
    // Both share the stem `Bucket`, so this fixture has ONE resource by
    // construction and would collapse; the siblings keep the
    // wrapper this test is about.
    const sidebar = sidebarSections(withSibling([
      entry({ name: 'CfnBucket', kind: 'Construct (L1)', link: '/cfn-bucket' }),
      entry({ name: 'Bucket', kind: 'Construct (L2)', link: '/bucket' }),
    ]));
    expect(sidebar[0].items!.map((g) => g.text)).toEqual(['Overview', 'Bucket', 'Sibling', 'Zzsibling']);
    // Both constructs sit flat inside the resource, sorted.
    const bucket = sidebar[0].items!.find((g) => g.text === 'Bucket')!;
    expect(bucket.items!.map((i) => i.text)).toEqual(['Bucket', 'CfnBucket']);
    expect(bucket.items!.every((i) => i.link && !i.items)).toBe(true);
  });

  test('attaches a type to the longest matching resource', () => {
    const sidebar = sidebarSections([
      entry({ name: 'Bucket', kind: 'Construct (L2)', link: '/bucket' }),
      entry({ name: 'BucketPolicy', kind: 'Construct (L2)', link: '/bucket-policy' }),
      entry({ name: 'BucketPolicyProps', kind: 'Struct', link: '/bucket-policy-props' }),
    ]);
    const resources = sidebar[0].items!;
    expect(resources.map((g) => g.text)).toEqual(['Overview', 'Bucket', 'BucketPolicy']);
    const policy = resources.find((g) => g.text === 'BucketPolicy')!;
    const others = policy.items!.find((g) => g.text === 'Others')!;
    expect(others.items!.map((i) => i.text)).toEqual(['BucketPolicyProps']);
  });

  test('types matching no resource fall into a General group', () => {
    const sidebar = sidebarSections(withSibling([
      entry({ name: 'Bucket', kind: 'Construct (L2)', link: '/bucket' }),
      entry({ name: 'StorageClass', kind: 'Enum', link: '/storage-class' }),
    ]));
    const resources = sidebar[0].items!;
    expect(resources.map((g) => g.text)).toEqual([
      'Overview', 'Bucket', 'Sibling', 'Zzsibling', 'General',
    ]);
    const general = resources.find((g) => g.text === 'General')!;
    const others = general.items!.find((g) => g.text === 'Others')!;
    expect(others.items!.map((i) => i.text)).toEqual(['StorageClass']);
  });

  describe('grouping by CloudFormation resource type', () => {
    const ec2 = (overrides: Partial<SidebarEntry>) =>
      entry({ submodule: 'aws_ec2', indexLink: '/api/modules/aws-cdk-lib/aws-ec2', ...overrides });
    const VPC = 'AWS::EC2::VPC';

    test('constructs sharing a resource type land in one group whatever their names', () => {
      // Stems differ (`VPC`, `Vpc`, `VpcV2`) so the name rule would make three groups.
      const sidebar = sidebarSections(withSibling([
        ec2({ name: 'CfnVPC', kind: 'Construct (L1)', level: 'L1', link: '/cfn-vpc', resourceType: VPC }),
        ec2({ name: 'Vpc', kind: 'Construct (L2)', level: 'L2', link: '/vpc', resourceType: VPC }),
        ec2({
          name: 'VpcV2',
          kind: 'Construct (L2)',
          level: 'L2',
          link: '/vpc-v2',
          resourceType: VPC,
          assemblyName: '@aws-cdk/aws-ec2-alpha',
          submodule: '',
          experimental: true,
        }),
      ]));
      expect(sidebar).toHaveLength(1);
      expect(sidebar[0].items!.map((g) => g.text)).toEqual(['Overview', 'Sibling', 'Vpc', 'Zzsibling']);
      const vpc = sidebar[0].items!.find((g) => g.text === 'Vpc')!;
      // Level order (L2 before L1), alphabetical inside a tier; each leaf keeps its level tag.
      expect(vpc.items!.map((i) => [i.text, i.level])).toEqual([
        ['Vpc', 'L2'], ['VpcV2', 'L2'], ['CfnVPC', 'L1'],
      ]);
    });

    test('a construct leaf carries the resource it represents, which does not change the groups', () => {
      const sidebar = sidebarSections(withSibling([
        ec2({ name: 'CfnVPC', kind: 'Construct (L1)', level: 'L1', link: '/cfn-vpc', resourceType: VPC, represents: VPC }),
        ec2({ name: 'VpcBase', kind: 'Construct (L2)', level: 'L2', link: '/vpc-base', represents: VPC }),
      ]));
      const leaves = sidebar[0].items!.flatMap((g) => g.items ?? []);
      expect(leaves.find((i) => i.text === 'CfnVPC')!.resource).toBe(VPC);
      expect(leaves.find((i) => i.text === 'VpcBase')!.resource).toBe(VPC);
      // The base keeps its own name-stem group in the generated tree.
      expect(sidebar[0].items!.map((g) => g.text)).toContain('VpcBase');
    });

    test('the heading is the L2 whose name spells the resource, even when another L2 sorts first', () => {
      // `BastionHostLinux` is tagged `@resource AWS::EC2::Instance` upstream and sorts before `Instance`.
      const INSTANCE = 'AWS::EC2::Instance';
      const sidebar = sidebarSections(withSibling([
        ec2({ name: 'BastionHostLinux', kind: 'Construct (L2)', level: 'L2', link: '/bastion', resourceType: INSTANCE }),
        ec2({ name: 'CfnInstance', kind: 'Construct (L1)', level: 'L1', link: '/cfn-instance', resourceType: INSTANCE }),
        ec2({ name: 'Instance', kind: 'Construct (L2)', level: 'L2', link: '/instance', resourceType: INSTANCE }),
        ec2({ name: 'VpcV2', kind: 'Construct (L2)', level: 'L2', link: '/vpc-v2', resourceType: VPC }),
        ec2({ name: 'Vpc', kind: 'Construct (L2)', level: 'L2', link: '/vpc', resourceType: VPC }),
      ]));
      const groups = sidebar[0].items!.map((g) => g.text);
      expect(groups).toEqual(['Overview', 'Instance', 'Sibling', 'Vpc', 'Zzsibling']);
      const instance = sidebar[0].items!.find((g) => g.text === 'Instance')!;
      expect(instance.items!.map((i) => i.text)).toEqual(['BastionHostLinux', 'Instance', 'CfnInstance']);
    });

    test('when no L2 spells the resource, the heading is the alphabetically first L2', () => {
      const sidebar = sidebarSections(withSibling([
        ec2({ name: 'ZetaThing', kind: 'Construct (L2)', level: 'L2', link: '/zeta', resourceType: 'AWS::EC2::Widget' }),
        ec2({ name: 'AlphaThing', kind: 'Construct (L2)', level: 'L2', link: '/alpha', resourceType: 'AWS::EC2::Widget' }),
      ]));
      const groups = sidebar[0].items!.map((g) => g.text);
      expect(groups).toContain('AlphaThing');
      expect(groups).not.toContain('ZetaThing');
      expect(groups).not.toContain('Widget');
    });

    test('with no L2 the heading is the resource name from the CloudFormation type', () => {
      const sidebar = sidebarSections(withSibling([
        ec2({ name: 'CfnVPC', kind: 'Construct (L1)', level: 'L1', link: '/cfn-vpc', resourceType: VPC }),
      ]));
      expect(sidebar[0].items!.map((g) => g.text)).toEqual(['Overview', 'Sibling', 'VPC', 'Zzsibling']);
    });

    test('related types attach through the construct their stem names and follow it into the group', () => {
      const sidebar = sidebarSections(withSibling([
        ec2({ name: 'CfnVPC', kind: 'Construct (L1)', level: 'L1', link: '/cfn-vpc', resourceType: VPC }),
        ec2({ name: 'Vpc', kind: 'Construct (L2)', level: 'L2', link: '/vpc', resourceType: VPC }),
        ec2({ name: 'VpcV2', kind: 'Construct (L2)', level: 'L2', link: '/vpc-v2', resourceType: VPC }),
        ec2({ name: 'CfnVPCProps', kind: 'Struct', link: '/cfn-vpc-props' }),
        ec2({ name: 'VpcProps', kind: 'Struct', link: '/vpc-props' }),
        ec2({ name: 'IVpc', kind: 'Interface', link: '/ivpc' }),
        ec2({ name: 'VpcV2Props', kind: 'Struct', link: '/vpc-v2-props' }),
        ec2({ name: 'IVpcV2', kind: 'Interface', link: '/ivpc-v2' }),
        ec2({ name: 'VpcLookupOptions', kind: 'Struct', link: '/vpc-lookup-options' }),
      ]));
      const vpc = sidebar[0].items!.find((g) => g.text === 'Vpc')!;
      expect(vpc.items!.map((g) => g.text)).toEqual(['Vpc', 'VpcV2', 'CfnVPC', 'Others']);
      const others = vpc.items!.find((g) => g.text === 'Others')!;
      expect(others.items!.map((i) => i.text)).toEqual([
        'CfnVPCProps', 'IVpc', 'IVpcV2', 'VpcLookupOptions', 'VpcProps', 'VpcV2Props',
      ]);
      expect(sidebar[0].items!.map((g) => g.text)).not.toContain('General');
    });

    test('constructs without a resource type keep name-stem grouping, so nothing drops out', () => {
      const sidebar = sidebarSections([
        ec2({ name: 'CfnVPC', kind: 'Construct (L1)', level: 'L1', link: '/cfn-vpc', resourceType: VPC }),
        ec2({ name: 'Vpc', kind: 'Construct (L2)', level: 'L2', link: '/vpc', resourceType: VPC }),
        // No CloudFormation resource resolves for these two: they still pair by stem.
        ec2({ name: 'CfnInstance', kind: 'Construct (L1)', level: 'L1', link: '/cfn-instance' }),
        ec2({ name: 'Instance', kind: 'Construct (L2)', level: 'L2', link: '/instance' }),
        ec2({ name: 'InstanceProps', kind: 'Struct', link: '/instance-props' }),
        ec2({ name: 'BastionHostLinux', kind: 'Construct (L2)', level: 'L2', link: '/bastion' }),
      ]);
      const groups = sidebar[0].items!.map((g) => g.text);
      expect(groups).toEqual(['Overview', 'BastionHostLinux', 'Instance', 'Vpc']);
      const instance = sidebar[0].items!.find((g) => g.text === 'Instance')!;
      expect(instance.items!.map((g) => g.text)).toEqual(['Instance', 'CfnInstance', 'Others']);
      expect(instance.items!.find((g) => g.text === 'Others')!.items!.map((i) => i.text)).toEqual(['InstanceProps']);
    });

    test('a construct with no resource type joins the typed group whose construct shares its stem', () => {
      // An unleveled construct spelled like a typed construct (here a legacy `Vpc` from an integration submodule that
      // folds into the same EC2 section) must not open a second group under the same resource.
      const sidebar = sidebarSections(withSibling([
        ec2({ name: 'Vpc', kind: 'Construct (L2)', level: 'L2', link: '/vpc', resourceType: VPC }),
        ec2({ name: 'CfnVPC', kind: 'Construct (L1)', level: 'L1', link: '/cfn-vpc', resourceType: VPC }),
        ec2({ name: 'Vpc', kind: 'Construct', link: '/vpc-legacy', submodule: 'aws_ec2_legacy' }),
      ]));
      const groups = sidebar[0].items!.map((g) => g.text);
      expect(groups).toEqual(['Overview', 'Sibling', 'Vpc', 'Zzsibling']);
      const vpc = sidebar[0].items!.find((g) => g.text === 'Vpc')!;
      expect(vpc.items!.map((i) => i.link)).toEqual(['/vpc', '/cfn-vpc', '/vpc-legacy']);
    });

    test('a name-keyed group with the same heading as a typed group merges into it', () => {
      // The typed group has no L2, so its heading is the resource name `Bar`; the untyped L2 `Bar` (stem `Bar`,
      // matching no typed construct's stem) would otherwise form a second `Bar` group.
      const sidebar = sidebarSections(withSibling([
        ec2({ name: 'CfnFoo', kind: 'Construct (L1)', level: 'L1', link: '/cfn-foo', resourceType: 'AWS::EC2::Bar' }),
        ec2({ name: 'Bar', kind: 'Construct (L2)', level: 'L2', link: '/bar' }),
      ]));
      const bars = sidebar[0].items!.filter((g) => g.text === 'Bar');
      expect(bars).toHaveLength(1);
      expect(bars[0].items!.map((i) => i.text)).toEqual(['Bar', 'CfnFoo']);
    });

    test('a single typed resource collapses its wrapper like a name-keyed one', () => {
      const sidebar = sidebarSections([
        ec2({ name: 'CfnVPC', kind: 'Construct (L1)', level: 'L1', link: '/cfn-vpc', resourceType: VPC }),
        ec2({ name: 'Vpc', kind: 'Construct (L2)', level: 'L2', link: '/vpc', resourceType: VPC }),
        ec2({ name: 'VpcProps', kind: 'Struct', link: '/vpc-props' }),
      ]);
      expect(sidebar[0].items!.map((g) => g.text)).toEqual(['Overview', 'Vpc', 'CfnVPC', 'Others']);
    });

    test('the resource type never leaks into text, label or link', () => {
      const sidebar = sidebarSections(withSibling([
        ec2({ name: 'Vpc', kind: 'Construct (L2)', level: 'L2', link: '/vpc', resourceType: VPC }),
        ec2({ name: 'CfnVPC', kind: 'Construct (L1)', level: 'L1', link: '/cfn-vpc', resourceType: VPC }),
      ]));
      expect(JSON.stringify(sidebar)).not.toContain('AWS::');
    });
  });

  describe('events submodules fold under their service', () => {
    const PKG = '@aws-cdk/mixins-preview';
    const ec2Event = (overrides: Partial<SidebarEntry>) =>
      entry({
        assemblyName: PKG,
        submodule: 'aws_ec2.events',
        indexLink: '/v2/docs/@aws-cdk_mixins-preview-readme',
        kind: 'Class',
        ...overrides,
      });
    const ec2 = (overrides: Partial<SidebarEntry>) =>
      entry({ submodule: 'aws_ec2', indexLink: '/api/modules/aws-cdk-lib/aws-ec2', ...overrides });

    test('an events submodule is not a section of its own and surfaces no overview', () => {
      const sidebar = buildServiceSidebar([
        ec2({ name: 'Instance', kind: 'Construct (L2)', level: 'L2', link: '/instance' }),
        ec2({ name: 'Volume', kind: 'Construct (L2)', level: 'L2', link: '/volume' }),
        ec2Event({ name: 'EC2InstanceStateChangeNotification', link: '/ec2-instance-state-change' }),
      ]);
      const sections = sidebar.flatMap((top) => top.items ?? []).map((s) => s.text);
      expect(sections).toEqual(['EC2']);
      const ec2Section = sidebar.flatMap((top) => top.items ?? [])[0];
      const overviews = ec2Section.items!.filter((i) => /^\/api\/modules\/|-readme$/.test(i.link ?? ''));
      expect(overviews.map((i) => i.link)).toEqual(['/api/modules/aws-cdk-lib/aws-ec2']);
    });

    test('a facade from the events submodule attaches to the resource it fronts', () => {
      // `InstanceEvents.fromInstance(IInstanceRef)` is classified a Facade by the caller; the stem `Instance`
      // places it with the Instance construct, under the resource's Facades heading.
      const sidebar = sidebarSections([
        ec2({ name: 'Instance', kind: 'Construct (L2)', level: 'L2', link: '/instance' }),
        ec2({ name: 'Volume', kind: 'Construct (L2)', level: 'L2', link: '/volume' }),
        ec2Event({ name: 'InstanceEvents', kind: 'Facade', link: '/instance-events' }),
      ]);
      const instance = sidebar[0].items!.find((g) => g.text === 'Instance')!;
      expect(instance.items!.map((g) => g.text)).toEqual(['Instance', 'Facades']);
      expect(instance.items!.find((g) => g.text === 'Facades')!.items!.map((i) => i.link)).toEqual(['/instance-events']);
      expect(sidebar[0].items!.map((g) => g.text)).not.toContain('General');
    });

    test('non-facade event types collect under General > Events, even when a resource stem prefixes their name', () => {
      const sidebar = sidebarSections([
        ec2({ name: 'Instance', kind: 'Construct (L2)', level: 'L2', link: '/instance' }),
        ec2({ name: 'Volume', kind: 'Construct (L2)', level: 'L2', link: '/volume' }),
        ec2({ name: 'VolumeProps', kind: 'Struct', link: '/volume-props' }),
        // Would attach to Instance by stem if it were an ordinary type; it is an event pattern, not an Instance type.
        ec2Event({ name: 'InstanceStateChange', link: '/instance-state-change' }),
        ec2Event({ name: 'EBSVolumeNotification', link: '/ebs-volume-notification' }),
        // Nested detail struct of an event class follows its class into Events, not Others.
        ec2Event({ name: 'EBSVolumeNotification.EBSVolumeNotificationProps', kind: 'Struct', link: '/ebs-volume-props' }),
      ]);
      const groups = sidebar[0].items!.map((g) => g.text);
      expect(groups).toEqual(['Overview', 'Instance', 'Volume', 'General']);
      const instance = sidebar[0].items!.find((g) => g.text === 'Instance')!;
      expect(instance.items!.map((i) => i.text)).toEqual(['Instance']);
      const general = sidebar[0].items!.find((g) => g.text === 'General')!;
      expect(general.items!.map((g) => g.text)).toEqual(['Events']);
      const events = general.items!.find((g) => g.text === 'Events')!;
      expect(events.kindGroup).toBe(true);
      expect(events.items!.map((i) => i.text)).toEqual([
        'EBSVolumeNotification', 'EBSVolumeNotification.EBSVolumeNotificationProps', 'InstanceStateChange',
      ]);
      // Ordinary types still attach by stem.
      const volume = sidebar[0].items!.find((g) => g.text === 'Volume')!;
      expect(volume.items!.find((g) => g.text === 'Others')!.items!.map((i) => i.text)).toEqual(['VolumeProps']);
    });

    test('events sit beside Others inside General and in a collapsed single-resource section', () => {
      const sidebar = sidebarSections([
        entry({ submodule: 'aws_dlm', indexLink: '/api/modules/aws-cdk-lib/aws-dlm', name: 'CfnLifecyclePolicy', kind: 'Construct (L1)', level: 'L1', link: '/cfn-lifecycle-policy' }),
        entry({ submodule: 'aws_dlm', indexLink: '/api/modules/aws-cdk-lib/aws-dlm', name: 'CfnLifecyclePolicyProps', kind: 'Struct', link: '/cfn-lifecycle-policy-props' }),
        entry({ submodule: 'aws_dlm', indexLink: '/api/modules/aws-cdk-lib/aws-dlm', name: 'UnrelatedEnum', kind: 'Enum', link: '/unrelated' }),
        entry({ assemblyName: PKG, submodule: 'aws_dlm.events', indexLink: '/v2/docs/@aws-cdk_mixins-preview-readme', name: 'DLMPolicyStateChange', kind: 'Class', link: '/dlm-policy-state-change' }),
      ]);
      // One resource: the wrapper collapses, so the kind headings sit at section level.
      expect(sidebar[0].items!.map((g) => g.text)).toEqual(['Overview', 'CfnLifecyclePolicy', 'Events', 'Others']);
      expect(sidebar[0].items!.find((g) => g.text === 'Events')!.items!.map((i) => i.text)).toEqual(['DLMPolicyStateChange']);
      expect(sidebar[0].items!.find((g) => g.text === 'Others')!.items!.map((i) => i.text)).toEqual(['CfnLifecyclePolicyProps', 'UnrelatedEnum']);
    });
  });

  describe('sections with at most one resource collapse the wrapper', () => {
    test('a single resource is listed directly, with its other kinds behind it', () => {
      // The wrapper restated the section name and buried the section's only
      // construct behind a click.
      const sidebar = sidebarSections([
        entry({ name: 'Bucket', kind: 'Construct (L2)', link: '/bucket' }),
        entry({ name: 'BucketProps', kind: 'Struct', link: '/bucket-props' }),
        entry({ name: 'StorageClass', kind: 'Enum', link: '/storage-class' }),
      ]);
      expect(sidebar[0].items!.map((g) => g.text)).toEqual(['Overview', 'Bucket', 'Others']);
      const bucket = sidebar[0].items!.find((g) => g.text === 'Bucket')!;
      expect(bucket.link).toBe('/bucket');
      expect(bucket.items).toBeUndefined();
      // Unmatched types join the kind groups directly — with no resource
      // wrapper there is nothing for a General group to sit beside.
      const others = sidebar[0].items!.find((g) => g.text === 'Others')!;
      expect(others.items!.map((i) => i.text)).toEqual(['BucketProps', 'StorageClass']);
    });

    test('a section with no resource at all collapses too', () => {
      // The zero-resource case is the same condition: a section whose only
      // group would be a `General` one, restating nothing.
      const sidebar = sidebarSections([
        entry({ name: 'Matcher', kind: 'Class', link: '/matcher' }),
        entry({ name: 'Template', kind: 'Class', link: '/template' }),
      ]);
      expect(sidebar[0].items!.map((g) => g.text)).toEqual(['Overview', 'Others']);
      const others = sidebar[0].items!.find((g) => g.text === 'Others')!;
      expect(others.items!.map((i) => i.text)).toEqual(['Matcher', 'Template']);
    });

    test('kind groups carry a marker, so styling never depends on depth', () => {
      // The theme de-emphasizes kind groups. A depth of three would be the
      // obvious key, but it stops meaning "kind group" as soon as the wrapper
      // collapses, so the marker travels with the group instead.
      const collapsed = sidebarSections([
        entry({ name: 'Bucket', kind: 'Construct (L2)', link: '/bucket' }),
        entry({ name: 'BucketProps', kind: 'Struct', link: '/bucket-props' }),
      ]);
      const shallow = collapsed[0].items!.find((g) => g.text === 'Others')!;
      expect(shallow.kindGroup).toBe(true);

      const wrapped = sidebarSections([
        entry({ name: 'Bucket', kind: 'Construct (L2)', link: '/bucket' }),
        entry({ name: 'BucketProps', kind: 'Struct', link: '/bucket-props' }),
        entry({ name: 'Queue', kind: 'Construct (L2)', link: '/queue' }),
      ]);
      const deep = wrapped[0].items!.find((g) => g.text === 'Bucket')!
        .items!.find((g) => g.text === 'Others')!;
      expect(deep.kindGroup).toBe(true);

      // A resource wrapper is NOT a kind group, or it would be de-emphasized.
      expect(wrapped[0].items!.find((g) => g.text === 'Bucket')!.kindGroup).toBeUndefined();
    });

    test('two resources keep their wrappers', () => {
      // The boundary: the collapse must not reach a section that genuinely
      // has more than one resource to distinguish.
      const sidebar = sidebarSections([
        entry({ name: 'Bucket', kind: 'Construct (L2)', link: '/bucket' }),
        entry({ name: 'Queue', kind: 'Construct (L2)', link: '/queue' }),
      ]);
      expect(sidebar[0].items!.map((g) => g.text)).toEqual(['Overview', 'Bucket', 'Queue']);
      expect(sidebar[0].items!.find((g) => g.text === 'Bucket')!.items!.map((i) => i.text))
        .toEqual(['Bucket']);
    });
  });

  test('sorts resources alphabetically with General last', () => {
    const sidebar = sidebarSections([
      entry({ name: 'Queue', kind: 'Construct (L2)', link: '/queue' }),
      entry({ name: 'DeadLetterQueue', kind: 'Construct (L2)', link: '/dlq' }),
      entry({ name: 'Unrelated', kind: 'Class', link: '/unrelated' }),
    ]);
    expect(sidebar[0].items!.map((g) => g.text)).toEqual(['Overview', 'DeadLetterQueue', 'Queue', 'General']);
  });

  test('merges types from different packages into the same section', () => {
    const sidebar = sidebarSections([
      entry({
        name: 'FancyBucket',
        kind: 'Construct (L3)',
        assemblyName: '@aws-cdk/cfn-property-mixins',
        submodule: 'aws_s3',
        link: '/v2/docs/@aws-cdk_cfn-property-mixins.aws_s3.FancyBucket',
        indexLink: '/v2/docs/@aws-cdk_cfn-property-mixins.aws_s3-readme',
      }),
      entry({
        name: 'Bucket',
        kind: 'Construct (L2)',
        assemblyName: 'aws-cdk-lib',
        submodule: 'aws_s3',
        link: '/v2/docs/aws-cdk-lib.aws_s3.Bucket',
        indexLink: '/v2/docs/aws-cdk-lib.aws_s3-readme',
      }),
    ]);
    expect(sidebar).toHaveLength(1);
    expect(sidebar[0].text).toBe('S3');
    expect(sidebar[0].items!.map((g) => g.text)).toEqual([
      'Overview',
      '@aws-cdk/cfn-property-mixins/aws_s3',
      'Bucket',
      'FancyBucket',
    ]);
  });

  test('sections, resource groups, and kind headings all start collapsed', () => {
    const sidebar = sidebarSections(withSibling([
      entry({ name: 'Bucket', kind: 'Construct (L2)', link: '/x' }),
      entry({ name: 'BucketProps', kind: 'Struct', link: '/y' }),
    ]));
    expect(sidebar[0].collapsed).toBe(true);
    const bucket = sidebar[0].items!.find((g) => g.text === 'Bucket')!;
    expect(bucket.collapsed).toBe(true);
    // Expanding a resource shows its constructs directly; the remaining
    // kind groups are hidden by default behind their own collapse.
    for (const kindGroup of bucket.items!.filter((g) => g.items)) {
      expect(kindGroup.collapsed).toBe(true);
    }
  });

  test('Core keeps its flat kind grouping with collapsed headings', () => {
    const sidebar = sidebarSections([
      entry({
        name: 'Stack',
        kind: 'Construct',
        assemblyName: 'aws-cdk-lib',
        submodule: '',
        link: '/api/modules/aws-cdk-lib/core/stack',
        indexLink: '/api/modules/aws-cdk-lib/',
      }),
      entry({
        name: 'StackProps',
        kind: 'Struct',
        assemblyName: 'aws-cdk-lib',
        submodule: '',
        link: '/api/modules/aws-cdk-lib/core/stack-props',
        indexLink: '/api/modules/aws-cdk-lib/',
      }),
    ]);
    // Core's heading is the bare package name.
    expect(sidebar[0].text).toBe('aws-cdk-lib');
    const groups = sidebar[0].items!;
    expect(groups.map((g: SidebarItem) => g.text)).toEqual(['Overview', 'Constructs', 'Others']);
    for (const group of groups.filter((g: SidebarItem) => g.items)) {
      expect(group.collapsed).toBe(true);
    }
  });

  test('Others links dedicated pages when present and falls back to the type index', () => {
    const sidebar = sidebarSections(withSibling([
      entry({ name: 'BucketProps', kind: 'Struct' }),
      entry({ name: 'BucketEncryption', kind: 'Enum' }),
      entry({ name: 'IBucket', kind: 'Interface', link: '/api/modules/aws-cdk-lib/aws-s3/ibucket' }),
    ]));
    const general = sidebar[0].items!.find((g) => g.text === 'General')!;
    const others = general.items!.find((g) => g.text === 'Others')!;
    expect(others.items).toEqual([
      {
        text: 'IBucket',
        link: '/api/modules/aws-cdk-lib/aws-s3/ibucket',
        module: 'aws-cdk-lib.aws_s3',
        kind: 'interface',
        // A helper type says so, for the Explorer's filter settings.
        helper: true,
      },
      // A Type index row is no type, so no helper.
      { text: 'Type index', link: '/api/modules/aws-cdk-lib/aws-s3' },
    ]);
  });

  test('Others labels type indexes when a section spans several submodules', () => {
    const sidebar = sidebarSections(withSibling([
      entry({ name: 'BucketProps', kind: 'Struct' }),
      entry({
        name: 'DeploymentProps',
        kind: 'Struct',
        submodule: 'aws_s3_deployment',
        indexLink: '/api/modules/aws-cdk-lib/aws-s3-deployment',
      }),
    ]));
    const general = sidebar[0].items!.find((g) => g.text === 'General')!;
    const others = general.items!.find((g) => g.text === 'Others')!;
    expect(others.items).toEqual([
      { text: 'Type index (aws_s3)', link: '/api/modules/aws-cdk-lib/aws-s3' },
      { text: 'Type index (aws_s3_deployment)', link: '/api/modules/aws-cdk-lib/aws-s3-deployment' },
    ]);
  });

  test('nested type leaves display only the last FQN segment', () => {
    const sidebar = sidebarSections(withSibling([
      entry({ name: 'CfnBucket', kind: 'Construct (L1)', link: '/cfn-bucket' }),
      entry({ name: 'CfnBucket.PolicyProperty', kind: 'Struct', link: '/cfn-bucket-policyproperty' }),
    ]));
    const bucket = sidebar[0].items!.find((g) => g.text === 'Bucket')!;
    const others = bucket.items!.find((g) => g.text === 'Others')!;
    // Identity (text) and the link stay the full canonical name — only
    // the display label is shortened.
    expect(others.items).toEqual([
      {
        text: 'CfnBucket.PolicyProperty',
        label: 'PolicyProperty',
        link: '/cfn-bucket-policyproperty',
        module: 'aws-cdk-lib.aws_s3',
        kind: 'cfn-property',
        helper: true,
      },
    ]);
    // Non-nested leaves carry no label field at all (asset unchanged).
    // The construct sits flat inside the resource.
    expect(bucket.items![0]).toEqual({
      text: 'CfnBucket',
      link: '/cfn-bucket',
      module: 'aws-cdk-lib.aws_s3',
      kind: 'cfn-resource',
    });
  });

  test('omits empty kind groups', () => {
    const sidebar = sidebarSections(withSibling([
      entry({ name: 'Bucket', kind: 'Construct (L2)', link: '/x' }),
    ]));
    const bucket = sidebar[0].items!.find((g) => g.text === 'Bucket')!;
    // Only the flat construct link — no empty kind headings.
    expect(bucket.items).toEqual([{
      text: 'Bucket',
      link: '/x',
      module: 'aws-cdk-lib.aws_s3',
      kind: 'construct',
    }]);
  });

  test('rolls interfaces.* submodule types into their owning service', () => {
    const sidebar = sidebarSections(withSibling([
      entry({ name: 'Bucket', kind: 'Construct (L2)', link: '/api/modules/aws-cdk-lib/aws-s3/bucket' }),
      entry({
        name: 'IBucketRef',
        kind: 'Interface',
        submodule: 'interfaces.aws_s3',
        link: '/api/modules/aws-cdk-lib/interfaces-aws-s3/ibucket-ref',
        indexLink: '/api/modules/aws-cdk-lib/interfaces-aws-s3',
      }),
    ]));
    // No section derived from the structural submodule name.
    expect(sidebar.map((s) => s.text)).toEqual(['S3']);
    // The interface lands under its resource in the owning service,
    // keeping its original page link (canonical identity preserved).
    const bucket = sidebar[0].items!.find((g) => g.text === 'Bucket')!;
    const others = bucket.items!.find((g) => g.text === 'Others')!;
    expect(others.items).toContainEqual({
      text: 'IBucketRef',
      link: '/api/modules/aws-cdk-lib/interfaces-aws-s3/ibucket-ref',
      module: 'aws-cdk-lib.interfaces.aws_s3',
      kind: 'interface',
      helper: true,
    });
  });

  test('rolls a service mixins submodule into the parent service', () => {
    const sidebar = sidebarSections(withSibling([
      entry({ name: 'Bucket', kind: 'Construct (L2)', link: '/api/modules/aws-cdk-lib/aws-s3/bucket' }),
      entry({
        name: 'BucketVersioning',
        kind: 'Mixin',
        submodule: 'aws_s3.mixins',
        link: '/api/modules/aws-cdk-lib/aws-s3-mixins/bucket-versioning',
        indexLink: '/api/modules/aws-cdk-lib/aws-s3-mixins',
      }),
    ]));
    expect(sidebar.map((s) => s.text)).toEqual(['S3']);
    const bucket = sidebar[0].items!.find((g) => g.text === 'Bucket')!;
    const mixins = bucket.items!.find((g) => g.text === 'Mixins')!;
    expect(mixins.items).toContainEqual({
      text: 'BucketVersioning',
      link: '/api/modules/aws-cdk-lib/aws-s3-mixins/bucket-versioning',
      module: 'aws-cdk-lib.aws_s3.mixins',
      kind: 'mixin',
    });
  });

  test('the bare interfaces submodule folds into Core', () => {
    const sidebar = sidebarSections([
      entry({
        name: 'IEnvironmentAware',
        kind: 'Interface',
        submodule: 'interfaces',
        link: '/api/modules/aws-cdk-lib/interfaces/ienvironment-aware',
        indexLink: '/api/modules/aws-cdk-lib/interfaces',
      }),
    ]);
    expect(sidebar.map((s) => s.text)).toEqual(['aws-cdk-lib']);
  });

  describe('submodule Overview links', () => {
    test('a Framework section folding several readmes keeps its Overview (<module>) labels', () => {
      const core = (overrides: Partial<SidebarEntry>) => entry({
        assemblyName: 'aws-cdk-lib',
        submodule: '',
        indexLink: '/v2/docs/aws-cdk-lib-readme',
        ...overrides,
      });
      const sidebar = buildServiceSidebar([
        core({ name: 'Stack', kind: 'Construct', link: '/stack', moduleLabels: { python: 'aws_cdk' } }),
        core({
          name: 'Asset',
          submodule: 'assets',
          link: '/asset',
          indexLink: '/v2/docs/aws-cdk-lib.assets-readme',
          moduleLabels: { python: 'aws_cdk.assets' },
        }),
      ], ['ts', 'python']);
      const framework = sidebar.find((s) => s.text === FRAMEWORK_SECTION)!.items![0];
      const overviews = framework.items!.filter((i) => i.text.startsWith('Overview'));
      expect(overviews.map((i) => i.text)).toEqual(['Overview (aws-cdk-lib)', 'Overview (assets)']);
      expect(overviews[1].labels).toEqual({ python: 'Overview (aws_cdk.assets)' });
    });
    test('a section with its own submodule page leads with an Overview link to it', () => {
      const sidebar = sidebarSections([
        entry({ name: 'Bucket', kind: 'Construct (L2)', link: '/api/modules/aws-cdk-lib/aws-s3/bucket' }),
        entry({
          name: 'Queue',
          kind: 'Construct (L2)',
          submodule: 'aws_sqs',
          link: '/api/modules/aws-cdk-lib/aws-sqs/queue',
          indexLink: '/api/modules/aws-cdk-lib/aws-sqs',
        }),
      ]);
      expect(sidebar.map((s) => s.text)).toEqual(['S3', 'SQS']);
      expect(sidebar[0].items![0]).toEqual({ text: 'Overview', link: '/api/modules/aws-cdk-lib/aws-s3' });
      expect(sidebar[1].items![0]).toEqual({ text: 'Overview', link: '/api/modules/aws-cdk-lib/aws-sqs' });
    });

    test('a section folding several submodules labels the primary Overview and the rest by module', () => {
      const sidebar = sidebarSections([
        entry({ name: 'Bucket', kind: 'Construct (L2)', link: '/bucket' }),
        entry({
          name: 'BucketDeployment',
          kind: 'Construct (L2)',
          submodule: 'aws_s3_deployment',
          link: '/bucket-deployment',
          indexLink: '/api/modules/aws-cdk-lib/aws-s3-deployment',
        }),
      ]);
      expect(sidebar[0].items!.slice(0, 2)).toEqual([
        { text: 'Overview', link: '/api/modules/aws-cdk-lib/aws-s3' },
        { text: 'aws_s3_deployment', link: '/api/modules/aws-cdk-lib/aws-s3-deployment' },
      ]);
    });

    test('puts the primary service Overview before related module overviews', () => {
      const sidebar = sidebarSections([
        entry({
          name: 'Cluster',
          kind: 'Construct (L2)',
          submodule: 'aws_ecs',
          link: '/cluster',
          indexLink: '/v2/docs/aws-cdk-lib.aws_ecs-readme',
        }),
        entry({
          name: 'ApplicationLoadBalancedFargateService',
          kind: 'Construct (L3)',
          submodule: 'aws_ecs_patterns',
          link: '/fargate-service',
          indexLink: '/v2/docs/aws-cdk-lib.aws_ecs_patterns-readme',
        }),
        entry({
          name: 'ClusterMixin',
          kind: 'Mixin',
          assemblyName: '@aws-cdk/cfn-property-mixins',
          submodule: 'aws_ecs',
          link: '/cluster-mixin',
          indexLink: '/v2/docs/@aws-cdk_cfn-property-mixins.aws_ecs-readme',
        }),
      ]);
      expect(sidebar[0].items!.slice(0, 3).map((item) => item.link)).toEqual([
        '/v2/docs/aws-cdk-lib.aws_ecs-readme',
        '/v2/docs/aws-cdk-lib.aws_ecs_patterns-readme',
        '/v2/docs/@aws-cdk_cfn-property-mixins.aws_ecs-readme',
      ]);
    });

    test('structural submodules surface no Overview of their own', () => {
      const sidebar = sidebarSections([
        entry({ name: 'Bucket', kind: 'Construct (L2)', link: '/bucket' }),
        entry({
          name: 'IBucketRef',
          kind: 'Interface',
          submodule: 'interfaces.aws_s3',
          link: '/api/modules/aws-cdk-lib/interfaces-aws-s3/ibucket-ref',
          indexLink: '/api/modules/aws-cdk-lib/interfaces-aws-s3',
        }),
        entry({
          name: 'BucketVersioning',
          kind: 'Mixin',
          submodule: 'aws_s3.mixins',
          link: '/api/modules/aws-cdk-lib/aws-s3-mixins/bucket-versioning',
          indexLink: '/api/modules/aws-cdk-lib/aws-s3-mixins',
        }),
      ]);
      // One plain Overview for the owning service only — the structural
      // submodules' index pages never become nav entries.
      expect(sidebar[0].items![0]).toEqual({ text: 'Overview', link: '/api/modules/aws-cdk-lib/aws-s3' });
      const links = sidebar[0].items!.filter((i) => !i.items).map((i) => i.link);
      expect(links).not.toContain('/api/modules/aws-cdk-lib/interfaces-aws-s3');
      expect(links).not.toContain('/api/modules/aws-cdk-lib/aws-s3-mixins');
    });

    test('a section with only structural submodules gets no Overview', () => {
      const sidebar = sidebarSections([
        entry({
          name: 'IEnvironmentAware',
          kind: 'Interface',
          submodule: 'interfaces',
          link: '/api/modules/aws-cdk-lib/interfaces/ienvironment-aware',
          indexLink: '/api/modules/aws-cdk-lib/interfaces',
        }),
      ]);
      expect(sidebar[0].text).toBe('aws-cdk-lib');
      expect(sidebar[0].items!.find((i) => i.text.startsWith('Overview'))).toBeUndefined();
    });

    test('multi-submodule readme labels carry per-language module names, and only the primary one is Overview', () => {
      const sidebar = sidebarSections([
        entry({ moduleLabels: { python: 'aws_cdk.aws_s3' } }),
        entry({
          name: 'BucketDeployment',
          kind: 'Construct (L2)',
          submodule: 'aws_s3_deployment',
          link: '/bucket-deployment',
          indexLink: '/api/modules/aws-cdk-lib/aws-s3-deployment',
          moduleLabels: {
            ts: 'aws-cdk-lib/aws_s3_deployment',
            python: 'aws_cdk.aws_s3_deployment',
            java: 'software.amazon.awscdk.services.s3.deployment',
            go: 'github.com/aws/aws-cdk-go/awscdk/v2/awss3deployment',
          },
        }),
      ], ['ts', 'python', 'java', 'go']);
      const overviews = sidebar[0].items!.slice(0, 2);
      expect(overviews[0]).toEqual({ text: 'Overview', link: '/api/modules/aws-cdk-lib/aws-s3' });
      expect(overviews[1].text).toBe('aws_s3_deployment');
      // Python and Java show the package name readers import; only Go, whose label would be a URL path, is shortened.
      expect(overviews[1].labels).toEqual({
        python: 'aws_cdk.aws_s3_deployment',
        java: 'software.amazon.awscdk.services.s3.deployment',
        go: 'awss3deployment',
      });
    });

    test('only the alpha package root readme is Developer Preview, not a submodule of the same package', () => {
      const sidebar = sidebarSections([
        entry({
          name: 'CfnApp',
          kind: 'Construct (L1)',
          submodule: 'aws_amplify',
          link: '/cfn-app',
          indexLink: '/v2/docs/aws-cdk-lib.aws_amplify-readme',
        }),
        alphaRoot('@aws-cdk/aws-amplify-alpha', 'App', 'awscdkamplifyalpha'),
        {
          ...alphaRoot('@aws-cdk/aws-amplify-alpha', 'Branch', 'awscdkamplifyalpha'),
          submodule: 'aws_amplify_extra',
          indexLink: '/v2/docs/@aws-cdk_aws-amplify-alpha.aws_amplify_extra-readme',
        },
      ]);
      expect(sidebar[0].items!.slice(0, 3).map((i) => i.text)).toEqual([
        'Overview',
        'Developer Preview',
        'aws_amplify_extra',
      ]);
    });

    test('a single-submodule Overview stays language-neutral with no labels', () => {
      const sidebar = sidebarSections(
        [entry({ moduleLabels: { python: 'aws_cdk.aws_s3' } })],
        ['ts', 'python'],
      );
      expect(sidebar[0].items![0]).toEqual({ text: 'Overview', link: '/api/modules/aws-cdk-lib/aws-s3' });
    });

    test('qualifies colliding submodule labels with their package', () => {
      const sidebar = sidebarSections([
        entry({ name: 'Bucket', kind: 'Construct (L2)', link: '/bucket' }),
        entry({
          name: 'FancyBucket',
          kind: 'Construct (L3)',
          assemblyName: 'some-standalone-pkg',
          link: '/fancy-bucket',
          indexLink: '/api/modules/some-standalone-pkg/aws-s3',
        }),
      ]);
      expect(sidebar[0].items!.slice(0, 2).map((i) => i.text)).toEqual([
        'Overview',
        'some-standalone-pkg/aws_s3',
      ]);
    });

    const alphaRoot = (assemblyName: string, name: string, owner: string) => entry({
      name,
      kind: 'Construct (L2)',
      assemblyName,
      submodule: '',
      link: `/${name}`,
      indexLink: `/v2/docs/${assemblyName.replace('/', '_')}-readme`,
      moduleLabels: { go: `github.com/aws/aws-cdk-go/${owner}/v2` },
      experimental: true,
    });

    test('a package named like the service alpha but not experimental is named by its package', () => {
      const sidebar = sidebarSections([
        entry({
          name: 'CfnApp',
          kind: 'Construct (L1)',
          submodule: 'aws_amplify',
          link: '/cfn-app',
          indexLink: '/v2/docs/aws-cdk-lib.aws_amplify-readme',
        }),
        { ...alphaRoot('@aws-cdk/aws-amplify-alpha', 'App', 'awscdkamplifyalpha'), experimental: false },
      ]);
      expect(sidebar[0].items![1]).toEqual({
        text: '@aws-cdk/aws-amplify-alpha',
        link: '/v2/docs/@aws-cdk_aws-amplify-alpha-readme',
      });
    });

    test('two readmes sharing a module name are qualified in Go too', () => {
      const sidebar = sidebarSections([
        entry({
          name: 'Bucket',
          kind: 'Construct (L2)',
          link: '/bucket',
          moduleLabels: { go: 'github.com/aws/aws-cdk-go/awscdk/v2/awss3' },
        }),
        entry({
          name: 'FancyBucket',
          kind: 'Construct (L3)',
          assemblyName: '@aws-cdk/cfn-property-mixins',
          link: '/fancy-bucket',
          indexLink: '/v2/docs/@aws-cdk_cfn-property-mixins.aws_s3-readme',
          moduleLabels: { go: 'github.com/aws/aws-cdk-go/awscdkcfnpropertymixins/v2/awss3' },
        }),
      ], ['ts', 'go']);
      expect(sidebar[0].items!.slice(0, 2)).toEqual([
        { text: 'Overview', link: '/api/modules/aws-cdk-lib/aws-s3' },
        {
          text: '@aws-cdk/cfn-property-mixins/aws_s3',
          labels: { go: 'awscdkcfnpropertymixins/awss3' },
          link: '/v2/docs/@aws-cdk_cfn-property-mixins.aws_s3-readme',
        },
      ]);
    });

    test('a colliding Go package outside aws-cdk-go is qualified by the segment before it', () => {
      const sidebar = sidebarSections([
        entry({
          name: 'Bucket',
          kind: 'Construct (L2)',
          link: '/bucket',
          moduleLabels: { go: 'github.com/aws/aws-cdk-go/awscdk/v2/awss3' },
        }),
        entry({
          name: 'FancyBucket',
          kind: 'Construct (L3)',
          assemblyName: 'some-standalone-pkg',
          link: '/fancy-bucket',
          indexLink: '/api/modules/some-standalone-pkg/aws-s3',
          moduleLabels: { go: 'example.com/somepkg/v1/awss3' },
        }),
      ], ['ts', 'go']);
      expect(sidebar[0].items![1].labels).toEqual({ go: 'somepkg/awss3' });
    });

    test('the service\'s own alpha readme is Developer Preview', () => {
      const sidebar = sidebarSections([
        entry({
          name: 'CfnApp',
          kind: 'Construct (L1)',
          submodule: 'aws_amplify',
          link: '/cfn-app',
          indexLink: '/v2/docs/aws-cdk-lib.aws_amplify-readme',
        }),
        alphaRoot('@aws-cdk/aws-amplify-alpha', 'App', 'awscdkamplifyalpha'),
      ], ['ts', 'go']);
      expect(sidebar[0].items!.slice(0, 2)).toEqual([
        { text: 'Overview', link: '/v2/docs/aws-cdk-lib.aws_amplify-readme' },
        { text: 'Developer Preview', link: '/v2/docs/@aws-cdk_aws-amplify-alpha-readme' },
      ]);
    });

    test('IoT lists Overview, then the actions readme by its title, then Developer Preview', () => {
      const sidebar = sidebarSections([
        entry({
          name: 'CfnThing',
          kind: 'Construct (L1)',
          submodule: 'aws_iot',
          link: '/cfn-thing',
          indexLink: '/v2/docs/aws-cdk-lib.aws_iot-readme',
        }),
        alphaRoot('@aws-cdk/aws-iot-alpha', 'TopicRule', 'awscdkiotalpha'),
        alphaRoot('@aws-cdk/aws-iot-actions-alpha', 'LambdaFunctionAction', 'awscdkiotactionsalpha'),
      ]);
      expect(sidebar).toHaveLength(1);
      expect(sidebar[0].items!.slice(0, 3).map((i) => [i.text, i.link])).toEqual([
        ['Overview', '/v2/docs/aws-cdk-lib.aws_iot-readme'],
        ['Actions for AWS IoT Rule', '/v2/docs/@aws-cdk_aws-iot-actions-alpha-readme'],
        ['Developer Preview', '/v2/docs/@aws-cdk_aws-iot-alpha-readme'],
      ]);
    });

    test('a Go module label is the last import path segment', () => {
      const sidebar = sidebarSections([
        entry({
          name: 'Function',
          kind: 'Construct (L2)',
          submodule: 'aws_lambda',
          link: '/function',
          indexLink: '/v2/docs/aws-cdk-lib.aws_lambda-readme',
        }),
        alphaRoot('@aws-cdk/aws-lambda-python-alpha', 'PythonFunction', 'awscdklambdapythonalpha'),
      ], ['ts', 'go']);
      const python = sidebar[0].items!.find((i) => i.link === '/v2/docs/@aws-cdk_aws-lambda-python-alpha-readme')!;
      expect(python.text).toBe('@aws-cdk/aws-lambda-python-alpha');
      expect(python.labels).toEqual({ go: 'awscdklambdapythonalpha' });
    });
  });
});

/**
 * Construct level tags. The level reaches the tree as its
 * OWN leaf field: the generator never classifies constructs itself, it
 * passes through what the caller supplies from the same determination
 * that badges the type's page.
 */
describe('construct level on sidebar leaves', () => {
  /** Every leaf in the tree, flattened, with its level (or undefined). */
  function leaves(items: SidebarItem[]): { text: string; level?: string }[] {
    return items.flatMap((item) =>
      item.items && item.items.length > 0
        ? leaves(item.items)
        : [{ text: item.text, ...(item.level ? { level: item.level } : {}) }],
    );
  }

  function leafFor(entries: SidebarEntry[], name: string) {
    return leaves(buildServiceSidebar(entries, [])).find((l) => l.text === name);
  }

  const constructs: SidebarEntry[] = [
    entry({ name: 'CfnBucket', kind: 'Construct (L1)', level: 'L1', link: '/api/aws-cdk-lib/aws-s3/CfnBucket' }),
    entry({ name: 'Bucket', kind: 'Construct (L2)', level: 'L2', link: '/api/aws-cdk-lib/aws-s3/Bucket' }),
  ];

  test.each([
    ['CfnBucket', 'L1'],
    ['Bucket', 'L2'],
  ])('%s carries level %s', (name, level) => {
    expect(leafFor(constructs, name)).toEqual({ text: name, level });
  });

  test('in a flat section an L1 is covered only by an L2 of its own resource', () => {
    const core = (name: string, level: 'L1' | 'L2', resourceType?: string) =>
      entry({
        name,
        kind: `Construct (${level})`,
        level,
        submodule: '',
        indexLink: '/api/modules/aws-cdk-lib',
        link: `/v2/docs/aws-cdk-lib.${name}`,
        ...(resourceType ? { resourceType } : {}),
      });
    const all = (items: SidebarItem[]): SidebarItem[] => items.flatMap((item) => [item, ...all(item.items ?? [])]);
    const rows = all(buildServiceSidebar([
      core('Stack', 'L2'),
      core('CfnOutput', 'L1'),
      core('CfnStack', 'L1', 'AWS::CloudFormation::Stack'),
      core('NestedStack', 'L2', 'AWS::CloudFormation::Stack'),
      core('Resource', 'L2'),
      core('CfnResource', 'L1'),
    ], []));
    const covered = (name: string) => rows.find((row) => row.text === name && row.link)?.covered;
    expect(covered('CfnOutput')).toBeUndefined();
    expect(covered('CfnStack')).toBe(true);
    expect(covered('CfnResource')).toBeUndefined();
  });

  test('in a section of one resource the L1 is covered by its L2, and with no L2 it is not', () => {
    const construct = (name: string, level: 'L1' | 'L2', submodule: string) =>
      entry({
        name,
        kind: `Construct (${level})`,
        level,
        submodule,
        indexLink: `/api/modules/aws-cdk-lib/${submodule}`,
        link: `/v2/docs/aws-cdk-lib.${submodule}.${name}`,
        resourceType: `AWS::Test::${name.replace(/^Cfn/, '')}`,
      });
    const all = (items: SidebarItem[]): SidebarItem[] => items.flatMap((item) => [item, ...all(item.items ?? [])]);
    const rows = all(buildServiceSidebar([
      construct('Widget', 'L2', 'aws_widget'),
      construct('CfnWidget', 'L1', 'aws_widget'),
      construct('CfnGadget', 'L1', 'aws_gadget'),
    ], []));
    const covered = (name: string) => rows.find((row) => row.text === name && row.link)?.covered;
    expect(covered('CfnWidget')).toBe(true);
    expect(covered('CfnGadget')).toBeUndefined();
  });

  test('L3 constructs carry their level too', () => {
    const entries = [
      entry({
        name: 'ApplicationLoadBalancedFargateService',
        kind: 'Construct (L3)',
        level: 'L3',
        submodule: 'aws_ecs_patterns',
        link: '/api/aws-cdk-lib/aws-ecs-patterns/ApplicationLoadBalancedFargateService',
      }),
    ];
    expect(leafFor(entries, 'ApplicationLoadBalancedFargateService')?.level).toBe('L3');
  });

  test('a construct with no level determination carries no level', () => {
    // `constructs.Construct` itself matches none of the L1/L2/L3
    // heuristics, so the caller supplies no level and the leaf must not
    // invent one.
    const entries = [
      entry({ name: 'Construct', kind: 'Construct', assemblyName: 'constructs', submodule: '', link: '/api/constructs/Construct' }),
    ];
    expect(leafFor(entries, 'Construct')?.level).toBeUndefined();
  });

  test.each([
    ['IBucket', 'Interface'],
    ['BucketProps', 'Struct'],
    ['BucketEncryption', 'Enum'],
    ['BucketGrants', 'Facade'],
    ['IResourceWithPolicyV2', 'Trait'],
    ['BucketMixin', 'Mixin'],
  ])('non-construct %s (%s) carries no level', (name, kind) => {
    const entries = [...constructs, entry({ name, kind, link: `/api/aws-cdk-lib/aws-s3/${name}` })];
    expect(leafFor(entries, name)?.level).toBeUndefined();
  });

  test('the level never leaks into text or label, which are identity', () => {
    // `text` feeds group keys, filter matching and sorting; folding "L2"
    // into it would make `Bucket` match a filter for `l2`.
    const nested = [
      entry({ name: 'CfnBucket.PolicyProperty', kind: 'Struct', link: '/api/aws-cdk-lib/aws-s3/CfnBucket.PolicyProperty' }),
      ...constructs,
    ];
    const all = leaves(buildServiceSidebar(nested, []));
    for (const leaf of all) {
      expect(leaf.text).not.toMatch(/\bL[123]\b/);
    }
    const tree = JSON.stringify(buildServiceSidebar(nested, []));
    expect(tree).not.toMatch(/"label":"L[123]/);
  });
});

/**
 * Construct ordering. The level reaches the tree as a leaf field; this
 * orders by it — L3, L2, L1, then unleveled — instead of by name alone.
 */
describe('construct ordering by level', () => {
  /** Leaf `text`s of the group named `group`, in tree order. */
  function groupOrder(entries: SidebarEntry[], group: string): string[] {
    const find = (items: SidebarItem[]): SidebarItem | undefined => {
      for (const item of items) {
        if (item.text === group) return item;
        const hit = item.items ? find(item.items) : undefined;
        if (hit) return hit;
      }
      return undefined;
    };
    return (find(buildServiceSidebar(entries, []))?.items ?? []).map((i) => i.text);
  }

  function construct(name: string, level: 'L1' | 'L2' | 'L3', overrides: Partial<SidebarEntry> = {}): SidebarEntry {
    return entry({
      name,
      kind: `Construct (${level})`,
      level,
      submodule: 'aws_lambda',
      link: `/api/aws-cdk-lib/aws-lambda/${name}`,
      ...overrides,
    });
  }

  /**
   * A framework module lists its constructs in one flat `Constructs`
   * kind group, so all three tiers sit in a single sorted list there —
   * unlike a service module, which splits them across resource groups.
   */
  function core(name: string, level?: 'L1' | 'L2' | 'L3'): SidebarEntry {
    return entry({
      name,
      kind: level ? `Construct (${level})` : 'Construct',
      ...(level ? { level } : {}),
      submodule: 'core',
      indexLink: '/api/modules/aws-cdk-lib/core',
      link: `/api/aws-cdk-lib/core/${name}`,
    });
  }

  test('level order wins over alphabetical order inside a resource group', () => {
    // `CfnFunction` sorts BEFORE `Function` alphabetically, so this only
    // passes if the level is the primary key. Both share the resource
    // stem `Function`, so they are listed directly in that group — and a
    // sibling resource keeps that group from collapsing, which
    // would otherwise leave the lookup matching the leaf of the same name.
    expect(groupOrder(
      [construct('CfnFunction', 'L1'), construct('Function', 'L2'), construct('Sibling', 'L2')],
      'Function',
    )).toEqual([
      'Function',
      'CfnFunction',
    ]);
  });

  test('all three tiers order L3, L2, L1 with alphabetical order inside each', () => {
    const entries = [
      core('CfnStack', 'L1'),
      core('App', 'L2'),
      core('Stack', 'L2'),
      core('CfnElement', 'L1'),
      core('Zebra', 'L3'),
      core('Aardvark', 'L3'),
    ];
    // Note `Zebra` leads and `App` follows it: alphabetical order alone
    // would invert both pairs.
    expect(groupOrder(entries, 'Constructs')).toEqual([
      'Aardvark',
      'Zebra',
      'App',
      'Stack',
      'CfnElement',
      'CfnStack',
    ]);
  });

  test('constructs with no level determination sort after every leveled one', () => {
    // `constructs.Construct` matches none of the L1/L2/L3 heuristics, so
    // it carries no level and must not jump the leveled tiers on the
    // strength of its name.
    expect(groupOrder([core('Construct'), core('Zzz', 'L1')], 'Constructs')).toEqual(['Zzz', 'Construct']);
  });

  test('non-construct kinds are untouched — still alphabetical', () => {
    const kinds: [string, string][] = [
      ['Mixins', 'Mixin'],
      ['Facades', 'Facade'],
      ['Traits', 'Trait'],
    ];
    for (const [group, kind] of kinds) {
      const entries = [
        entry({ name: 'Zulu', kind, link: '/api/aws-cdk-lib/aws-lambda/Zulu', submodule: 'aws_lambda' }),
        entry({ name: 'Alpha', kind, link: '/api/aws-cdk-lib/aws-lambda/Alpha', submodule: 'aws_lambda' }),
      ];
      expect(groupOrder(entries, group)).toEqual(['Alpha', 'Zulu']);
    }
  });
});

describe('package sidebar metadata', () => {
  test('classifies package leaves from the existing service inputs', () => {
    expect(packageSidebarKind(entry({ name: 'Bucket', kind: 'Construct (L2)' }))).toBe('construct');
    expect(packageSidebarKind(entry({ name: 'CfnBucket', kind: 'Construct (L1)' }))).toBe('cfn-resource');
    expect(packageSidebarKind(entry({ name: 'CfnBucket.PolicyProperty', kind: 'Struct' }))).toBe('cfn-property');
    expect(packageSidebarKind(entry({ name: 'BucketGrants', kind: 'Facade' }))).toBe('class');
    expect(packageSidebarKind(entry({ name: 'IResourceWithPolicy', kind: 'Trait' }))).toBe('interface');
  });

  test('builds module rows with overview and section ownership', () => {
    const modules = buildPackageSidebarModules([
      entry({ name: 'App', kind: 'Class', submodule: '', indexLink: moduleReadmeLink('aws-cdk-lib') }),
      entry({ name: 'Bucket', kind: 'Construct (L2)' }),
      entry({
        name: 'CfnOnly',
        kind: 'Construct (L1)',
        assemblyName: '@aws-cdk/aws-only-alpha',
        submodule: '',
        indexLink: moduleReadmeLink('@aws-cdk/aws-only-alpha'),
      }),
    ]);

    expect(modules.find((module) => module.fqn === 'aws-cdk-lib')).toMatchObject({
      assembly: 'aws-cdk-lib',
      service: false,
      overview: moduleReadmeLink('aws-cdk-lib'),
      sectionStems: ['aws-cdk-lib'],
    });
    expect(modules.find((module) => module.fqn === 'aws-cdk-lib.aws_s3')).toMatchObject({
      service: true,
      cloudFormationOnly: false,
      sectionStems: ['aws-cdk-lib.aws_s3'],
    });
    expect(modules.find((module) => module.fqn === '@aws-cdk/aws-only-alpha')).toMatchObject({
      service: true,
      cloudFormationOnly: true,
    });
    expect(isPackageServiceModule('aws-cdk-lib.alexa_ask')).toBe(true);
  });
});

describe('section modules and splitSidebarChunks', () => {
  // Each entry's type-list link is its own module's overview page, as docgen writes it, so every row of a section
  // belongs to a module the section lists (splitSidebarChunks fails the build otherwise).
  const moduleEntry = (overrides: Partial<SidebarEntry>): SidebarEntry => {
    const assembly = overrides.assemblyName ?? 'aws-cdk-lib';
    const submodule = overrides.submodule ?? 'aws_s3';
    const stem = assembly.replace('/', '_') + (submodule ? `.${submodule}` : '');
    return entry({ indexLink: `/v2/docs/${stem}-readme`, ...overrides });
  };
  const entries = [
    moduleEntry({ name: 'Bucket', kind: 'Construct (L2)', link: '/v2/docs/aws-cdk-lib.aws_s3.Bucket' }),
    moduleEntry({ name: 'IBucketRef', kind: 'Interface', submodule: 'interfaces.aws_s3', link: '/v2/docs/aws-cdk-lib.interfaces.aws_s3.IBucketRef' }),
    moduleEntry({ name: 'Topic', kind: 'Construct (L2)', submodule: 'aws_sns', link: '/v2/docs/aws-cdk-lib.aws_sns.Topic' }),
    moduleEntry({ name: 'App', kind: 'Class', submodule: '', link: '/v2/docs/aws-cdk-lib.App' }),
    moduleEntry({ name: 'Thing', kind: 'Class', assemblyName: '@aws-cdk/aws-amplify-alpha', submodule: '', link: '/v2/docs/@aws-cdk_aws-amplify-alpha.Thing' }),
  ];

  test('every section names the sorted page-id stems of its own entries, structural submodules included', () => {
    const sections = sidebarSections(entries);
    const byText = new Map(sections.map((s) => [s.text, s]));
    expect(byText.get('S3')!.modules).toEqual(['aws-cdk-lib.aws_s3', 'aws-cdk-lib.interfaces.aws_s3']);
    expect(byText.get('SNS')!.modules).toEqual(['aws-cdk-lib.aws_sns']);
    expect(byText.get('aws-cdk-lib')!.modules).toEqual(['aws-cdk-lib']);
    // A standalone package's root types group under an owner derived from its name; the stem is the flattened
    // document id, the same shape the page links carry.
    expect(byText.get('Amplify')!.modules).toEqual(['@aws-cdk_aws-amplify-alpha']);
    // Only section nodes carry it.
    expect(sections.every((s) => (s.items ?? []).every((i) => i.modules === undefined))).toBe(true);
  });

  test('the skeleton keeps every section minus its items and the chunks hold exactly those items', () => {
    const tree = buildServiceSidebar(entries);
    const packageModules = buildPackageSidebarModules(entries);
    const { skeleton, chunks } = splitSidebarChunks(tree, packageModules);
    expect(skeleton.map((r) => r.text)).toEqual(tree.map((r) => r.text));
    expect(skeleton[0].packageModules).toEqual(encodePackageSidebarModules(packageModules, skeleton));
    expect(skeleton.slice(1).every((root) => root.packageModules === undefined)).toBe(true);
    const skeletonSections = skeleton.flatMap((r) => r.items ?? []);
    const treeSections = tree.flatMap((r) => r.items ?? []);
    expect(skeletonSections.map((s) => s.text)).toEqual(treeSections.map((s) => s.text));
    expect(skeletonSections.every((s) => s.items === undefined && s.chunk !== undefined)).toBe(true);
    expect(chunks.map((c) => c.chunk)).toEqual(skeletonSections.map((s) => s.chunk));
    chunks.forEach((c, i) => expect(c.items).toEqual(treeSections[i].items));
    // Names come from the section text, lower-cased and URL-safe.
    expect(skeletonSections.find((s) => s.text === 'S3')!.chunk).toBe('s3');
    expect(skeletonSections.find((s) => s.text === 'Amplify')!.chunk).toBe('amplify');
  });

  test('every Services section carries its construct and type rows by filter fact; Framework sections carry none', () => {
    const tree = buildServiceSidebar([
      ...entries,
      // A second S3 resource with an L1 and an L2 plus supporting types, so the count spans resources and kind
      // groups and skips the overview rows.
      moduleEntry({ name: 'CfnBucket', kind: 'Construct (L1)', link: '/v2/docs/aws-cdk-lib.aws_s3.CfnBucket' }),
      moduleEntry({ name: 'BucketPolicy', kind: 'Construct (L2)', link: '/v2/docs/aws-cdk-lib.aws_s3.BucketPolicy' }),
      moduleEntry({ name: 'BucketProps', kind: 'Struct', link: '/v2/docs/aws-cdk-lib.aws_s3.BucketProps' }),
      moduleEntry({ name: 'BucketMixin', kind: 'Mixin', submodule: 'aws_s3.mixins', link: '/v2/docs/aws-cdk-lib.aws_s3.mixins.BucketMixin' }),
    ]);
    const { skeleton, chunks } = splitSidebarChunks(tree);
    const services = skeleton.find((r) => r.text === SERVICES_SECTION)!.items!;
    const framework = skeleton.find((r) => r.text === FRAMEWORK_SECTION)!.items!;
    const count = (text: string) => sumFactCounts(decodeFactCounts(services.find((s) => s.text === text)!.facts));
    // S3: the constructs `Bucket`, `CfnBucket` and `BucketPolicy` and the types `IBucketRef`, `BucketProps` and
    // `BucketMixin`.
    expect(count('S3')).toBe(6);
    expect(count('SNS')).toBe(1);
    expect(framework.every((s) => s.facts === undefined)).toBe(true);
    // The construct rows are the leaves outside kind groups (overview pages excluded) plus the leaves of a
    // `Constructs` kind group; the other three are type rows.
    const s3 = chunks.find((c) => c.chunk === 's3')!.items;
    expect(constructCount(s3)).toBe(3);
    expect(s3[0]).toEqual({ text: 'Overview', link: expect.any(String) });
  });

  test('every section carries the rows of each module id by filter fact, by the longest module id that prefixes a page', () => {
    const tree = buildServiceSidebar([
      ...entries,
      moduleEntry({ name: 'CfnBucket', kind: 'Construct (L1)', link: '/v2/docs/aws-cdk-lib.aws_s3.CfnBucket' }),
      moduleEntry({ name: 'BucketProps', kind: 'Struct', link: '/v2/docs/aws-cdk-lib.aws_s3.BucketProps' }),
    ]);
    const { skeleton } = splitSidebarChunks(tree);
    const sections = skeleton.flatMap((root) => root.items ?? []);
    const rows = (text: string) => {
      const section = sections.find((s) => s.text === text)!;
      return Object.fromEntries(
        section.modules!.map((id, i) => [id, sumFactCounts(decodeFactCounts(section.moduleFacts![i]))]),
      );
    };
    // The overview pages are not counted; the `interfaces` page goes to its own module, not to `aws-cdk-lib`.
    expect(rows('S3')).toEqual({ 'aws-cdk-lib.aws_s3': 3, 'aws-cdk-lib.interfaces.aws_s3': 1 });
    expect(rows('SNS')).toEqual({ 'aws-cdk-lib.aws_sns': 1 });
    expect(rows('aws-cdk-lib')).toEqual({ 'aws-cdk-lib': 1 });
    expect(rows('Amplify')).toEqual({ '@aws-cdk_aws-amplify-alpha': 1 });
  });

  test('a section holding rows of a module it does not list, or of no module, fails the build', () => {
    const row = (id: string): SidebarItem => ({ text: id, link: `/v2/docs/${id}`, kind: 'class' });
    const tree = (s3Items: SidebarItem[]): SidebarItem[] => [
      {
        text: 'Services',
        section: true,
        items: [
          { text: 'S3', modules: ['aws-cdk-lib.aws_s3'], items: s3Items },
          { text: 'SNS', modules: ['aws-cdk-lib.aws_sns'], items: [row('aws-cdk-lib.aws_sns.Topic')] },
        ],
      },
    ];
    expect(() => splitSidebarChunks(tree([row('aws-cdk-lib.aws_s3.Bucket')]))).not.toThrow();
    expect(() => splitSidebarChunks(tree([row('aws-cdk-lib.aws_s3.Bucket'), row('aws-cdk-lib.aws_sns.Topic2')]))).toThrow(
      /S3 holds rows of modules it does not list: aws-cdk-lib.aws_sns/,
    );
    expect(() => splitSidebarChunks(tree([row('aws-cdk-lib.aws_sqs.Queue')]))).toThrow(
      /S3 holds rows no module owns: \/v2\/docs\/aws-cdk-lib.aws_sqs.Queue/,
    );
    // Overview rows count too: one of a module another section lists, or of no module, fails the build.
    const overview = (id: string): SidebarItem => ({ text: 'Overview', link: `/v2/docs/${id}-readme` });
    expect(() => splitSidebarChunks(tree([overview('aws-cdk-lib.aws_s3'), row('aws-cdk-lib.aws_s3.Bucket')]))).not.toThrow();
    expect(() => splitSidebarChunks(tree([overview('aws-cdk-lib.aws_sns'), row('aws-cdk-lib.aws_s3.Bucket')]))).toThrow(
      /S3 holds rows of modules it does not list: aws-cdk-lib.aws_sns/,
    );
    expect(() => splitSidebarChunks(tree([overview('aws-cdk-lib.aws_sqs'), row('aws-cdk-lib.aws_s3.Bucket')]))).toThrow(
      /S3 holds rows no module owns/,
    );
  });

  test('a module id listed by two sections fails the build', () => {
    const tree: SidebarItem[] = [
      {
        text: 'Services',
        section: true,
        items: [
          { text: 'S3', modules: ['aws-cdk-lib.aws_s3'], items: [] },
          { text: 'S3 again', modules: ['aws-cdk-lib.aws_s3'], items: [] },
        ],
      },
    ];
    expect(() => splitSidebarChunks(tree)).toThrow(/module ids listed by more than one section: aws-cdk-lib.aws_s3/);
  });

  test('colliding chunk names are made unique in tree order', () => {
    const tree: SidebarItem[] = [
      { text: 'Framework', section: true, items: [{ text: 'X Y', items: [{ text: 'a' }] }] },
      { text: 'Services', section: true, items: [{ text: 'x_y', items: [{ text: 'b' }] }, { text: 'x-y', items: [] }] },
    ];
    const { chunks } = splitSidebarChunks(tree);
    expect(chunks.map((c) => c.chunk)).toEqual(['x_y', 'x_y-2', 'x-y']);
    expect(chunks[2].items).toEqual([]);
  });
});

describe('curated Framework top level', () => {
  const fw = (assemblyName: string, submodule: string, name = 'Thing') =>
    entry({
      name,
      kind: 'Class',
      assemblyName,
      submodule,
      link: `/api/${assemblyName}/${submodule || 'root'}/${name.toLowerCase()}`,
      indexLink: `/api/modules/${assemblyName}/${submodule}`,
    });
  // The Framework modules the full build documents, plus one service so Services is present too.
  const fixture = () =>
    buildServiceSidebar([
      fw('aws-cdk-lib', '', 'Stack'),
      fw('aws-cdk-lib', 'assertions', 'Template'),
      fw('aws-cdk-lib', 'cloud_assembly_schema', 'Manifest'),
      fw('aws-cdk-lib', 'cloudformation_include', 'CfnInclude'),
      fw('aws-cdk-lib', 'custom_resources', 'AwsCustomResource'),
      fw('aws-cdk-lib', 'cx_api', 'CloudAssembly'),
      fw('aws-cdk-lib', 'pipelines', 'CodePipeline'),
      fw('aws-cdk-lib', 'region_info', 'RegionInfo'),
      fw('aws-cdk-lib', 'triggers', 'Trigger'),
      fw('constructs', '', 'Construct'),
      fw('@aws-cdk/integ-tests-alpha', '', 'IntegTest'),
      fw('@aws-cdk/app-staging-synthesizer-alpha', '', 'AppStagingSynthesizer'),
      entry({ submodule: 'aws_sqs', indexLink: '/api/modules/aws-cdk-lib/aws-sqs' }),
    ]);

  test('the top level is exactly the allow list, in order, with friendly labels', () => {
    const framework = fixture()[0];
    expect(framework.text).toBe(FRAMEWORK_SECTION);
    expect(framework.items!.map((s) => s.label ?? s.text)).toEqual([
      'aws-cdk-lib',
      'Custom Resources',
      'Testing',
      'Triggers',
      'constructs',
    ]);
  });

  test('promoted entries keep the module name as identity and link to the real module page', () => {
    const top = new Map(fixture()[0].items!.map((s) => [s.label ?? s.text, s]));
    for (const [label, module, overview] of [
      ['Custom Resources', 'aws-cdk-lib.custom_resources', '/api/modules/aws-cdk-lib/custom_resources'],
      ['Testing', 'aws-cdk-lib.assertions', '/api/modules/aws-cdk-lib/assertions'],
      ['Triggers', 'aws-cdk-lib.triggers', '/api/modules/aws-cdk-lib/triggers'],
    ] as const) {
      const section = top.get(label)!;
      expect(section.text).toBe(module);
      expect(section.label).toBe(label);
      expect(section.items![0]).toEqual({ text: 'Overview', link: overview });
    }
    // Unpromoted entries carry no label.
    expect(top.get('aws-cdk-lib')!.label).toBeUndefined();
    expect(top.get('constructs')!.label).toBeUndefined();
  });

  test('unlisted submodules and @aws-cdk framework packages nest under aws-cdk-lib', () => {
    const lib = fixture()[0].items!.find((s) => s.text === 'aws-cdk-lib')!;
    const nested = lib.items!.filter((i) => i.items && !i.kindGroup).map((i) => i.text);
    expect(nested).toEqual([
      'aws-cdk-lib.cloud_assembly_schema',
      'aws-cdk-lib.cloudformation_include',
      'aws-cdk-lib.cx_api',
      'aws-cdk-lib.pipelines',
      'aws-cdk-lib.region_info',
      '@aws-cdk/app-staging-synthesizer-alpha',
      '@aws-cdk/integ-tests-alpha',
    ]);
    // Each nested module keeps its own Overview link and types, so nothing leaves the nav.
    const pipelines = lib.items!.find((i) => i.text === 'aws-cdk-lib.pipelines')!;
    expect(pipelines.collapsed).toBe(true);
    expect(pipelines.items![0]).toEqual({ text: 'Overview', link: '/api/modules/aws-cdk-lib/pipelines' });
    // Core's own kind groups still come before the nested modules.
    expect(lib.items![0].text).toBe('Overview');
    expect(lib.items!.findIndex((i) => i.kindGroup)).toBeLessThan(
      lib.items!.findIndex((i) => i.text === 'aws-cdk-lib.cloud_assembly_schema'),
    );
  });

  test('the parent section owns the page stems of its nested modules', () => {
    const lib = fixture()[0].items!.find((s) => s.text === 'aws-cdk-lib')!;
    expect(lib.modules).toEqual(
      expect.arrayContaining(['aws-cdk-lib', 'aws-cdk-lib.pipelines', '@aws-cdk_integ-tests-alpha']),
    );
    expect(lib.modules).not.toContain('aws-cdk-lib.assertions');
  });

  test('no type page is dropped or duplicated by the nesting', () => {
    const leaves: string[] = [];
    const walk = (items: readonly SidebarItem[]) => {
      for (const item of items) {
        if (item.link && !item.items && item.text !== 'Overview') leaves.push(item.link);
        if (item.items) walk(item.items);
      }
    };
    walk(fixture());
    expect(new Set(leaves).size).toBe(leaves.length);
    expect(leaves).toHaveLength(13);
  });

  test('a listed module the build does not document is skipped', () => {
    const sidebar = buildServiceSidebar([fw('aws-cdk-lib', '', 'Stack'), fw('constructs', '', 'Construct')]);
    expect(sidebar[0].items!.map((s) => s.label ?? s.text)).toEqual(['aws-cdk-lib', 'constructs']);
  });
});

describe('packages whose submodule overviews are all omitted', () => {
  // A synthetic mixin submodule gets no overview page, so docgen points its types' index link at the package root
  // overview instead. That link names the package, not the service, so it is no service's Overview.
  const MIXINS = '@aws-cdk/cfn-property-mixins';
  const mixinRoot = moduleReadmeLink(MIXINS);
  const mixin = (submodule: string, name: string) =>
    entry({
      name,
      kind: 'Mixin',
      assemblyName: MIXINS,
      submodule,
      link: `/v2/docs/@aws-cdk_cfn-property-mixins.${submodule}.${name}`,
      indexLink: mixinRoot,
    });
  const lib = (submodule: string, name: string, kind = 'Construct (L1)') =>
    entry({
      name,
      kind,
      assemblyName: 'aws-cdk-lib',
      submodule,
      link: `/v2/docs/aws-cdk-lib.${submodule}.${name}`,
      indexLink: moduleReadmeLink('aws-cdk-lib', submodule),
    });
  const fixture = (extra: SidebarEntry[] = []) =>
    buildServiceSidebar([
      lib('', 'Stack', 'Class'),
      lib('aws_dlm', 'CfnLifecyclePolicy'),
      mixin('aws_dlm', 'CfnLifecyclePolicyPropsMixin'),
      lib('aws_devopsguru', 'CfnNotificationChannel'),
      mixin('aws_devopsguru', 'CfnNotificationChannelPropsMixin'),
      ...extra,
    ]);
  const section = (tree: SidebarItem[], top: string, text: string): SidebarItem | undefined => {
    const find = (items: readonly SidebarItem[]): SidebarItem | undefined => {
      for (const item of items) {
        if (item.text === text && item.items) return item;
        const nested = item.items ? find(item.items) : undefined;
        if (nested) return nested;
      }
      return undefined;
    };
    return find(tree.find((t) => t.text === top)?.items ?? []);
  };
  const leaves = (items: readonly SidebarItem[]): SidebarItem[] =>
    items.flatMap((item) => (item.items ? leaves(item.items) : item.link ? [item] : []));

  test('a service section lists only its own Overview, not the package root', () => {
    const dlm = section(fixture(), SERVICES_SECTION, 'DLM')!;
    const readmes = dlm.items!.filter((i) => i.link?.endsWith('-readme'));
    expect(readmes).toEqual([{ text: 'Overview', link: moduleReadmeLink('aws-cdk-lib', 'aws_dlm') }]);
  });

  test('the service keeps its mixin types where they were', () => {
    const dlm = section(fixture(), SERVICES_SECTION, 'DLM')!;
    expect(leaves(dlm.items!).map((l) => l.text)).toContain('CfnLifecyclePolicyPropsMixin');
  });

  test('the package gets one Framework entry whose Overview is the package readme', () => {
    const pkg = section(fixture(), FRAMEWORK_SECTION, MIXINS)!;
    expect(pkg).toBeDefined();
    expect(pkg.items).toEqual([{ text: 'Overview', link: mixinRoot }]);
    // Nested under aws-cdk-lib like every other unlisted @aws-cdk/* package, and the readme page maps to the chunk
    // that now shows it.
    const top = fixture()[0].items!;
    expect(top.map((s) => s.text)).not.toContain(MIXINS);
    expect(top.find((s) => s.text === 'aws-cdk-lib')!.modules).toContain('@aws-cdk_cfn-property-mixins');
  });

  test('no two entries in the tree link to the same page', () => {
    const links = leaves(fixture()).map((l) => l.link);
    expect(links.length).toBeGreaterThan(0);
    expect(new Set(links).size).toBe(links.length);
  });

  test('a package with root types keeps its single root Overview, added once', () => {
    const generic = entry({
      name: 'PropertyMergeStrategy',
      kind: 'Class',
      assemblyName: MIXINS,
      submodule: '',
      link: '/v2/docs/@aws-cdk_cfn-property-mixins.PropertyMergeStrategy',
      indexLink: mixinRoot,
    });
    const pkg = section(fixture([generic]), FRAMEWORK_SECTION, MIXINS)!;
    expect(pkg.items!.filter((i) => i.link === mixinRoot)).toEqual([{ text: 'Overview', link: mixinRoot }]);
    expect(leaves(pkg.items!).map((l) => l.text)).toContain('PropertyMergeStrategy');
  });

  test('a submodule with an overview page of its own keeps its Overview entry', () => {
    const own = entry({
      name: 'FancyBucket',
      kind: 'Construct (L3)',
      assemblyName: MIXINS,
      submodule: 'aws_s3',
      link: '/v2/docs/@aws-cdk_cfn-property-mixins.aws_s3.FancyBucket',
      indexLink: moduleReadmeLink(MIXINS, 'aws_s3'),
    });
    const s3 = section(fixture([lib('aws_s3', 'CfnBucket'), own]), SERVICES_SECTION, 'S3')!;
    // Both readmes lead the section, ahead of the resource groups.
    expect(s3.items!.filter((i) => !i.items).map((i) => [i.text, i.link])).toEqual([
      ['Overview', moduleReadmeLink('aws-cdk-lib', 'aws_s3')],
      [`${MIXINS}/aws_s3`, moduleReadmeLink(MIXINS, 'aws_s3')],
    ]);
  });
});

describe('overview pages and moduleOverviews', () => {
  // The overview pages docgen wrote, by page-id stem. A structural module (`interfaces.*`, `*.mixins`) with a README
  // has a page that no section lists as a row, and so does a package whose types all sit in its submodules or that
  // has no type at all.
  const page = (stem: string): [string, string] => [stem, `/v2/docs/${stem}-readme`];
  const typeOf = (assemblyName: string, submodule: string, name: string, kind = 'Class', index?: string): SidebarEntry => {
    const stem = assemblyName.replace('/', '_') + (submodule ? `.${submodule}` : '');
    return entry({ name, kind, assemblyName, submodule, link: `/v2/docs/${stem}.${name}`, indexLink: index ?? `/v2/docs/${stem}-readme` });
  };
  const entries = [
    typeOf('aws-cdk-lib', 'aws_s3', 'Bucket', 'Construct (L2)'),
    typeOf('aws-cdk-lib', 'interfaces.aws_s3', 'IBucketRef', 'Interface'),
    // A generated events module has no overview page: its types index the package root.
    typeOf('aws-cdk-lib', 'aws_s3.events', 'ObjectCreated', 'Class', moduleReadmeLink('aws-cdk-lib')),
    typeOf('@aws-cdk/mixins-preview', 'aws_s3.mixins', 'EncryptionMixin', 'Class'),
    typeOf('aws-cdk-lib', '', 'App'),
    typeOf('constructs', '', 'Construct', 'Construct (L2)'),
  ];
  const overviewPages = new Map([
    page('aws-cdk-lib'),
    page('aws-cdk-lib.aws_s3'),
    page('aws-cdk-lib.interfaces.aws_s3'),
    page('@aws-cdk_mixins-preview'),
    page('@aws-cdk_mixins-preview.aws_s3.mixins'),
    page('@aws-cdk_metrics-facade-alpha'),
    page('constructs'),
  ]);
  const sectionsOf = (tree: readonly SidebarItem[]): SidebarItem[] => tree.flatMap((top) => top.items ?? []);
  const flagsOf = (skeleton: readonly SidebarItem[]): Record<string, string> =>
    Object.fromEntries(
      sectionsOf(skeleton).flatMap((section) => (section.modules ?? []).map((id, index) => [id, section.moduleOverviews?.[index]])),
    );

  test('a module with an overview page and no section of its own is listed by the aws-cdk-lib section', () => {
    const before = sectionsOf(buildServiceSidebar(entries));
    const after = sectionsOf(buildServiceSidebar(entries, [], overviewPages));
    const lib = after.find((section) => section.text === 'aws-cdk-lib')!;
    expect(lib.modules).toEqual(['@aws-cdk_metrics-facade-alpha', '@aws-cdk_mixins-preview', 'aws-cdk-lib']);
    // Overview pages change no section's rows, and only the aws-cdk-lib section's `modules`: Services and
    // Framework show the lists they show without them.
    expect(after.map((section) => section.text)).toEqual(before.map((section) => section.text));
    for (const [index, section] of after.entries()) {
      expect(section.items).toEqual(before[index].items);
      if (section.text !== 'aws-cdk-lib') expect(section.modules).toEqual(before[index].modules);
    }
    // A structural module is already listed by the section that owns its types.
    expect(after.find((section) => section.text === 'S3')!.modules).toEqual([
      '@aws-cdk_mixins-preview.aws_s3.mixins',
      'aws-cdk-lib.aws_s3',
      'aws-cdk-lib.aws_s3.events',
      'aws-cdk-lib.interfaces.aws_s3',
    ]);
  });

  test('the skeleton flags each module whose overview page is not a row of its chunk', () => {
    const { skeleton } = splitSidebarChunks(buildServiceSidebar(entries, [], overviewPages), [], overviewPages);
    for (const section of sectionsOf(skeleton)) {
      expect(section.moduleOverviews).toHaveLength(section.modules!.length);
      expect(section.moduleOverviews).toMatch(/^[01]*$/);
    }
    expect(flagsOf(skeleton)).toEqual({
      // The page is a row of the chunk already.
      'aws-cdk-lib': '0',
      'aws-cdk-lib.aws_s3': '0',
      'constructs': '0',
      // The page exists and no section lists it as a row.
      'aws-cdk-lib.interfaces.aws_s3': '1',
      '@aws-cdk_mixins-preview.aws_s3.mixins': '1',
      '@aws-cdk_mixins-preview': '1',
      '@aws-cdk_metrics-facade-alpha': '1',
      // No overview page was written for the module.
      'aws-cdk-lib.aws_s3.events': '0',
    });
  });

  test('a module added for its overview page owns no row and no count', () => {
    const { skeleton, chunks } = splitSidebarChunks(buildServiceSidebar(entries, [], overviewPages), [], overviewPages);
    const lib = sectionsOf(skeleton).find((section) => section.text === 'aws-cdk-lib')!;
    const facts = Object.fromEntries(lib.modules!.map((id, index) => [id, lib.moduleFacts![index]]));
    expect(sumFactCounts(decodeFactCounts(facts['@aws-cdk_metrics-facade-alpha']))).toBe(0);
    expect(sumFactCounts(decodeFactCounts(facts['@aws-cdk_mixins-preview']))).toBe(0);
    expect(sumFactCounts(decodeFactCounts(facts['aws-cdk-lib']))).toBe(1);
    const rows = JSON.stringify(chunks.find((chunk) => chunk.chunk === lib.chunk)!.items);
    expect(rows).not.toContain('metrics-facade');
    expect(rows).not.toContain('mixins-preview');
  });

  test('without the overview pages the skeleton carries no flags', () => {
    const { skeleton } = splitSidebarChunks(buildServiceSidebar(entries));
    expect(sectionsOf(skeleton).every((section) => section.moduleOverviews === undefined)).toBe(true);
  });

  test('the build fails when a flagged module has no page under the id it is listed by', () => {
    const moved = new Map([...overviewPages, ['aws-cdk-lib.interfaces.aws_s3', '/v2/docs/aws-cdk-lib.elsewhere-readme'] as const]);
    expect(() => splitSidebarChunks(buildServiceSidebar(entries, [], moved), [], moved)).toThrow(
      /overview page of aws-cdk-lib\.interfaces\.aws_s3 is not .*aws-cdk-lib\.interfaces\.aws_s3-readme/,
    );
  });

  test('the build fails when an overview page is listed by no section', () => {
    expect(() => splitSidebarChunks(buildServiceSidebar(entries), [], overviewPages)).toThrow(
      /overview pages no section lists: @aws-cdk_metrics-facade-alpha, @aws-cdk_mixins-preview/,
    );
  });

  test('a build that documents no type still lists its overview page, under one Framework section', () => {
    const facade = new Map([page('@aws-cdk_metrics-facade-alpha')]);
    const tree = buildServiceSidebar([], [], facade);
    expect(tree).toEqual([
      {
        text: FRAMEWORK_SECTION,
        section: true,
        collapsed: false,
        items: [{ text: 'aws-cdk-lib', collapsed: true, modules: ['@aws-cdk_metrics-facade-alpha'], items: [] }],
      },
    ]);
    const { skeleton, chunks } = splitSidebarChunks(tree, [], facade);
    expect(flagsOf(skeleton)).toEqual({ '@aws-cdk_metrics-facade-alpha': '1' });
    expect(chunks).toHaveLength(1);
    expect(chunks[0].items).toEqual([]);
  });

  test('without an aws-cdk-lib section, the first section lists a module that has only an overview page', () => {
    const pages = new Map([page('constructs'), page('@aws-cdk_metrics-facade-alpha')]);
    const tree = buildServiceSidebar([typeOf('constructs', '', 'Construct', 'Construct (L2)')], [], pages);
    const sections = sectionsOf(tree);
    expect(sections.map((section) => section.text)).toEqual(['constructs']);
    expect(sections[0].modules).toEqual(['@aws-cdk_metrics-facade-alpha', 'constructs']);
    const { skeleton } = splitSidebarChunks(tree, [], pages);
    expect(flagsOf(skeleton)).toEqual({ '@aws-cdk_metrics-facade-alpha': '1', 'constructs': '0' });
  });
});
