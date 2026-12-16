/**
 * Service-oriented sidebar generation.
 *
 * Groups every documented type by AWS service, then by resource (Bucket, Queue, Function, ...), then by kind
 * (Constructs / Mixins / Facades / Traits / Others), regardless of which npm package the type ships in.
 * Core/foundational types (the `constructs` package, the `core` module, and `assets`) get a dedicated flat
 * top-level section.
 */

import { ConstructLevel, RESOURCE_BASE_FQN } from './constructs.js';
import { FRAMEWORK_NAV, FrameworkNav } from './framework-nav.js';
import { DEFAULT_LANGUAGE, Language, translateTypeName } from './languages.js';
import { assemblyDocId, moduleReadmeLink } from './links.js';
import { byLevelThenName } from './ordering.js';
import {
  constructFactCounts,
  encodeFactCounts,
  GENERAL_GROUP,
  isHelperRow,
  moduleFactCounts,
  RowStability,
  rowOwners,
  rowPageId,
} from '../sidebar-rows.js';
import { API_DOCS_ROOT } from '../site-routes.js';

export interface SidebarItem {
  readonly text: string;
  /**
   * Canonical display label when it should differ from `text`: nested type names keep their owner-qualified `text`
   * (`CfnBucket.PolicyProperty`) as the node's stable identity — group keys, filter matching and sorting use it —
   * while the sidebar DISPLAYS only the last FQN segment (`PolicyProperty`). Absent when text and display coincide.
   */
  readonly label?: string;
  readonly link?: string;
  readonly collapsed?: boolean;
  /**
   * Per-language display labels: the active language's label replaces the displayed label (`label` when present,
   * else `text`) for DISPLAY only — links, anchors and group keys stay canonical. Only languages whose label
   * differs from the displayed label appear; the field is absent on a single-language build.
   */
  readonly labels?: Readonly<Partial<Record<Language, string>>>;
  /**
   * Marks a fixed structural header: the node renders as a non-collapsible section heading with its children always
   * visible, instead of a fold-out group. Only the top-level Framework / Services nodes carry it.
   */
  readonly section?: boolean;
  /**
   * Marks a KIND group (Constructs / Mixins / Facades / Traits / Others), so the theme can de-emphasize it without
   * guessing from tree depth. A depth-keyed rule breaks once a section with at most one resource drops its resource
   * wrapper: its kind groups sit a level higher, so the same `Others` heading would render two ways depending on how
   * many resources its section has.
   */
  readonly kindGroup?: boolean;
  /**
   * Construct level of a leaf: the tree renders it as a compact L1/L2/L3 tag before the name so a reader tells a
   * `CfnBucket` from a `Bucket` without reading the name. Its OWN field rather than part of `text`/`label`, which are
   * identity: folding "L2" into the label would make `Bucket` match a filter for `l2` and change group keys. Absent
   * on groups and on everything that is not a leveled construct.
   */
  readonly level?: ConstructLevel;
  /** A type leaf's jsii stability when it is `experimental` or `deprecated`; absent when stable. */
  readonly stability?: RowStability;
  /** An L1 leaf whose CloudFormation resource also has an L2 construct in the same section. */
  readonly covered?: boolean;
  /** A helper type: a struct, interface, enum or property type in an `Others` kind group (`isHelperRow`). */
  readonly helper?: boolean;
  /** The CloudFormation resource a construct leaf represents (`SidebarEntry.represents`). */
  readonly resource?: string;
  /** Owning jsii module FQN for a type leaf. */
  readonly module?: string;
  /** Stable package-view kind for a type leaf. */
  readonly kind?: PackageSidebarKind;
  /** Compact module metadata used to regroup existing leaves by package. Present on the served skeleton root only. */
  readonly packageModules?: PackageSidebarModuleData;
  /** Chunk files needed to materialize a package-view entry. */
  readonly chunks?: readonly string[];
  /**
   * Name of the file holding every chunk's items, keyed by chunk file name.
   * Present on the first root of the served skeleton only.
   */
  readonly allChunks?: string;
  /** Page-id stems (`<docId>[.<submodule>]`) whose type and overview pages live under this section. Sections only. */
  readonly modules?: readonly string[];
  /**
   * In the served skeleton, one entry per entry of `modules`, in the same order: the construct and type rows that
   * module owns, counted per filter fact (`moduleFactCounts` and `encodeFactCounts` in `src/sidebar-rows.ts`), so
   * the Explorer's Packages view shows every package and module count, under any filter settings, without loading
   * a chunk. Sections only.
   */
  readonly moduleFacts?: readonly string[];
  /**
   * In the served skeleton, one character per entry of `modules`, in the same order: `1` when the module has an
   * overview page that is not a row of this section's chunk, so the Explorer's Packages view adds the Overview row
   * itself; `0` when the page is a row of the chunk or the module has no overview page. Sections only.
   */
  readonly moduleOverviews?: string;

  /** In the served skeleton, the chunk file (`api-sidebar/chunks/<chunk>`) holding this section's `items`. */
  readonly chunk?: string;
  /**
   * In the served skeleton, the construct rows of a Services section counted per filter fact
   * (`constructFactCounts` and `encodeFactCounts` in `src/sidebar-rows.ts`), so the Explorer's Services view shows
   * the count on a closed row, under any filter settings, without loading the chunk. Services sections only.
   */
  readonly facts?: string;
  readonly items?: SidebarItem[];
}

type PackageSidebarKind =
  | 'construct'
  | 'mixin'
  | 'class'
  | 'struct'
  | 'interface'
  | 'enum'
  | 'cfn-resource'
  | 'cfn-property';

type PackageSidebarModuleData = readonly [
  flags: string,
  scopedAssemblies: readonly string[],
  extras?: readonly (readonly [fqn: string, flags: number])[],
];

/** One documented jsii module, expanded from the compact served skeleton row. */
interface PackageSidebarModule {
  readonly fqn: string;
  readonly assembly: string;
  readonly service: boolean;
  readonly cloudFormationOnly: boolean;
  readonly overview?: string;
  readonly sectionStems: readonly string[];
}

/** One documented type, as input to sidebar generation. */
export interface SidebarEntry {
  readonly name: string;
  readonly kind: string;
  /** Site-absolute link to a dedicated page, if one exists. */
  readonly link?: string;
  readonly assemblyName: string;
  /** jsii submodule name ('' = module root). */
  readonly submodule: string;
  /** Link to the type list page of the entry's (sub)module. */
  readonly indexLink: string;
  /**
   * Per-language display names of the entry's owning module, as the reader knows it in each language
   * (`aws-cdk-lib/aws_sqs` in TypeScript, `aws_cdk.aws_sqs` in Python). Computed by the caller, which holds the jsii
   * assembly targets; see {@link sidebarModuleLabels}.
   */
  readonly moduleLabels?: Readonly<Partial<Record<Language, string>>>;
  /**
   * Construct level, supplied by the caller from the same {@link constructLevel} determination that badges the
   * type's page — this module never classifies constructs itself. Absent for interfaces, structs, enums, mixins,
   * facades and traits.
   */
  readonly level?: ConstructLevel;
  /**
   * CloudFormation resource type backing a construct (`AWS::EC2::VPC`), supplied by the caller from the same
   * {@link cfnMetadata} resolution that fills the type page's metadata row — this module never derives it from a
   * name. Constructs sharing a resource type group together whatever they are called; constructs without one fall
   * back to name-stem grouping. Absent for every non-construct.
   */
  readonly resourceType?: string;
  /**
   * The CloudFormation resource the construct represents, for the Explorer's Services view to fold it under: an L1's
   * or L2's resource type, or the one resource all concrete subclasses of an abstract base represent. Written on the
   * leaf as `resource`; the generated tree does not group by it. Absent for every other row.
   */
  readonly represents?: string;
  /**
   * The owning assembly's jsii stability is `experimental` — the `@aws-cdk/*-alpha` modules. Read from the assembly
   * by the caller, never inferred from the package name. Absent for stable assemblies.
   */
  readonly experimental?: boolean;
  /**
   * The type's jsii stability when it is `experimental` or `deprecated` (its own, else its package's: the value the
   * type page's header chip reads). Absent for a stable type.
   */
  readonly stability?: RowStability;
  /** Set by the section builder on an L1 construct whose resource has an L2 in the same section. */
  readonly covered?: boolean;
}

/**
 * Core grouping key for the symbol index's service label. Not a sidebar heading: the Core group's sidebar heading
 * is the package-qualified `aws-cdk-lib` (see {@link frameworkSectionName}).
 */
export const CORE_SECTION = 'Core';

/**
 * Dedicated Framework section for the `constructs` package: the programming model's base library is surfaced as its
 * own section instead of among the aws-cdk-lib core types. Also the symbol index's service label for those types;
 * the sidebar heading is derived from the assembly name, which is `constructs` anyway.
 */
export const CONSTRUCTS_SECTION = 'constructs';

/** Top-level nav grouping for CDK core / framework modules. */
export const FRAMEWORK_SECTION = 'Framework';

/** Top-level nav grouping for AWS service modules. */
export const SERVICES_SECTION = 'Services';

/** Assemblies surfaced as the dedicated `constructs` section. */
const CONSTRUCTS_ASSEMBLIES = new Set(['constructs']);
const CORE_SUBMODULES = new Set(['', 'core', 'assets']);

/**
 * The Lambda-layer asset packages (`lambda_layer_awscli`, `lambda_layer_node_proxy_agent`) are Lambda building
 * blocks, not CDK framework features — they belong under the Lambda service.
 */
const LAMBDA_LAYER_PREFIX = 'lambda_layer_';

/**
 * The two EKS modules, each a Services section of its own, with the newer module checked first because its owner
 * also starts with `aws_eks_`. A submodule or package owned by either follows it into its section.
 */
const EKS_SECTIONS: ReadonlyArray<readonly [string, string]> = [
  ['aws_eks_v2', 'EKS V2'],
  ['aws_eks', 'EKS (legacy)'],
];

/**
 * Curated service display names: AWS brands with internal capitalization ("DynamoDB", "ElastiCache"), multi-word
 * names collapsed into one submodule token ("Amazon MQ", "Global Accelerator"), and renamed services ("Data
 * Firehose", "Cloud Map"). Keyed by the first `_`-token after the `aws_` prefix; tokens absent here fall back to
 * the acronym/title-case heuristic.
 */
const SERVICE_NAMES: Record<string, string> = {
  accessanalyzer: 'Access Analyzer',
  accountaccess: 'Account Access Manager',
  acmpca: 'ACM PCA',
  agentregistry: 'Agent Registry',
  aiops: 'AIOps',
  amazonmq: 'Amazon MQ',
  amplifyuibuilder: 'Amplify UI Builder',
  apigateway: 'API Gateway',
  apigatewayv2: 'API Gateway V2',
  appconfig: 'AppConfig',
  appfabric: 'AppFabric',
  appflow: 'AppFlow',
  appintegrations: 'AppIntegrations',
  applicationautoscaling: 'Application Auto Scaling',
  applicationinsights: 'Application Insights',
  applicationsignals: 'Application Signals',
  appmesh: 'App Mesh',
  apprunner: 'App Runner',
  appstream: 'WorkSpaces Applications',
  appsync: 'AppSync',
  apptest: 'AppTest',
  arcregionswitch: 'ARC Region Switch',
  arczonalshift: 'ARC Zonal Shift',
  auditmanager: 'Audit Manager',
  autoscaling: 'Auto Scaling',
  autoscalingplans: 'Auto Scaling Plans',
  awsexternalanthropic: 'External Anthropic',
  b2bi: 'B2BI',
  backupgateway: 'Backup Gateway',
  backupsearch: 'Backup Search',
  bcmdataexports: 'BCM Data Exports',
  bcmpricingcalculator: 'BCM Pricing Calculator',
  bedrockagentcore: 'Bedrock AgentCore',
  bedrockmantle: 'Bedrock Mantle',
  billingconductor: 'Billing Conductor',
  cassandra: 'Keyspaces',
  ce: 'Cost Explorer',
  certificatemanager: 'Certificate Manager',
  cleanrooms: 'Clean Rooms',
  cleanroomsml: 'Clean Rooms ML',
  cloudformation: 'CloudFormation',
  cloudfront: 'CloudFront',
  cloudhsm: 'CloudHSM',
  cloudtrail: 'CloudTrail',
  cloudwatch: 'CloudWatch',
  codeartifact: 'CodeArtifact',
  codebuild: 'CodeBuild',
  codecommit: 'CodeCommit',
  codeconnections: 'CodeConnections',
  codedeploy: 'CodeDeploy',
  codeguruprofiler: 'CodeGuru Profiler',
  codegurureviewer: 'CodeGuru Reviewer',
  codepipeline: 'CodePipeline',
  codestar: 'CodeStar',
  codestarconnections: 'CodeStar Connections',
  codestarnotifications: 'CodeStar Notifications',
  cognitosync: 'Cognito Sync',
  computeoptimizer: 'Compute Optimizer',
  connectcampaigns: 'Connect Campaigns',
  connectcampaignsv2: 'Connect Campaigns V2',
  controlcatalog: 'Control Catalog',
  controltower: 'Control Tower',
  customerprofiles: 'Customer Profiles',
  databrew: 'DataBrew',
  dataexchange: 'Data Exchange',
  datapipeline: 'Data Pipeline',
  datasync: 'DataSync',
  datazone: 'DataZone',
  devicefarm: 'Device Farm',
  devopsagent: 'DevOps Agent',
  devopsguru: 'DevOps Guru',
  directconnect: 'Direct Connect',
  directoryservice: 'Directory Service',
  docdb: 'DocDB',
  docdbelastic: 'DocDB Elastic',
  dsql: 'DSQL',
  dynamodb: 'DynamoDB',
  elasticache: 'ElastiCache',
  elasticbeanstalk: 'Elastic Beanstalk',
  elasticloadbalancing: 'Elastic Load Balancing',
  elasticloadbalancingv2: 'Elastic Load Balancing V2',
  elementalinference: 'Elemental Inference',
  emrcontainers: 'EMR Containers',
  emrserverless: 'EMR Serverless',
  entityresolution: 'Entity Resolution',
  eventschemas: 'EventSchemas',
  eventsv2: 'Events V2',
  finspace: 'FinSpace',
  frauddetector: 'Fraud Detector',
  fsx: 'FSx',
  gamelift: 'GameLift Servers',
  gameliftstreams: 'GameLift Streams',
  globalaccelerator: 'Global Accelerator',
  greengrassv2: 'Greengrass V2',
  groundstation: 'Ground Station',
  guardduty: 'GuardDuty',
  healthagent: 'Health Agent',
  healthimaging: 'HealthImaging',
  healthlake: 'HealthLake',
  identitystore: 'Identity Store',
  imagebuilder: 'Image Builder',
  inspectorv2: 'Inspector V2',
  internetmonitor: 'Internet Monitor',
  iot: 'IoT',
  iotanalytics: 'IoT Analytics',
  iotcoredeviceadvisor: 'IoT Core Device Advisor',
  iotevents: 'IoT Events',
  iotfleethub: 'IoT FleetHub',
  iotfleetwise: 'IoT FleetWise',
  iotsecuretunneling: 'IoT Secure Tunneling',
  iotsitewise: 'IoT SiteWise',
  iotthingsgraph: 'IoT Things Graph',
  iottwinmaker: 'IoT TwinMaker',
  iotwireless: 'IoT Wireless',
  ivschat: 'IVS Chat',
  kafkaconnect: 'Kafka Connect',
  kendraranking: 'Kendra Ranking',
  kinesisanalytics: 'Managed Service for Apache Flink',
  kinesisanalyticsv2: 'Managed Service for Apache Flink V2',
  kinesisfirehose: 'Data Firehose',
  kinesisvideo: 'Kinesis Video',
  lakeformation: 'Lake Formation',
  launchwizard: 'Launch Wizard',
  lex: 'Lex',
  licensemanager: 'License Manager',
  licensemanagerlinuxsubscriptions: 'License Manager Linux Subscriptions',
  lookoutequipment: 'Lookout for Equipment',
  lookoutmetrics: 'Lookout for Metrics',
  lookoutvision: 'Lookout for Vision',
  managedblockchain: 'Managed Blockchain',
  mediaconnect: 'MediaConnect',
  mediaconvert: 'MediaConvert',
  medialive: 'MediaLive',
  mediapackage: 'MediaPackage',
  mediapackagev2: 'MediaPackage V2',
  mediastore: 'MediaStore',
  mediatailor: 'MediaTailor',
  memorydb: 'MemoryDB',
  mwaa: 'MWAA',
  mwaaserverless: 'MWAA Serverless',
  neptunegraph: 'Neptune Analytics',
  networkfirewall: 'Network Firewall',
  networkflowmonitor: 'Network Flow Monitor',
  networkmanager: 'Network Manager',
  networkmonitor: 'Network Monitor',
  networksecuritymanager: 'Network Security Manager',
  nimblestudio: 'Nimble Studio',
  notificationscontacts: 'Notifications Contacts',
  novaact: 'Nova Act',
  observabilityadmin: 'Observability Admin',
  omics: 'HealthOmics',
  opensearch: 'OpenSearch',
  opensearchserverless: 'OpenSearch Serverless',
  opensearchservice: 'OpenSearch Service',
  opsworks: 'OpsWorks',
  opsworkscm: 'OpsWorks CM',
  osis: 'OpenSearch Ingestion',
  paymentcryptography: 'Payment Cryptography',
  pcaconnectorad: 'PCA Connector AD',
  pcaconnectorscep: 'PCA Connector SCEP',
  pinpointemail: 'Pinpoint Email',
  pricingplanmanager: 'Pricing Plan Manager',
  qbusiness: 'Q Business',
  qldb: 'QLDB',
  quicksight: 'QuickSight',
  rbin: 'Recycle Bin',
  redshiftserverless: 'Redshift Serverless',
  refactorspaces: 'Refactor Spaces',
  resiliencehub: 'Resilience Hub',
  resiliencehubv2: 'Resilience Hub V2',
  resourceexplorer2: 'Resource Explorer 2',
  resourcegroups: 'Resource Groups',
  robomaker: 'RoboMaker',
  rolesanywhere: 'Roles Anywhere',
  route53: 'Route 53',
  route53globalresolver: 'Route 53 Global Resolver',
  route53profiles: 'Route 53 Profiles',
  route53recoverycontrol: 'Route 53 Recovery Control',
  route53recoveryreadiness: 'Route 53 Recovery Readiness',
  route53resolver: 'Route 53 Resolver',
  rtbfabric: 'RTB Fabric',
  s3express: 'S3 Express',
  s3files: 'S3 Files',
  s3objectlambda: 'S3 Object Lambda',
  s3outposts: 'S3 Outposts',
  s3tables: 'S3 Tables',
  s3vectors: 'S3 Vectors',
  sagemaker: 'SageMaker AI',
  secretsmanager: 'Secrets Manager',
  securityagent: 'Security Agent',
  securityhub: 'Security Hub CSPM',
  securitylake: 'Security Lake',
  serverlessrepo: 'Serverless Application Repository',
  servicecatalog: 'Service Catalog',
  servicecatalogappregistry: 'Service Catalog AppRegistry',
  servicediscovery: 'Cloud Map',
  simspaceweaver: 'SimSpace Weaver',
  smsvoice: 'SMS Voice',
  ssmcontacts: 'SSM Contacts',
  ssmguiconnect: 'SSM GUI Connect',
  ssmincidents: 'SSM Incidents',
  ssmquicksetup: 'SSM Quick Setup',
  sso: 'IAM Identity Center',
  stepfunctions: 'Step Functions',
  storagegateway: 'Storage Gateway',
  supportapp: 'Support App',
  supportauthz: 'Support Authorization',
  systemsmanagersap: 'Systems Manager SAP',
  usernotifications: 'User Notifications',
  verifiedpermissions: 'Verified Permissions',
  voiceid: 'Voice ID',
  vpclattice: 'VPC Lattice',
  wafregional: 'WAF Regional',
  wafv2: 'WAF V2',
  wellarchitected: 'Well-Architected',
  workspaces: 'WorkSpaces',
  workspacesinstances: 'WorkSpaces Instances',
  workspacesthinclient: 'WorkSpaces Thin Client',
  workspacesweb: 'WorkSpaces Secure Browser',
  xray: 'X-Ray',
};

/** True for types surfaced in the dedicated `constructs` section. */
export function isConstructsPackage(assemblyName: string): boolean {
  return CONSTRUCTS_ASSEMBLIES.has(assemblyName);
}

/** Foundational aws-cdk-lib types live in the dedicated Core section. */
export function isCore(assemblyName: string, submodule: string): boolean {
  return assemblyName === 'aws-cdk-lib' && CORE_SUBMODULES.has(submodule);
}

/**
 * Whether a (service-owner) submodule documents an AWS service rather than a CDK framework feature. Services follow
 * the assembly's naming convention — `aws_*` submodules, plus the vendored `alexa_*` service bindings — so a new
 * service lands in the Services grouping automatically. Everything else (`assertions`, `custom_resources`,
 * `pipelines`, `cx_api`, `region_info`, ... and the Core section itself) is framework, the safe default since new
 * service submodules always carry the prefix while framework modules are free-form.
 */
export function isServiceSubmodule(submodule: string): boolean {
  return (
    submodule.startsWith('aws_')
    || submodule.startsWith('alexa_')
    // Lambda-layer asset packages belong to the Lambda service.
    || submodule.startsWith(LAMBDA_LAYER_PREFIX)
  );
}

/** Whether a full jsii module FQN represents an AWS service package or submodule. */
export function isPackageServiceModule(fqn: string): boolean {
  return fqn.includes('/aws-') || fqn.split('.').some((part) => part.startsWith('aws_') || part.startsWith('alexa'));
}

/**
 * Structural submodule name segments. `interfaces.*` mirrors the parent package tree; `mixins` holds mixin types and
 * `events` holds EventBridge event patterns, each either as `<service>.<suffix>` or as a bare suffix submodule of a
 * standalone package. None is an AWS service or CDK feature, so none may surface as its own navigation branch. The
 * jsii assembly does not flag these groupings — they are regular submodules — so detection is by their reserved
 * names.
 */
const STRUCTURAL_PREFIX = 'interfaces';
const STRUCTURAL_SUFFIXES = ['mixins', 'events'] as const;
const EVENTS_SUFFIX = 'events';

/**
 * Whether a submodule is a generated `events` grouping (`aws_ec2.events`, or a bare `events`): the EventBridge event
 * patterns of a service. Its types fold into the owning service like any structural submodule, and the sidebar
 * places them by {@link resourceGroups}' events rule rather than by name.
 */
export function isEventsSubmodule(submodule: string): boolean {
  return submodule === EVENTS_SUFFIX || submodule.endsWith(`.${EVENTS_SUFFIX}`);
}

/**
 * The service/feature submodule that owns a (possibly structural) submodule's types. Strips the structural
 * `interfaces.` mirror prefix and the per-service `.mixins` / `.events` suffixes so `interfaces.aws_s3`,
 * `aws_s3.mixins` and `aws_s3.events` all resolve to `aws_s3`, and the bare `interfaces`, `mixins` and `events`
 * submodules resolve to the module root. Non-structural submodules pass through unchanged. Grouping only; page URLs
 * and cross-reference links are untouched.
 */
export function serviceSubmodule(submodule: string): string {
  let owner = submodule;
  if (owner === STRUCTURAL_PREFIX) {
    owner = '';
  } else if (owner.startsWith(`${STRUCTURAL_PREFIX}.`)) {
    owner = owner.slice(STRUCTURAL_PREFIX.length + 1);
  }
  for (const suffix of STRUCTURAL_SUFFIXES) {
    if (owner === suffix) {
      owner = '';
    } else if (owner.endsWith(`.${suffix}`)) {
      owner = owner.slice(0, -(suffix.length + 1));
    }
  }
  return owner;
}

/**
 * Grouping owner for a standalone (non-`aws-cdk-lib`) assembly whose types live at the assembly root, i.e. carry no
 * submodule. Derived from the package name — scope and `-alpha` suffix stripped, dashes to underscores — so it flows
 * through the SAME service/feature partition as aws-cdk-lib submodules: `@aws-cdk/aws-lambda-python-alpha` becomes
 * `aws_lambda_python` and folds into the Lambda Services section next to `aws_lambda`, while non-service packages
 * (`@aws-cdk/integ-tests-alpha`) become their own Framework section. `aws-cdk-lib` itself maps to the empty owner so
 * its root types keep landing in Core (CORE_SUBMODULES).
 */
export function assemblyOwner(assemblyName: string): string {
  if (assemblyName === 'aws-cdk-lib') {
    return '';
  }
  return assemblyName
    .replace(/^@aws-cdk\//, '')
    .replace(/-alpha$/, '')
    .replace(/-/g, '_');
}

/**
 * Framework section heading for an entry: the package-qualified module name, taken verbatim from the jsii assembly.
 *
 * Framework modules are not AWS services — readers identify them by the package (and submodule) they import — so the
 * heading is `assembly.name` for a package root and `${assembly.name}.${submodule}` for a submodule:
 * `aws-cdk-lib.assertions`, `@aws-cdk/app-staging-synthesizer-alpha`, `constructs`. NOT derived through
 * {@link assemblyOwner} or {@link sectionName}, whose scope/`-alpha` stripping and title-casing cannot reproduce the
 * package name.
 *
 * `submodule` is the OWNER submodule ({@link serviceSubmodule} applied to the entry's own name), so the structural
 * `interfaces.*` mirror and `*.mixins` / `*.events` suffixes collapse into their owner's heading. The Core section
 * folds the `''`, `core` and `assets` submodules into a single group whose label is the bare package name —
 * `aws-cdk-lib`, never `aws-cdk-lib.core`. `constructs` needs no special case: its assembly name is already
 * `constructs` and its types carry no submodule.
 */
export function frameworkSectionName(assemblyName: string, submodule: string): string {
  if (submodule === '' || isCore(assemblyName, submodule)) {
    return assemblyName;
  }
  return `${assemblyName}.${submodule}`;
}

/**
 * Collation for Framework section headings. Package-qualified names sort alphabetically with `@`-scoped packages
 * LAST — the opposite of default string ordering, where `@` (U+0040) precedes `A` (U+0041) — so the scoped/unscoped
 * split is the primary key and the collator only breaks ties. `sensitivity: 'base'` keeps the order
 * case-insensitive, and `numeric: true` matches the rest of the tree's handling of digit-suffixed names.
 */
const FRAMEWORK_COLLATOR = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export function frameworkSectionCompare(a: string, b: string): number {
  const scoped = (s: string) => (s.startsWith('@') ? 1 : 0);
  return scoped(a) - scoped(b) || FRAMEWORK_COLLATOR.compare(a, b);
}

/**
 * Section name for a jsii submodule.
 *
 * `aws_`-prefixed submodules map to their AWS service: the first token
 * after the prefix is the service key, so integration submodules fold
 * into their service (`aws_s3_deployment` -> S3, like `aws_s3`).
 * Non-service submodules (e.g. `custom_resources`) keep their full
 * name, title-cased. EKS is the one exception: `aws_eks_v2` and `aws_eks`
 * hold different classes, so each is a service of its own
 * ({@link EKS_SECTIONS}).
 */
export function sectionName(submodule: string): string {
  // The Lambda-layer packages fold into the Lambda service, exactly like `aws_lambda` and its integration submodules.
  if (submodule.startsWith(LAMBDA_LAYER_PREFIX)) {
    return displayToken('lambda');
  }
  for (const [owner, section] of EKS_SECTIONS) {
    if (submodule === owner || submodule.startsWith(`${owner}_`)) {
      return section;
    }
  }
  const tokens = submodule.startsWith('aws_')
    ? [submodule.slice(4).split('_')[0]]
    : submodule.split('_');
  return tokens.map(displayToken).join(' ');
}

function displayToken(token: string): string {
  if (SERVICE_NAMES[token]) {
    return SERVICE_NAMES[token];
  }
  // Short tokens are acronyms (s3, iam, ec2, sqs, api, ...).
  if (token.length <= 3) {
    return token.toUpperCase();
  }
  return token[0].toUpperCase() + token.slice(1);
}

/**
 * Build the VitePress sidebar: two top-level sections — Framework (CDK core and framework feature modules) then
 * Services (the `aws_*` service modules) — so core primitives are found without scrolling past hundreds of services.
 * Both are fixed, non-collapsible structural headers (`section: true`). The Core group leads Framework and the
 * `constructs` base library is a group of its own; Framework headings are the package-qualified module names sorted
 * by {@link frameworkSectionCompare}, while Services stay alphabetical.
 *
 * A section starts with direct readme link(s) to the overview page(s) of its own (sub)modules, when it has any (see
 * `overviewItems` for which and their labels), then Core and `constructs` keep a flat kind grouping; every other
 * section groups by resource (derived from construct names). Inside a resource, construct types are listed directly (no
 * "Constructs" heading) and the remaining kind groups start collapsed. Sections and resource groups are collapsible.
 * This is a nav-grouping change only: page URLs and cross-reference links are untouched.
 *
 * With two or more enabled `languages`, leaf items whose display name is language-variant carry a `labels` field
 * with one entry per differing language; group headings (service, resource, kind) are language-neutral. With a
 * single language there is no `labels` field anywhere.
 */
export function buildServiceSidebar(
  entries: SidebarEntry[],
  languages: readonly Language[] = [],
  overviewPages: OverviewPages = new Map(),
): SidebarItem[] {
  const framework = new Map<string, SidebarEntry[]>();
  const services = new Map<string, SidebarEntry[]>();
  // Framework headings that keep Core's flat kind grouping instead of resource groups. Tracked as a set of keys
  // rather than matched against the heading text, because the heading is a package-qualified name, not a constant.
  const flatSections = new Set<string>();
  // Framework section name -> package root overview link, for packages reached only through omitted submodules.
  const packageRoots = new Map<string, string>();
  for (const entry of entries) {
    // Structural submodules (`interfaces.*`, `*.mixins`, `*.events`) roll into the service that owns their types;
    // root types of a standalone package group by an owner derived from the package name.
    const submodule = serviceSubmodule(entry.submodule);
    const owner = submodule || assemblyOwner(entry.assemblyName);
    // The `constructs` base library is its own Framework section; aws-cdk-lib core/assets stay in Core.
    const constructsPkg = isConstructsPackage(entry.assemblyName);
    const core = !constructsPkg && isCore(entry.assemblyName, owner);
    // Framework vs Services partition: Core, `constructs`, and the non-`aws_*` feature modules are framework; the
    // rest are services.
    const service = !constructsPkg && !core && isServiceSubmodule(owner);
    // Service headings stay the AWS service name; Framework headings are the package-qualified module name.
    const section = service
      ? sectionName(owner)
      : frameworkSectionName(entry.assemblyName, submodule);
    const sections = service ? services : framework;
    if (constructsPkg || core) {
      flatSections.add(section);
    }
    const list = sections.get(section) ?? [];
    list.push(entry);
    sections.set(section, list);
    // A type whose submodule overview was omitted indexes its package root instead. That page belongs to the
    // package, not to the service, so the package gets a Framework section to hold it — even when the package
    // defines no root types of its own.
    if (indexesPackageRoot(entry)) {
      const home = frameworkSectionName(entry.assemblyName, '');
      if (!framework.has(home)) {
        framework.set(home, []);
      }
      packageRoots.set(home, entry.indexLink);
    }
  }

  const sectionItems = (
    sections: Map<string, SidebarEntry[]>,
    compare: (a: string, b: string) => number,
    flat: ReadonlySet<string>,
    service: boolean,
  ): SidebarItem[] => {
    const names = [...sections.keys()].sort(compare);
    return names.map((name) => {
      const list = sections.get(name)!;
      const overviews = overviewItems(list, languages, service);
      // The package root overview, for a package whose types all sit in omitted submodules. A package that also
      // has root types already lists that page through its own entries, so it is added at most once.
      const root = packageRoots.get(name);
      const rootOverview: SidebarItem[] =
        root !== undefined && !overviews.some((o) => o.link === root) ? [{ text: 'Overview', link: root }] : [];
      const modules = sectionModules(list);
      if (root !== undefined && list.length === 0) {
        modules.push(assemblyDocId(name));
      }
      return {
        text: name,
        collapsed: true,
        modules,
        items: [
          ...rootOverview,
          ...overviews,
          ...(flat.has(name) ? kindGroups(withResourceCoverage(list), languages) : resourceGroups(list, languages)),
        ],
      };
    });
  };

  const servicesCompare = (a: string, b: string): number => a.localeCompare(b);
  const noFlatSections: ReadonlySet<string> = new Set<string>();

  // Framework and Services are fixed, non-collapsible section headers — structural landmarks, not fold-out nodes.
  // `collapsed: false` is kept so older clients of the asset still treat them as pre-opened.
  const top: SidebarItem[] = [];
  if (framework.size > 0) {
    top.push({
      text: FRAMEWORK_SECTION,
      section: true,
      collapsed: false,
      items: curateFramework(sectionItems(framework, frameworkSectionCompare, flatSections, false), framework),
    });
  }
  if (services.size > 0) {
    top.push({
      text: SERVICES_SECTION,
      section: true,
      collapsed: false,
      items: sectionItems(services, servicesCompare, noFlatSections, true),
    });
  }
  return withOverviewModules(top, overviewPages);
}

/**
 * The overview pages docgen wrote, by page-id stem (`<docId>[.<submodule>]`), each with its site link. Recorded
 * where a page is written, so the sidebar data covers every overview page and no other.
 */
type OverviewPages = ReadonlyMap<string, string>;

/**
 * List every module that has an overview page in the `modules` of one section. A module with types is already
 * listed by the section that holds them. A module without (a package with no type of its own) joins the `modules` of
 * the default Framework section, the one standalone packages nest under; with no such section, the first section. It
 * owns no row there, so no list changes: the Explorer's Packages view reads the ids to show the package and its
 * Overview row.
 */
function withOverviewModules(tree: SidebarItem[], overviewPages: OverviewPages): SidebarItem[] {
  const listed = new Set(tree.flatMap((root) => root.items ?? []).flatMap((section) => section.modules ?? []));
  const unlisted = [...overviewPages.keys()].filter((id) => !listed.has(id));
  if (unlisted.length === 0) {
    return tree;
  }
  const sections = tree.flatMap((root) => root.items ?? []);
  const home = sections.find((section) => section.text === FRAMEWORK_NAV.defaultParent) ?? sections[0];
  if (home === undefined) {
    // A build that documents no type at all still lists its overview pages.
    const modules = unlisted.sort((a, b) => a.localeCompare(b));
    const section: SidebarItem = { text: FRAMEWORK_NAV.defaultParent, collapsed: true, modules, items: [] };
    return [{ text: FRAMEWORK_SECTION, section: true, collapsed: false, items: [section] }];
  }
  return tree.map((root) => ({
    ...root,
    items: (root.items ?? []).map((section) =>
      section === home
        ? { ...section, modules: [...(section.modules ?? []), ...unlisted].sort((a, b) => a.localeCompare(b)) }
        : section,
    ),
  }));
}

/**
 * Apply the editorial {@link FRAMEWORK_NAV} list to the Framework sections: listed sections form the top level in list
 * order (a friendly `label` changes the display only; `text` stays the module name), and every other section nests
 * under its package root when that root is listed, else under `defaultParent`. A nested section keeps its own Overview
 * link (when it has one) and types, follows its parent's own groups, and its page stems join the parent's `modules`, so
 * the served skeleton still maps every page to the chunk that holds it. A listed section the build does not document is
 * skipped; with no listed parent available, unlisted sections stay on the top level so nothing leaves the nav.
 */
function curateFramework(
  sections: readonly SidebarItem[],
  entries: ReadonlyMap<string, readonly SidebarEntry[]>,
  nav: FrameworkNav = FRAMEWORK_NAV,
): SidebarItem[] {
  const byName = new Map(sections.map((s) => [s.text, s]));
  const listed = nav.topLevel.filter((e) => byName.has(e.section));
  const listedNames = new Set(listed.map((e) => e.section));
  const children = new Map<string, SidebarItem[]>();
  const orphans: SidebarItem[] = [];
  for (const section of sections) {
    if (listedNames.has(section.text)) {
      continue;
    }
    const root = entries.get(section.text)?.[0]?.assemblyName;
    const parent = root !== undefined && listedNames.has(root)
      ? root
      : listedNames.has(nav.defaultParent)
        ? nav.defaultParent
        : undefined;
    if (parent === undefined) {
      orphans.push(section);
      continue;
    }
    const list = children.get(parent) ?? [];
    list.push(section);
    children.set(parent, list);
  }
  const top = listed.map((e): SidebarItem => {
    const section = byName.get(e.section)!;
    const nested = (children.get(e.section) ?? []).sort((a, b) => frameworkSectionCompare(a.text, b.text));
    const modules = [...new Set([...(section.modules ?? []), ...nested.flatMap((c) => c.modules ?? [])])].sort(
      (a, b) => a.localeCompare(b),
    );
    return {
      ...section,
      ...(e.label !== undefined ? { label: e.label } : {}),
      modules,
      items: [...(section.items ?? []), ...nested],
    };
  });
  return [...top, ...orphans];
}

/** Sorted, distinct page-id stems (`<docId>[.<submodule>]`) of a section's entries. */
function sectionModules(entries: readonly SidebarEntry[]): string[] {
  const stems = new Set<string>();
  for (const e of entries) {
    stems.add(assemblyDocId(e.assemblyName) + (e.submodule ? `.${e.submodule}` : ''));
  }
  return [...stems].sort((a, b) => a.localeCompare(b));
}

/** A section's items, served as one file per section. */
interface SidebarChunk {
  readonly chunk: string;
  readonly items: SidebarItem[];
}

/**
 * Split the full tree into the served skeleton (every section node minus its `items`, naming its chunk) and one
 * chunk per section. Chunk names derive from the section text, URL-safe and unique in tree order. Fails when a module
 * id is listed by two sections, or a section holds a row of a module it does not list or of no module, since the
 * Packages view reads each module's rows from the one section that lists it. With `overviewPages`, each section
 * also gets its `moduleOverviews`, and the split fails when an overview page has no section listing its module, or
 * when a flagged module's page was written under another id: the view would have no row for the page, or a row
 * linking a page that does not exist.
 */
export function splitSidebarChunks(
  tree: readonly SidebarItem[],
  packageModules: readonly PackageSidebarModule[] = [],
  overviewPages: OverviewPages = new Map(),
): { skeleton: SidebarItem[]; chunks: SidebarChunk[] } {
  const chunks: SidebarChunk[] = [];
  const used = new Set<string>();
  // A page belongs to the longest module id of any section that prefixes it, so the module ids are pooled first.
  const listedIds = tree.flatMap((root) => root.items ?? []).flatMap((section) => section.modules ?? []);
  // The Packages view reads each module's rows from the one section that lists it, so a module id listed twice
  // would give a package two roots or two rows with one key. Fail the build instead.
  const repeated = [...new Set(listedIds.filter((id, index) => listedIds.indexOf(id) !== index))];
  if (repeated.length > 0) {
    throw new Error(`sidebar module ids listed by more than one section: ${repeated.join(', ')}`);
  }
  const moduleIds = new Set(listedIds);
  // The Packages view lists every overview page, as a row of a chunk or as the row it adds for a flagged module, so
  // a page whose module no section lists would have no row. Fail the build instead.
  const homeless = [...overviewPages.keys()].filter((id) => !moduleIds.has(id)).sort((a, b) => a.localeCompare(b));
  if (homeless.length > 0) {
    throw new Error(`sidebar overview pages no section lists: ${homeless.join(', ')}`);
  }
  let skeleton = tree.map((root) => ({
    ...root,
    items: (root.items ?? []).map((section) => {
      const { items, ...rest } = section;
      const chunk = uniqueChunkName(section.text, used);
      chunks.push({ chunk, items: items ?? [] });
      // The Explorer's Packages view shows each module's row count on a closed row and sums them on the package
      // heading, before any chunk is fetched.
      // Counted per filter fact, so the counts follow the Explorer's filter settings.
      const counts = moduleFactCounts(items ?? [], moduleIds);
      // The view reads a module's rows from the section that lists it, so a row (an Overview and a `Type index` row
      // included) owned by a module of another section, or by no module, would be in no row of the view and, for a
      // construct or type, in no count. Fail the build instead.
      const listed = new Set(section.modules ?? []);
      const { owners, unowned } = rowOwners(items ?? [], moduleIds);
      const stray = [...owners].filter((id) => !listed.has(id));
      if (stray.length > 0) {
        throw new Error(`sidebar section ${section.text} holds rows of modules it does not list: ${stray.join(', ')}`);
      }
      if (unowned.length > 0) {
        throw new Error(`sidebar section ${section.text} holds rows no module owns: ${unowned.slice(0, 5).join(', ')}`);
      }
      const moduleFacts = section.modules
        ? {
          moduleFacts: section.modules.map((id) => encodeFactCounts(counts.get(id) ?? {})),
          ...(overviewPages.size > 0 ? { moduleOverviews: overviewFlags(section, items ?? [], overviewPages) } : {}),
        }
        : {};
      // A service row in the Explorer's Services view shows its construct count while closed, before its chunk is
      // fetched, so the skeleton carries the counts under the same rule the client lists the rows by.
      return root.text === SERVICES_SECTION
        ? { ...rest, ...moduleFacts, chunk, facts: encodeFactCounts(constructFactCounts(items ?? [])) }
        : { ...rest, ...moduleFacts, chunk };
    }),
  }));
  const compactModules = encodePackageSidebarModules(packageModules, skeleton);
  if (skeleton[0] && packageModules.length > 0) {
    skeleton = [{ ...skeleton[0], packageModules: compactModules }, ...skeleton.slice(1)];
  }
  return { skeleton, chunks };
}

/**
 * A section's `moduleOverviews`: one character per entry of its `modules`, `1` for a module whose overview page is
 * not a row of the section's items. The Packages view links such a module to the page its id names
 * (`<docs>/<id>-readme`), so the build fails when the page was written anywhere else.
 */
function overviewFlags(section: SidebarItem, items: readonly SidebarItem[], overviewPages: OverviewPages): string {
  const rows = new Set(overviewRowIds(items));
  return (section.modules ?? [])
    .map((id) => {
      const link = overviewPages.get(id);
      if (link === undefined || rows.has(id)) {
        return '0';
      }
      const expected = `${API_DOCS_ROOT}${id}-readme`;
      if (link !== expected) {
        throw new Error(`sidebar section ${section.text}: the overview page of ${id} is not ${expected} but ${link}`);
      }
      return '1';
    })
    .join('');
}

/** The page ids of the overview rows among a section's items: every linked leaf whose page is a readme. */
function overviewRowIds(items: readonly SidebarItem[]): string[] {
  return items.flatMap((item) =>
    item.items && item.items.length > 0
      ? overviewRowIds(item.items)
      : item.link?.endsWith('-readme') ? [rowPageId(item.link)] : [],
  );
}

/** Rewrite each section's `chunk` to the filename its chunk was written under, so the skeleton names hashed files. */
export function renameChunks(
  skeleton: readonly SidebarItem[],
  rename: (chunk: string) => string,
): SidebarItem[] {
  return skeleton.map((root) => ({
    ...root,
    items: (root.items ?? []).map((section) =>
      section.chunk ? { ...section, chunk: rename(section.chunk) } : section,
    ),
  }));
}

function uniqueChunkName(text: string, used: Set<string>): string {
  const base = text.toLowerCase().replace(/[^a-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'section';
  let name = base;
  for (let n = 2; used.has(name); n++) {
    name = `${base}-${n}`;
  }
  used.add(name);
  return name;
}

/**
 * Whether a submodule type's index link is its package root overview rather than a page of its own submodule. Docgen
 * does this for a submodule whose overview page it omitted (a synthetic mixin submodule): the link then names the
 * package, so it must not be labeled as that submodule's Overview. Events submodules are excluded: their types index
 * the package root too, but they surface no overview anywhere (see the fold-events-submodules decision record).
 */
function indexesPackageRoot(entry: SidebarEntry): boolean {
  return (
    entry.submodule !== '' &&
    !isEventsSubmodule(entry.submodule) &&
    entry.indexLink === moduleReadmeLink(entry.assemblyName)
  );
}

/**
 * The primary `aws-cdk-lib` service module of a section, such as `aws_s3`. Requiring a service token keeps bare
 * `aws` or `alexa` module names out of this tier.
 */
function primary(e: SidebarEntry): boolean {
  const [prefix, service, ...suffix] = e.submodule.split('_');
  return e.assemblyName === 'aws-cdk-lib'
    && (prefix === 'aws' || prefix === 'alexa')
    && service !== undefined
    && suffix.length === 0;
}

/** Package readmes whose sidebar label is their page title rather than their module name. */
const FIXED_README_LABELS: ReadonlyMap<string, string> = new Map([
  ['@aws-cdk/aws-iot-actions-alpha', 'Actions for AWS IoT Rule'],
]);

/** A service's own alpha package: `@aws-cdk/aws-<service>-alpha`, with no further suffix after the service. */
const SERVICE_ALPHA_PACKAGE = /^@aws-cdk\/aws-[a-z0-9]+-alpha$/;

/**
 * The Go package name in an import path: its last segment, skipping a major version suffix, so
 * `github.com/aws/aws-cdk-go/awscdk/v2/awss3deployment` is `awss3deployment` and
 * `github.com/aws/aws-cdk-go/awscdkamplifyalpha/v2` is `awscdkamplifyalpha`.
 */
function goPackageName(importPath: string): string {
  const segments = importPath.split('/');
  return segments.filter((s) => !/^v\d+$/.test(s)).pop() ?? importPath;
}

/**
 * The Go package name qualified by its module, for two readmes that share a package name in one section:
 * `github.com/aws/aws-cdk-go/awscdkcfnpropertymixins/v2/awss3` is `awscdkcfnpropertymixins/awss3`. Outside
 * `aws-cdk-go` the qualifier is the segment before the package. Inside `aws-cdk-go`, a module root whose package is
 * the module itself stays unqualified.
 */
function goQualifiedName(importPath: string): string {
  const segments = importPath.split('/').filter((s) => !/^v\d+$/.test(s));
  const last = segments[segments.length - 1];
  const at = segments.indexOf('aws-cdk-go');
  const root = at === -1 ? segments[segments.length - 2] : segments[at + 1];
  return root && root !== last ? `${root}/${last}` : last;
}

/** The fixed label of a non-primary readme in a Services section, or undefined when it is named by its module. */
function fixedReadmeLabel(e: SidebarEntry): string | undefined {
  if (e.submodule !== '') {
    return undefined;
  }
  return FIXED_README_LABELS.get(e.assemblyName)
    ?? (e.experimental && SERVICE_ALPHA_PACKAGE.test(e.assemblyName) ? 'Developer Preview' : undefined);
}

/**
 * Overview links for a section: one leaf per distinct (sub)module page among the section's entries, rendered before
 * the resource/kind groups so a submodule's Overview page (e.g. `aws_s3` -> `/v2/docs/aws-cdk-lib.aws_s3-readme`)
 * is one click from the sidebar. The link is each entry's existing `indexLink` — the canonical module page path
 * computed by the docgen — so it stays base-aware via the component's `withBase`. A section holding a single
 * (sub)module gets a plain `Overview` entry. In a Framework section folding several (e.g. Core with `aws-cdk-lib`
 * + `assets`), each is `Overview (<module>)`, mirroring the `Type index (...)` convention. Structural submodules
 * (`interfaces.*`, `*.mixins`, `*.events`) never surface an overview of their own — they are internal assembly
 * layout, not navigation.
 *
 * In a Services section folding several readmes (e.g. S3 with `aws_s3` + `aws_s3_deployment`), only the primary
 * `aws-cdk-lib` service module is `Overview`. A few
 * readmes carry a fixed label ({@link FIXED_README_LABELS}), the service's own experimental
 * `@aws-cdk/aws-<service>-alpha` readme is `Developer Preview`, and every other readme is labeled by its module name
 * in the reader's language: the short submodule or package name in TypeScript, and the Go package name in Go,
 * qualified by its module when two readmes share it; Python, Java and .NET use their full module label. Framework
 * sections keep `Overview (<module>)`.
 */
function overviewItems(entries: SidebarEntry[], languages: readonly Language[], service: boolean): SidebarItem[] {
  const byLink = new Map<string, SidebarEntry>();
  for (const e of entries) {
    if (serviceSubmodule(e.submodule) !== e.submodule) {
      continue;
    }
    // An omitted submodule's types index the package root; that page is listed once, in the package's own
    // Framework section (see buildServiceSidebar), never as this section's Overview.
    if (indexesPackageRoot(e)) {
      continue;
    }
    if (!byLink.has(e.indexLink)) {
      byLink.set(e.indexLink, e);
    }
  }
  // The primary aws-cdk-lib service module leads, then the existing stable
  // canonical-package and link order handles every related overview.
  const chosen = [...byLink.entries()].sort(([aLink, a], [bLink, b]) => {
    const canonical = (e: SidebarEntry) => (e.assemblyName === 'aws-cdk-lib' ? 0 : 1);
    return Number(!primary(a)) - Number(!primary(b)) || canonical(a) - canonical(b) || aLink.localeCompare(bLink);
  });
  const multiple = chosen.length > 1;
  const shortLabel = (e: SidebarEntry) => e.submodule || e.assemblyName;
  // Two packages can contribute the SAME submodule to one section
  // (`aws_s3` from aws-cdk-lib and a standalone package); qualify
  // colliding labels with their package so each label stays
  // unambiguous.
  const counts = new Map<string, number>();
  for (const [, e] of chosen) {
    const label = shortLabel(e);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  if (service) {
    return chosen.map(([link, e]) => {
      const short = shortLabel(e);
      const collides = counts.get(short)! > 1;
      const fixed = !multiple || primary(e) ? 'Overview' : fixedReadmeLabel(e);
      if (fixed !== undefined) {
        return { text: fixed, link };
      }
      const text = collides ? `${e.assemblyName}/${short}` : short;
      const labels = labelVariants(text, languages, (lang) => {
        const moduleLabel = lang === DEFAULT_LANGUAGE ? undefined : e.moduleLabels?.[lang];
        if (moduleLabel === undefined) {
          return undefined;
        }
        if (lang !== 'go') {
          return moduleLabel;
        }
        return collides ? goQualifiedName(moduleLabel) : goPackageName(moduleLabel);
      });
      return { text, ...(labels ? { labels } : {}), link };
    });
  }
  return chosen.map(([link, e]) => {
    const short = shortLabel(e);
    const label = counts.get(short)! > 1 ? `${e.assemblyName}/${short}` : short;
    const canonicalCollision = e.assemblyName === 'aws-cdk-lib' && counts.get(short)! > 1;
    const text = !multiple || canonicalCollision ? 'Overview' : `Overview (${label})`;
    // Module labels genuinely differ per language; canonical collision and single-module text stays language-neutral.
    const labels = labelVariants(text, languages, (lang) => {
      const moduleLabel = e.moduleLabels?.[lang];
      return moduleLabel === undefined
        ? undefined
        : !multiple || canonicalCollision ? 'Overview' : `Overview (${moduleLabel})`;
    });
    return { text, ...(labels ? { labels } : {}), link };
  });
}

/**
 * Derive the resource stem of a type name: strip the `Cfn` L1 prefix,
 * the `I` interface prefix, and the `Props` suffix, so `CfnBucket`,
 * `IBucket`, and `BucketProps` all stem to `Bucket`. Nested type
 * names (`CfnBucket.PolicyProperty`) stem from their owner type.
 */
export function resourceStem(name: string): string {
  let stem = name.split('.')[0];
  if (stem.length > 3 && stem.startsWith('Cfn') && isUpper(stem[3])) {
    stem = stem.slice(3);
  }
  if (stem.length > 1 && stem[0] === 'I' && isUpper(stem[1])) {
    stem = stem.slice(1);
  }
  if (stem.length > 5 && stem.endsWith('Props')) {
    stem = stem.slice(0, -5);
  }
  return stem;
}

function isUpper(char: string): boolean {
  return char >= 'A' && char <= 'Z';
}

function isConstructKind(entry: SidebarEntry): boolean {
  return entry.kind.startsWith('Construct');
}

/**
 * Mark the L1 constructs of one resource group as covered when the group has an L2 (`CfnBucket`, covered by
 * `Bucket`): the L2 and its L1 describe the same CloudFormation resource, which is what put them in one group.
 */
function withCoverage(members: SidebarEntry[]): SidebarEntry[] {
  if (!members.some((e) => isConstructKind(e) && e.level === 'L2')) return members;
  return members.map((e) => (isConstructKind(e) && e.level === 'L1' ? { ...e, covered: true } : e));
}

/**
 * Coverage for a flat section, which is not split into resource groups: an L1 is covered only when an L2 shares its
 * resource group key (`resourceKeys`), so `CfnOutput` in Core is not covered by `Stack`. The L2 base `Resource`
 * wraps no resource, so it covers nothing (`CfnResource` shares its stem).
 */
function withResourceCoverage(entries: SidebarEntry[]): SidebarEntry[] {
  const { keyOf } = resourceKeys(entries.filter(isConstructKind));
  const isBase = (e: SidebarEntry) => !e.submodule && `${e.assemblyName}.${e.name}` === RESOURCE_BASE_FQN;
  const coveredKeys = new Set(
    entries.filter((e) => isConstructKind(e) && e.level === 'L2' && !isBase(e)).map(keyOf),
  );
  return entries.map((e) =>
    isConstructKind(e) && e.level === 'L1' && coveredKeys.has(keyOf(e)) ? { ...e, covered: true } : e,
  );
}

/**
 * Group key per construct: the resource type when known, else the stem. A stem-only construct whose stem a typed
 * construct also carries joins that typed group instead of opening a second group under the same resource.
 */
function resourceKeys(constructs: SidebarEntry[]): { keyOf: (c: SidebarEntry) => string; keyByStem: Map<string, string> } {
  const keyByStem = new Map<string, string>();
  for (const c of constructs) {
    if (c.resourceType) {
      keyByStem.set(resourceStem(c.name), c.resourceType);
    }
  }
  const keyOf = (c: SidebarEntry): string => c.resourceType ?? keyByStem.get(resourceStem(c.name)) ?? resourceStem(c.name);
  for (const c of constructs) {
    const stem = resourceStem(c.name);
    if (!keyByStem.has(stem)) {
      keyByStem.set(stem, keyOf(c));
    }
  }
  return { keyOf, keyByStem };
}

/**
 * Group a section's entries by resource. A construct that resolves a CloudFormation resource type groups by that
 * type, so `CfnVPC`, `Vpc` and `VpcV2` (all `AWS::EC2::VPC`) share one group whatever their names; a construct that
 * resolves none groups by its name stem as before (pairing L1 `CfnBucket` with L2 `Bucket`), and joins a typed group
 * when its stem matches one of that group's constructs. Related types attach to the construct their stem names —
 * exactly, or as the longest resource that prefixes the stem at an uppercase boundary (`BucketPolicyProps` →
 * BucketPolicy, not Bucket) — and follow it into its group. Types matching no construct (and types without dedicated
 * pages) land in a service-level General group, as do the non-facade types of an events submodule, which never
 * attach by name (see the events rule inside). Resource groups are collapsed; kind headings inside them are
 * pre-opened.
 */
function resourceGroups(entries: SidebarEntry[], languages: readonly Language[]): SidebarItem[] {
  const constructs = entries.filter(isConstructKind);
  const { keyOf, keyByStem } = resourceKeys(constructs);
  const stems = new Set(keyByStem.keys());

  const byKey = new Map<string, SidebarEntry[]>();
  const general: SidebarEntry[] = [];
  for (const entry of entries) {
    // Events rule: a type from an events submodule is placed by what it IS, not by what it is called. A facade
    // (`InstanceEvents`) fronts a connected resource and attaches to it through the stem match below; every other
    // event type collects in the General group's Events heading, even when its name happens to start with a
    // resource's stem — an event pattern class is not a type OF that resource.
    const generalEvent = isEventsSubmodule(entry.submodule) && entry.kind !== 'Facade';
    let key: string | undefined;
    if (generalEvent) {
      key = undefined;
    } else if (isConstructKind(entry)) {
      key = keyOf(entry);
    } else if (entry.link) {
      const stem = resourceFor(entry.name, stems);
      key = stem === undefined ? undefined : keyByStem.get(stem);
    }
    if (key === undefined) {
      general.push(entry);
      continue;
    }
    const list = byKey.get(key) ?? [];
    list.push(entry);
    byKey.set(key, list);
  }

  // Two groups that would share a heading describe one resource to the reader, so they merge.
  const byHeading = new Map<string, SidebarEntry[]>();
  for (const [key, members] of byKey) {
    const heading = groupHeading(key, members);
    byHeading.set(heading, [...(byHeading.get(heading) ?? []), ...members]);
  }

  // A single resource wrapper carries no information: every symbol in the section already belongs to that resource,
  // so the heading restates the section name and buries its construct behind a click. Zero named resources is the
  // same condition (a section whose only group is `General`), so both collapse here.
  if (byHeading.size <= 1) {
    // The general types hold no construct, so the whole section is the one resource.
    return resourceItems(withCoverage(entries), languages);
  }

  const groups: SidebarItem[] = [...byHeading.keys()]
    .sort((a, b) => a.localeCompare(b))
    .map((heading) => ({
      text: heading,
      collapsed: true,
      items: resourceItems(withCoverage(byHeading.get(heading)!), languages),
    }));
  if (general.length > 0) {
    groups.push({ text: GENERAL_GROUP, collapsed: true, items: kindGroups(general, languages) });
  }
  return groups;
}

/**
 * Heading of one resource group. A name-keyed group is headed by its stem. A group keyed by CloudFormation resource
 * type is headed by the name of its L2 construct: the one spelling the resource name — the last segment of the type,
 * `AWS::EC2::VPC` → `VPC`, compared case-insensitively, so `Vpc` heads the VPC group over `VpcV2` and `Instance`
 * heads the Instance group over `BastionHostLinux` — else the alphabetically first L2. With no L2 the heading is the
 * resource name itself, which is also the L1's stem.
 */
function groupHeading(key: string, members: readonly SidebarEntry[]): string {
  if (!key.includes('::')) {
    return key;
  }
  const resourceName = key.slice(key.lastIndexOf('::') + 2);
  const l2s = members
    .filter((e) => isConstructKind(e) && e.level === 'L2')
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));
  return l2s.find((n) => n.toLowerCase() === resourceName.toLowerCase()) ?? l2s[0] ?? resourceName;
}

/**
 * Items inside one resource group: the construct types are the resource's primary content, so they are listed
 * DIRECTLY — no intermediate "Constructs" heading — followed by the remaining kind groups (Mixins / Facades /
 * Traits / Others), which start collapsed so expanding a resource surfaces its constructs and hides the long tail
 * of supporting types.
 */
function resourceItems(entries: SidebarEntry[], languages: readonly Language[]): SidebarItem[] {
  const constructs = entries.filter(isConstructKind);
  const rest = entries.filter((e) => !isConstructKind(e));
  return [...linkedItems(constructs, languages), ...kindGroups(rest, languages)];
}

/**
 * Resource a type belongs to: its stem exactly, or the longest
 * resource that prefixes the stem at an uppercase boundary
 * (`BucketEncryption` → Bucket). No match means no clear owner.
 */
function resourceFor(name: string, resources: Set<string>): string | undefined {
  const stem = resourceStem(name);
  if (resources.has(stem)) {
    return stem;
  }
  let best: string | undefined;
  for (const resource of resources) {
    if (
      stem.length > resource.length
      && stem.startsWith(resource)
      && isUpper(stem[resource.length])
      && (best === undefined || resource.length > best.length)
    ) {
      best = resource;
    }
  }
  return best;
}

/**
 * Partition entries into Constructs / Mixins / Facades / Traits / Events / Others, in the design guidelines'
 * building-block order: facades are the resource-specific integration classes (`BucketGrants`), traits the
 * service-agnostic capability contracts (`IResourceWithPolicyV2` and its factory), events the non-facade types of an
 * events submodule (see {@link isEventsSubmodule}). Groups with no members are omitted. All kind
 * headings start collapsed: inside a resource the constructs are already listed directly (see {@link resourceItems}),
 * so the kind groups only hold the supporting types, hidden by default.
 */
function kindGroups(
  entries: SidebarEntry[],
  languages: readonly Language[],
): SidebarItem[] {
  const collapsed = true;
  // Non-facade types of an events submodule — the event pattern classes and their nested detail structs — form
  // their own Events heading instead of scattering across Others by jsii kind.
  const isEvent = (e: SidebarEntry) => isEventsSubmodule(e.submodule) && e.kind !== 'Facade';
  const constructs = entries.filter((e) => e.kind.startsWith('Construct'));
  const mixins = entries.filter((e) => e.kind === 'Mixin');
  const facades = entries.filter((e) => e.kind === 'Facade');
  const traits = entries.filter((e) => e.kind === 'Trait');
  const events = entries.filter(isEvent);
  const others = entries.filter(
    (e) => !e.kind.startsWith('Construct') && e.kind !== 'Mixin' && e.kind !== 'Facade' && e.kind !== 'Trait'
      && !isEvent(e),
  );

  const groups: SidebarItem[] = [];
  if (constructs.length > 0) {
    groups.push({ text: 'Constructs', collapsed, kindGroup: true, items: linkedItems(constructs, languages) });
  }
  if (mixins.length > 0) {
    groups.push({ text: 'Mixins', collapsed, kindGroup: true, items: linkedItems(mixins, languages) });
  }
  if (facades.length > 0) {
    groups.push({ text: 'Facades', collapsed, kindGroup: true, items: linkedItems(facades, languages) });
  }
  if (traits.length > 0) {
    groups.push({ text: 'Traits', collapsed, kindGroup: true, items: linkedItems(traits, languages) });
  }
  if (events.length > 0) {
    groups.push({ text: 'Events', collapsed, kindGroup: true, items: linkedItems(events, languages) });
  }
  if (others.length > 0) {
    // A helper type says so itself, so a view that regroups the rows (the filter's flat lists) still knows it.
    const items = otherItems(others, languages).map((item) => (isHelperRow(item, 'Others') ? { ...item, helper: true } : item));
    groups.push({ text: 'Others', collapsed, kindGroup: true, items });
  }
  return groups;
}

/**
 * Per-language display labels for one item: only languages whose rendered label exists and differs from the
 * canonical text are kept, and fewer than two enabled languages yields no labels.
 */
function labelVariants(
  canonical: string,
  languages: readonly Language[],
  render: (lang: Language) => string | undefined,
): Partial<Record<Language, string>> | undefined {
  if (languages.length < 2) {
    return undefined;
  }
  let out: Partial<Record<Language, string>> | undefined;
  for (const lang of languages) {
    const label = render(lang);
    if (label !== undefined && label !== canonical) {
      (out ??= {})[lang] = label;
    }
  }
  return out;
}

/**
 * The displayed part of a type name: the last FQN segment. Nested type names (`CfnBucket.PolicyProperty`) render as
 * their bare name (`PolicyProperty`) — the owning type is already visible as the enclosing resource group, so the
 * prefix is redundant in the nav.
 */
export function shortTypeName(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx === -1 ? name : name.slice(idx + 1);
}

function entryModule(entry: SidebarEntry): string {
  return entry.submodule ? `${entry.assemblyName}.${entry.submodule}` : entry.assemblyName;
}

/** Stable package-view kind derived from the same type classification used by the service tree. */
export function packageSidebarKind(entry: SidebarEntry): PackageSidebarKind {
  const service = isPackageServiceModule(entryModule(entry));
  const cloudFormation = service && entry.name.split('.').some((part) => part.startsWith('Cfn'));
  if (cloudFormation) return isConstructKind(entry) ? 'cfn-resource' : 'cfn-property';
  if (isConstructKind(entry)) return 'construct';
  if (entry.kind === 'Mixin') return 'mixin';
  if (entry.kind === 'Struct') return 'struct';
  if (entry.kind === 'Interface' || entry.kind === 'Trait') return 'interface';
  if (entry.kind === 'Enum') return 'enum';
  return 'class';
}

/** Build the compact module table embedded in the existing sidebar skeleton. */
export function buildPackageSidebarModules(entries: readonly SidebarEntry[]): PackageSidebarModule[] {
  const assemblies = new Set(entries.map((entry) => entry.assemblyName));
  const byModule = new Map<string, SidebarEntry[]>();
  for (const assembly of assemblies) byModule.set(assembly, []);
  for (const entry of entries) {
    const fqn = entryModule(entry);
    const list = byModule.get(fqn) ?? [];
    list.push(entry);
    byModule.set(fqn, list);
  }

  return [...byModule.entries()]
    .sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' }))
    .map(([fqn, moduleEntries]) => {
      const assembly = moduleEntries[0]?.assemblyName
        ?? [...assemblies].find((candidate) => fqn === candidate)!;
      const submodule = fqn === assembly ? '' : fqn.slice(assembly.length + 1);
      const expectedOverview = moduleReadmeLink(assembly, submodule || undefined);
      const overview = submodule === '' || (
        serviceSubmodule(submodule) === submodule
        && moduleEntries.some((entry) => entry.indexLink === expectedOverview)
      )
        ? expectedOverview
        : undefined;
      const service = isPackageServiceModule(fqn);
      return {
        fqn,
        assembly,
        service,
        cloudFormationOnly:
          service && moduleEntries.length > 0 && moduleEntries.every((entry) => packageSidebarKind(entry).startsWith('cfn-')),
        ...(overview ? { overview } : {}),
        sectionStems: moduleEntries.length > 0
          ? [assemblyDocId(assembly) + (submodule ? `.${submodule}` : '')]
          : [],
      };
    });
}

/** Encode module flags against the section stems already present in the skeleton. */
export function encodePackageSidebarModules(
  modules: readonly PackageSidebarModule[],
  skeleton: readonly SidebarItem[],
): PackageSidebarModuleData {
  const stems = [...new Set(skeleton.flatMap((root) => root.items ?? []).flatMap((section) => section.modules ?? []))];
  const byStem = new Map(modules.flatMap((module) => module.sectionStems.map((stem) => [stem, module] as const)));
  const flags = (module: PackageSidebarModule): number =>
    (module.cloudFormationOnly ? 1 : 0) + (module.overview ? 2 : 0) + (module.service ? 4 : 0);
  const scopedAssemblies = [...new Set(modules.map((module) => module.assembly).filter((assembly) => assembly.includes('/')))];
  const extras = modules
    .filter((module) => !module.sectionStems.some((stem) => stems.includes(stem)))
    .map((module) => [module.fqn, flags(module)] as const);
  const packed = stems.map((stem) => {
    const module = byStem.get(stem);
    return module ? String(flags(module)) : '8';
  }).join('');
  return extras.length > 0
    ? [packed, scopedAssemblies, extras]
    : [packed, scopedAssemblies];
}

function linkedItems(entries: SidebarEntry[], languages: readonly Language[]): SidebarItem[] {
  return [...entries]
    // Constructs read L3 -> L2 -> L1 -> unleveled; non-construct lists are all one rank, so they stay alphabetical.
    .sort(byLevelThenName)
    .map((e) => {
      // Identity stays the full canonical name (group keys, filter matching); only the DISPLAY label is shortened.
      const short = shortTypeName(e.name);
      // jsii preserves type names across all targets, so this yields no labels today — wired through so the sidebar
      // follows the on-page transliteration if that changes.
      const labels = labelVariants(short, languages, (lang) => translateTypeName(short, lang));
      return {
        text: e.name,
        ...(short !== e.name ? { label: short } : {}),
        link: e.link,
        ...(labels ? { labels } : {}),
        ...(e.level ? { level: e.level } : {}),
        ...(e.stability ? { stability: e.stability } : {}),
        ...(e.covered ? { covered: true } : {}),
        ...(e.represents ? { resource: e.represents } : {}),
        module: entryModule(e),
        kind: packageSidebarKind(e),
      };
    });
}

/**
 * Others (classes/interfaces/enums) mostly have no dedicated pages yet: link individual pages when present, and
 * fall back to the (sub)module type list for the rest. Once dedicated pages exist, they surface here automatically
 * via `link`.
 */
function otherItems(entries: SidebarEntry[], languages: readonly Language[]): SidebarItem[] {
  const linked = entries.filter((e) => e.link);
  const unlinked = entries.filter((e) => !e.link);

  const items = linkedItems(linked, languages);
  const indexEntries = new Map<string, SidebarEntry>();
  for (const e of unlinked) {
    indexEntries.set(e.indexLink, e);
  }
  const multiple = indexEntries.size > 1;
  for (const [link, e] of [...indexEntries.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const label = e.submodule || e.assemblyName;
    const text = multiple ? `Type index (${label})` : 'Type index';
    // Module/package labels genuinely differ per language (`aws-cdk-lib/aws_sqs` vs `aws_cdk.aws_sqs`); the caller
    // supplies them from the jsii assembly targets.
    const labels = labelVariants(text, languages, (lang) => {
      const moduleLabel = e.moduleLabels?.[lang];
      return moduleLabel === undefined
        ? undefined
        : multiple ? `Type index (${moduleLabel})` : 'Type index';
    });
    items.push({ text, ...(labels ? { labels } : {}), link });
  }
  return items;
}
