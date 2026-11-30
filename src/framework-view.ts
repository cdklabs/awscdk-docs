/**
 * The hand-kept order of the Explorer's Framework view.
 *
 * The view lists the framework part of the CDK: the `aws-cdk-lib` library (its Overview, its `Core` types and its
 * framework modules) and the `constructs` library. Core opens to four small groups of the types readers look for
 * first, and the framework modules come most used first. Both orders are editorial, so they live here as plain
 * data, imported by the theme the way it imports `src/site-routes.ts`, and a Jest test checks every entry against
 * the generated sidebar so a release that renames or drops a type is caught on purpose rather than at a reader.
 *
 * A listed member or module the build does not document is skipped at render time, so the page never breaks.
 *
 * Framework-free and dependency-free: the theme reads it in the browser, the tests in plain Node.
 */

export interface FrameworkCoreGroup {
  readonly title: string;
  /** Type names in `aws-cdk-lib`, in display order. The page id is `aws-cdk-lib.<name>`. */
  readonly members: readonly string[];
}

export interface FrameworkModule {
  /** The module's section name in the sidebar skeleton. */
  readonly section: string;
  /** Display name. The second line of the row shows the module id. */
  readonly label: string;
}

/**
 * The four groups Core opens to, in display order; a member is shown once, in its group, never under `Constructs`
 * or `Types`.
 */
export const FRAMEWORK_CORE_GROUPS: readonly FrameworkCoreGroup[] = [
  { title: 'App structure', members: ['App', 'Stage', 'Stack', 'NestedStack'] },
  { title: 'Resources', members: ['Resource', 'CustomResource', 'CfnResource'] },
  { title: 'CloudFormation', members: ['CfnOutput', 'CfnParameter', 'CfnCondition', 'CfnMapping'] },
  {
    title: 'Values and tools',
    members: ['Aspects', 'Tags', 'Duration', 'Size', 'SecretValue', 'Fn', 'Token', 'RemovalPolicy'],
  },
];

/** Most used first: what readers build with, then template and region data, then tools for tool authors. */
export const FRAMEWORK_MODULES: readonly FrameworkModule[] = [
  { section: 'aws-cdk-lib.custom_resources', label: 'Custom Resources' },
  { section: 'aws-cdk-lib.assertions', label: 'Testing' },
  { section: 'aws-cdk-lib.triggers', label: 'Triggers' },
  { section: 'aws-cdk-lib.pipelines', label: 'CDK Pipelines' },
  { section: 'aws-cdk-lib.cloudformation_include', label: 'CloudFormation include' },
  { section: 'aws-cdk-lib.region_info', label: 'Region information' },
  { section: 'aws-cdk-lib.cloud_assembly_schema', label: 'Cloud assembly schema' },
  { section: 'aws-cdk-lib.cx_api', label: 'Cloud executable API' },
];
