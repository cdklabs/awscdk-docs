import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import * as spec from '@jsii/spec';
import { generateDocs, loadAssembly, loadConfig, packageExportKeys } from '../src/docgen/index.js';
import {
  camelToPascal,
  camelToSnake,
  DEFAULT_LANGUAGE,
  dotnetCoordinates,
  goCoordinates,
  Language,
  LANGUAGES,
  mavenCoordinates,
  setPackageExports,
  translateImport,
  translateInitializer,
  translateMethodName,
  translateMethodSignature,
  translateModuleName,
  translatePropertyName,
  translateTypeRef,
  translateTypeRefParts,
  typescriptTypeReference,
} from '../src/docgen/languages.js';
import { translatedTypeRefHtml } from '../src/docgen/signatures.js';

const ROOT = resolve(import.meta.dirname, '..');

describe('language utilities', () => {
  test('camelToSnake converts camelCase to snake_case', () => {
    expect(camelToSnake('fromBucketArn')).toBe('from_bucket_arn');
    expect(camelToSnake('addLifecycleRule')).toBe('add_lifecycle_rule');
    expect(camelToSnake('URLParser')).toBe('url_parser');
    expect(camelToSnake('name')).toBe('name');
  });

  test('camelToPascal capitalizes the first letter', () => {
    expect(camelToPascal('fromBucketArn')).toBe('FromBucketArn');
    expect(camelToPascal('name')).toBe('Name');
    expect(camelToPascal('Bucket')).toBe('Bucket');
  });

  test('LANGUAGES has all five jsii targets', () => {
    expect(LANGUAGES).toHaveLength(5);
    const ids = LANGUAGES.map(l => l.id);
    expect(ids).toEqual(['ts', 'python', 'java', 'dotnet', 'go']);
  });

  test('DEFAULT_LANGUAGE is TypeScript', () => {
    expect(DEFAULT_LANGUAGE).toBe('ts');
  });
});

describe('method name translation', () => {
  test.each<[Language, string]>([
    ['ts', 'fromBucketArn'],
    ['java', 'fromBucketArn'],
    ['python', 'from_bucket_arn'],
    ['dotnet', 'FromBucketArn'],
    ['go', 'FromBucketArn'],
  ])('%s: fromBucketArn -> %s', (lang, expected) => {
    expect(translateMethodName('fromBucketArn', lang)).toBe(expected);
  });
});

describe('property name translation', () => {
  test.each<[Language, string]>([
    ['ts', 'bucketName'],
    ['java', 'bucketName'],
    ['python', 'bucket_name'],
    ['dotnet', 'BucketName'],
    ['go', 'BucketName'],
  ])('%s: bucketName -> %s', (lang, expected) => {
    expect(translatePropertyName('bucketName', lang)).toBe(expected);
  });

  test('a const property is UPPER_SNAKE in Python and unchanged elsewhere', () => {
    // jsii-pacmak snake-cases a constant and then upper-cases it, whatever its source casing.
    expect(translatePropertyName('fooBar', 'python', true)).toBe('FOO_BAR');
    expect(translatePropertyName('VER_10_1', 'python', true)).toBe('VER_10_1');
    expect(translatePropertyName('fooBar', 'python')).toBe('foo_bar');
    expect(translatePropertyName('VER_10_1', 'go', true)).toBe('VER_10_1');
    expect(translatePropertyName('fooBar', 'dotnet', true)).toBe('FooBar');
  });
});

describe('type reference translation', () => {
  test('primitive types map correctly per language', () => {
    const ref: spec.TypeReference = { primitive: spec.PrimitiveType.String };
    expect(translateTypeRef(ref, 'ts')).toBe('string');
    expect(translateTypeRef(ref, 'python')).toBe('str');
    expect(translateTypeRef(ref, 'java')).toBe('String');
    expect(translateTypeRef(ref, 'dotnet')).toBe('string');
    expect(translateTypeRef(ref, 'go')).toBe('*string');
  });

  test('boolean type maps correctly', () => {
    const ref: spec.TypeReference = { primitive: spec.PrimitiveType.Boolean };
    expect(translateTypeRef(ref, 'ts')).toBe('boolean');
    expect(translateTypeRef(ref, 'python')).toBe('bool');
    expect(translateTypeRef(ref, 'java')).toBe('Boolean');
    expect(translateTypeRef(ref, 'go')).toBe('*bool');
  });

  test('named type references extract the short name', () => {
    const ref: spec.TypeReference = { fqn: 'aws-cdk-lib.aws_s3.Bucket' };
    expect(translateTypeRef(ref, 'ts')).toBe('Bucket');
    expect(translateTypeRef(ref, 'python')).toBe('Bucket');
    expect(translateTypeRef(ref, 'java')).toBe('Bucket');
  });

  test('array collections map per language', () => {
    const ref: spec.TypeReference = {
      collection: {
        kind: spec.CollectionKind.Array,
        elementtype: { primitive: spec.PrimitiveType.String },
      },
    };
    expect(translateTypeRef(ref, 'ts')).toBe('string[]');
    expect(translateTypeRef(ref, 'python')).toBe('typing.List[str]');
    expect(translateTypeRef(ref, 'java')).toBe('List<String>');
    expect(translateTypeRef(ref, 'dotnet')).toBe('string[]');
    expect(translateTypeRef(ref, 'go')).toBe('*[]*string');
  });

  test('map collections map per language', () => {
    const ref: spec.TypeReference = {
      collection: {
        kind: spec.CollectionKind.Map,
        elementtype: { primitive: spec.PrimitiveType.Number },
      },
    };
    expect(translateTypeRef(ref, 'ts')).toBe('{ [key: string]: number }');
    expect(translateTypeRef(ref, 'python')).toBe('typing.Mapping[str, int | float]');
    expect(translateTypeRef(ref, 'java')).toBe('Map<String, Number>');
  });
});

describe('type links on non-TypeScript variants', () => {
  // Every language variant links its types. Linking only the TypeScript one
  // would leave four of the five supported languages rendering plain text,
  // without the main way readers navigate the reference.
  const linkFor = (fqn: string) =>
    fqn === 'aws-cdk-lib.aws_s3.Bucket' ? 'v2/docs/aws-cdk-lib.aws_s3.Bucket' : undefined;

  test('a named type links on every language, not just TypeScript', () => {
    const ref: spec.TypeReference = { fqn: 'aws-cdk-lib.aws_s3.Bucket' };
    for (const lang of ['python', 'java', 'dotnet', 'go'] as Language[]) {
      const html = translatedTypeRefHtml(ref, lang, linkFor);
      expect(html).toContain('<a class="sig-type"');
      expect(html).toContain('aws-cdk-lib.aws_s3.Bucket.html');
      expect(html).toContain('>Bucket</a>');
    }
  });

  test('a primitive stays plain text', () => {
    const ref: spec.TypeReference = { primitive: spec.PrimitiveType.String };
    expect(translatedTypeRefHtml(ref, 'python', linkFor)).toBe('str');
    expect(translatedTypeRefHtml(ref, 'go', linkFor)).toBe('*string');
  });

  test('a named type with no generated page stays plain text, not a dead link', () => {
    // A dead link is worse than no link: it looks navigable and is not.
    const ref: spec.TypeReference = { fqn: 'aws-cdk-lib.aws_s3.NotGenerated' };
    expect(translatedTypeRefHtml(ref, 'python', linkFor)).toBe('NotGenerated');
  });

  test('the link resolves from the jsii reference, not the displayed name', () => {
    // The Python spelling of an array shares no text with the TypeScript one,
    // so anything matching on the rendered name would fail here. The element
    // links while the language's own syntax is preserved around it.
    const ref: spec.TypeReference = {
      collection: {
        kind: spec.CollectionKind.Array,
        elementtype: { fqn: 'aws-cdk-lib.aws_s3.Bucket' },
      },
    };
    const html = translatedTypeRefHtml(ref, 'python', linkFor);
    expect(html).toBe(
      'typing.List[<a class="sig-type" href="/v2/docs/aws-cdk-lib.aws_s3.Bucket.html">Bucket</a>]',
    );
  });

  test('generic syntax is escaped, so Java and .NET cannot inject markup', () => {
    // Load-bearing rather than defensive: these languages emit angle brackets
    // in their generic syntax, and the plain-text path relied on its CALLER
    // escaping. Emitting HTML without escaping would put raw `<` in the page.
    const ref: spec.TypeReference = {
      collection: {
        kind: spec.CollectionKind.Array,
        elementtype: { fqn: 'aws-cdk-lib.aws_s3.Bucket' },
      },
    };
    const java = translatedTypeRefHtml(ref, 'java', linkFor);
    expect(java).toContain('List&lt;');
    expect(java).toContain('&gt;');
    expect(java).not.toMatch(/List</);

    const map: spec.TypeReference = {
      collection: {
        kind: spec.CollectionKind.Map,
        elementtype: { primitive: spec.PrimitiveType.String },
      },
    };
    expect(translatedTypeRefHtml(map, 'dotnet', linkFor)).toBe('IDictionary&lt;string, string&gt;');
  });

  test('the parts walker is the only source of language syntax', () => {
    // The plain translation is derived from the same fragments, so the two can
    // never disagree about `typing.List[...]` vs `List<...>`. If this drifts,
    // a second copy of the syntax rules has been introduced.
    const ref: spec.TypeReference = {
      collection: {
        kind: spec.CollectionKind.Map,
        elementtype: { fqn: 'aws-cdk-lib.aws_s3.Bucket' },
      },
    };
    for (const { id: lang } of LANGUAGES) {
      const joined = translateTypeRefParts(ref, lang).map((p) => p.text).join('');
      expect(joined).toBe(translateTypeRef(ref, lang));
    }
  });
});

describe('module name translation', () => {
  let assembly: spec.Assembly;

  beforeAll(() => {
    // loadAssembly memoizes the parse, so both suites share one ~1s parse
    assembly = loadAssembly(join(ROOT, 'node_modules', 'aws-cdk-lib'));
  });

  test('TypeScript uses slash-separated module paths', () => {
    expect(translateModuleName('aws-cdk-lib.aws_s3.Bucket', assembly, 'ts'))
      .toBe('aws-cdk-lib/aws_s3');
  });

  test('Python uses dot-separated module paths', () => {
    const result = translateModuleName('aws-cdk-lib.aws_s3.Bucket', assembly, 'python');
    expect(result).toMatch(/aws_cdk.*aws_s3/);
  });

  test('Java uses package notation', () => {
    const result = translateModuleName('aws-cdk-lib.aws_s3.Bucket', assembly, 'java');
    expect(result).toMatch(/software\.amazon\.awscdk/);
  });

  test('.NET uses namespace notation', () => {
    const result = translateModuleName('aws-cdk-lib.aws_s3.Bucket', assembly, 'dotnet');
    expect(result).toMatch(/Amazon\.CDK/);
  });

  test('Go uses module/package notation', () => {
    const result = translateModuleName('aws-cdk-lib.aws_s3.Bucket', assembly, 'go');
    expect(result).toMatch(/aws-cdk-go/);
  });
});

describe('import statement translation', () => {
  let assembly: spec.Assembly;

  beforeAll(() => {
    // loadAssembly memoizes the parse, so both suites share one ~1s parse
    assembly = loadAssembly(join(ROOT, 'node_modules', 'aws-cdk-lib'));
  });

  test('TypeScript imports use curly braces and the exported hyphenated path', () => {
    const result = translateImport('aws-cdk-lib.aws_s3.Bucket', assembly, 'ts');
    expect(result).toBe("import { Bucket } from 'aws-cdk-lib/aws-s3';");
  });

  // The exact lines every language gets for each kind of type: root (TypeScript imports it from `aws-cdk-lib/core`),
  // a nested type of a root class, plain submodule, nested type, underscored submodule name, a submodule reached
  // through its parent's namespace, and a submodule without targets of its own.
  const EXPECTED: Record<string, Record<Language, string>> = {
    'aws-cdk-lib.Stack': {
      ts: "import { Stack } from 'aws-cdk-lib/core';",
      python: 'from aws_cdk import Stack',
      java: 'import software.amazon.awscdk.Stack;',
      dotnet: 'using Amazon.CDK;',
      go: 'import "github.com/aws/aws-cdk-go/awscdk/v2"',
    },
    'aws-cdk-lib.App': {
      ts: "import { App } from 'aws-cdk-lib/core';",
      python: 'from aws_cdk import App',
      java: 'import software.amazon.awscdk.App;',
      dotnet: 'using Amazon.CDK;',
      go: 'import "github.com/aws/aws-cdk-go/awscdk/v2"',
    },
    'aws-cdk-lib.Duration': {
      ts: "import { Duration } from 'aws-cdk-lib/core';",
      python: 'from aws_cdk import Duration',
      java: 'import software.amazon.awscdk.Duration;',
      dotnet: 'using Amazon.CDK;',
      go: 'import "github.com/aws/aws-cdk-go/awscdk/v2"',
    },
    'aws-cdk-lib.CfnResource': {
      ts: "import { CfnResource } from 'aws-cdk-lib/core';",
      python: 'from aws_cdk import CfnResource',
      java: 'import software.amazon.awscdk.CfnResource;',
      dotnet: 'using Amazon.CDK;',
      go: 'import "github.com/aws/aws-cdk-go/awscdk/v2"',
    },
    'aws-cdk-lib.CfnGuardHook.OptionsProperty': {
      ts: "import { CfnGuardHook } from 'aws-cdk-lib/core';",
      python: 'from aws_cdk import CfnGuardHook',
      java: 'import software.amazon.awscdk.CfnGuardHook;',
      dotnet: 'using Amazon.CDK;',
      go: 'import "github.com/aws/aws-cdk-go/awscdk/v2"',
    },
    'aws-cdk-lib.aws_s3.Bucket': {
      ts: "import { Bucket } from 'aws-cdk-lib/aws-s3';",
      python: 'from aws_cdk.aws_s3 import Bucket',
      java: 'import software.amazon.awscdk.services.s3.Bucket;',
      dotnet: 'using Amazon.CDK.AWS.S3;',
      go: 'import "github.com/aws/aws-cdk-go/awscdk/v2/awss3"',
    },
    'aws-cdk-lib.aws_s3.CfnBucket.LifecycleConfigurationProperty': {
      ts: "import { CfnBucket } from 'aws-cdk-lib/aws-s3';",
      python: 'from aws_cdk.aws_s3 import CfnBucket',
      java: 'import software.amazon.awscdk.services.s3.CfnBucket;',
      dotnet: 'using Amazon.CDK.AWS.S3;',
      go: 'import "github.com/aws/aws-cdk-go/awscdk/v2/awss3"',
    },
    'aws-cdk-lib.aws_eks_v2.Cluster': {
      ts: "import { Cluster } from 'aws-cdk-lib/aws-eks-v2';",
      python: 'from aws_cdk.aws_eks_v2 import Cluster',
      java: 'import software.amazon.awscdk.services.eks_v2.Cluster;',
      dotnet: 'using Amazon.CDK.AWS.EKSv2;',
      go: 'import "github.com/aws/aws-cdk-go/awscdk/v2/awseksv2"',
    },
    'aws-cdk-lib.interfaces.aws_s3.IBucketRef': {
      ts: "import { aws_s3 } from 'aws-cdk-lib/interfaces';",
      python: 'from aws_cdk.interfaces.aws_s3 import IBucketRef',
      java: 'import software.amazon.awscdk.interfaces.s3.IBucketRef;',
      dotnet: 'using Amazon.CDK.Interfaces.S3;',
      go: 'import "github.com/aws/aws-cdk-go/awscdk/v2/interfaces/interfacesawss3"',
    },
    'aws-cdk-lib.aws_cloudfront.experimental.EdgeFunction': {
      ts: "import { experimental } from 'aws-cdk-lib/aws-cloudfront';",
      python: 'from aws_cdk.aws_cloudfront.experimental import EdgeFunction',
      java: 'import software.amazon.awscdk.services.cloudfront.experimental.EdgeFunction;',
      dotnet: 'using Amazon.CDK.AWS.CloudFront.Experimental;',
      go: 'import "github.com/aws/aws-cdk-go/awscdk/v2/awscloudfront/experimental"',
    },
  };

  test.each(Object.keys(EXPECTED))('%s imports exactly as documented in every language', (fqn) => {
    expect(assembly.types?.[fqn]).toBeDefined();
    for (const { id: lang } of LANGUAGES) {
      expect(translateImport(fqn, assembly, lang)).toBe(EXPECTED[fqn][lang]);
    }
  });

  test('every submodule: the TypeScript specifier is one the package exports', () => {
    const exportKeys = new Set(Object.keys(
      (JSON.parse(readFileSync(join(ROOT, 'node_modules', 'aws-cdk-lib', 'package.json'), 'utf-8')) as {
        exports: Record<string, unknown>;
      }).exports,
    ));
    const unresolved: string[] = [];
    const loaded = new Map<string, Record<string, unknown>>();
    const requireFromRoot = createRequire(join(ROOT, 'package.json'));
    for (const sub of Object.keys(assembly.submodules ?? {})) {
      const line = translateImport(`${sub}.__Probe`, assembly, 'ts');
      const [, name, specifier] = /^import \{ (\w+) \} from '([^']+)';$/.exec(line) ?? [];
      const key = specifier === 'aws-cdk-lib' ? '.' : `./${specifier?.slice('aws-cdk-lib/'.length)}`;
      if (!exportKeys.has(key)) {
        unresolved.push(`${sub}: ${line}`);
        continue;
      }
      // A namespace import: the entry point must export that name.
      if (name !== '__Probe') {
        if (!loaded.has(specifier)) {
          loaded.set(specifier, requireFromRoot(specifier) as Record<string, unknown>);
        }
        if (loaded.get(specifier)![name] === undefined) {
          unresolved.push(`${sub}: ${line} (no export ${name})`);
        }
      }
    }
    expect(unresolved).toEqual([]);
  });

  test('every type: no import line names undefined, a nested type, or a trailing comment', () => {
    const bad: string[] = [];
    for (const [fqn, type] of Object.entries(assembly.types ?? {})) {
      // A nested type sits inside another type: its parent fqn is a type too.
      const nested = assembly.types?.[fqn.slice(0, fqn.lastIndexOf('.'))] !== undefined;
      for (const { id: lang } of LANGUAGES) {
        const line = translateImport(fqn, assembly, lang);
        const importsNested = nested && new RegExp(`[{ .]${type.name}( }|;|$)`).test(line);
        if (line.includes('undefined') || line.includes('//') || importsNested) {
          bad.push(`${lang} ${fqn}: ${line}`);
        }
      }
    }
    expect(bad.slice(0, 10)).toEqual([]);
  });

  test('Python imports use from ... import', () => {
    const result = translateImport('aws-cdk-lib.aws_s3.Bucket', assembly, 'python');
    expect(result).toMatch(/from .+ import Bucket/);
  });

  test('Java imports use package.ClassName', () => {
    const result = translateImport('aws-cdk-lib.aws_s3.Bucket', assembly, 'java');
    expect(result).toMatch(/import .+\.Bucket;/);
  });

  test('.NET imports use using namespace', () => {
    const result = translateImport('aws-cdk-lib.aws_s3.Bucket', assembly, 'dotnet');
    expect(result).toMatch(/using .+;/);
  });

  test('Go imports use package path', () => {
    const result = translateImport('aws-cdk-lib.aws_s3.Bucket', assembly, 'go');
    expect(result).toContain('import "');
  });
});

describe('Maven coordinate derivation', () => {
  test('coordinates come from assembly targets.java.maven, not name munging', () => {
    // The real aws-cdk-lib assembly: groupId/artifactId as published.
    const assembly = loadAssembly(join(ROOT, 'node_modules', 'aws-cdk-lib'));
    const coords = mavenCoordinates(assembly);
    expect(coords).toEqual({ groupId: 'software.amazon.awscdk', artifactId: 'aws-cdk-lib' });
  });

  test('fixture assembly: exact passthrough of declared coordinates', () => {
    const fixture = {
      name: 'my-lib',
      targets: {
        java: {
          package: 'com.example.mylib',
          maven: { groupId: 'com.example', artifactId: 'my-lib-java' },
        },
      },
    } as unknown as spec.Assembly;
    expect(mavenCoordinates(fixture)).toEqual({ groupId: 'com.example', artifactId: 'my-lib-java' });
  });

  test('assembly without a Java target yields undefined', () => {
    const noJava = { name: 'ts-only', targets: {} } as unknown as spec.Assembly;
    expect(mavenCoordinates(noJava)).toBeUndefined();
    expect(mavenCoordinates({ name: 'bare' } as unknown as spec.Assembly)).toBeUndefined();
  });
});

describe('Go coordinate derivation', () => {
  test('coordinates come from assembly targets.go, not name munging', () => {
    // The real aws-cdk-lib assembly: module path as published.
    const assembly = loadAssembly(join(ROOT, 'node_modules', 'aws-cdk-lib'));
    const coords = goCoordinates(assembly);
    expect(coords?.moduleName).toBe('github.com/aws/aws-cdk-go/awscdk/v2');
    expect(coords?.importPath).toMatch(/^github\.com\/aws\/aws-cdk-go\/awscdk\/v2/);
  });

  test('import path honors submodule resolution for a type FQN', () => {
    const assembly = loadAssembly(join(ROOT, 'node_modules', 'aws-cdk-lib'));
    const coords = goCoordinates(assembly, 'aws-cdk-lib.aws_sqs.Queue');
    expect(coords?.moduleName).toBe('github.com/aws/aws-cdk-go/awscdk/v2');
    expect(coords?.importPath).toBe('github.com/aws/aws-cdk-go/awscdk/v2/awssqs');
  });

  test('fixture assembly: versioned module path from moduleName + packageName + major', () => {
    // jsii-pacmak publishes <moduleName>/<packageName>/v<major> for
    // majors >= 2 (Go semantic import versioning).
    const fixture = {
      name: 'my-lib',
      version: '3.1.0',
      targets: {
        go: { moduleName: 'github.com/example/my-lib-go', packageName: 'mylib' },
      },
    } as unknown as spec.Assembly;
    expect(goCoordinates(fixture)).toEqual({
      moduleName: 'github.com/example/my-lib-go/mylib/v3',
      importPath: 'github.com/example/my-lib-go/mylib/v3',
    });
  });

  test('major < 2 gets no version suffix; packageName defaults to the assembly name', () => {
    // The real constructs assembly declares no packageName — pacmak
    // defaults it to the (sanitized) assembly name.
    const constructs = loadAssembly(join(ROOT, 'node_modules', 'constructs'));
    const coords = goCoordinates(constructs);
    expect(coords?.moduleName).toMatch(/^github\.com\/aws\/constructs-go\/constructs\/v\d+$/);
    const v1 = {
      name: 'my-lib',
      version: '1.4.0',
      targets: { go: { moduleName: 'github.com/example/my-lib-go', packageName: 'mylib' } },
    } as unknown as spec.Assembly;
    expect(goCoordinates(v1)?.moduleName).toBe('github.com/example/my-lib-go/mylib');
  });

  test('assembly without a Go target yields undefined', () => {
    const noGo = { name: 'ts-only', targets: {} } as unknown as spec.Assembly;
    expect(goCoordinates(noGo)).toBeUndefined();
    expect(goCoordinates({ name: 'bare' } as unknown as spec.Assembly)).toBeUndefined();
  });

  test('submodule targets.go with packageName only nests under its parent submodule\'s path', () => {
    // Many aws-cdk-lib submodules declare a submodules[].targets.go with ONLY a packageName (no moduleName), e.g.
    // aws_ecr.mixins -> { packageName: 'awsecrmixins' }. aws-cdk-go publishes it inside its parent's directory
    // (awscdk/awsecr/awsecrmixins), under the versioned module path.
    const fixture = {
      name: 'aws-cdk-lib',
      version: '2.100.0',
      targets: { go: { moduleName: 'github.com/aws/aws-cdk-go', packageName: 'awscdk' } },
      submodules: {
        'aws-cdk-lib.aws_ecr.mixins': { targets: { go: { packageName: 'awsecrmixins' } } },
      },
    } as unknown as spec.Assembly;
    expect(
      translateModuleName('aws-cdk-lib.aws_ecr.mixins.RepositoryAutoDeleteImages', fixture, 'go'),
    ).toBe('github.com/aws/aws-cdk-go/awscdk/v2/awsecr/awsecrmixins');
    // And the generated import statement must not contain `undefined`.
    const imp = translateImport(
      'aws-cdk-lib.aws_ecr.mixins.RepositoryAutoDeleteImages',
      fixture,
      'go',
    );
    expect(imp).toBe('import "github.com/aws/aws-cdk-go/awscdk/v2/awsecr/awsecrmixins"');
    expect(imp).not.toContain('undefined');
  });

  test('submodule targets.go with an explicit moduleName overrides the parent root', () => {
    const fixture = {
      name: 'my-lib',
      version: '2.0.0',
      targets: { go: { moduleName: 'github.com/example/my-lib-go', packageName: 'mylib' } },
      submodules: {
        'my-lib.sub': {
          targets: { go: { moduleName: 'github.com/example/other-go', packageName: 'othersub' } },
        },
      },
    } as unknown as spec.Assembly;
    expect(translateModuleName('my-lib.sub.Thing', fixture, 'go'))
      .toBe('github.com/example/other-go/othersub');
  });
});

describe('method signature translation', () => {
  const method: spec.Method = {
    name: 'addLifecycleRule',
    parameters: [
      { name: 'rule', type: { fqn: 'aws-cdk-lib.aws_s3.LifecycleRule' } },
    ],
  };

  test('TypeScript signature', () => {
    const sig = translateMethodSignature(method, 'ts');
    expect(sig).toBe('addLifecycleRule(rule: LifecycleRule): void');
  });

  test('Python signature', () => {
    const sig = translateMethodSignature(method, 'python');
    expect(sig).toContain('def add_lifecycle_rule(self, rule: LifecycleRule)');
  });

  test('Java signature', () => {
    const sig = translateMethodSignature(method, 'java');
    expect(sig).toBe('public void addLifecycleRule(LifecycleRule rule)');
  });

  test('.NET signature', () => {
    // PascalCase method, camelCase parameter — .NET conventions (and
    // jsii's C# bindings) PascalCase members but not parameters.
    const sig = translateMethodSignature(method, 'dotnet');
    expect(sig).toBe('public void AddLifecycleRule(LifecycleRule rule)');
  });

  test('Go signature', () => {
    const sig = translateMethodSignature(method, 'go');
    expect(sig).toBe('func AddLifecycleRule(Rule LifecycleRule)');
  });
});

describe('initializer translation', () => {
  const params: spec.Parameter[] = [
    { name: 'scope', type: { fqn: 'constructs.Construct' } },
    { name: 'id', type: { primitive: spec.PrimitiveType.String } },
    { name: 'props', type: { fqn: 'aws-cdk-lib.aws_s3.BucketProps' }, optional: true },
  ];

  test('TypeScript constructor', () => {
    expect(translateInitializer('Bucket', params, 'ts'))
      .toBe('new Bucket(scope: Construct, id: string, props?: BucketProps)');
  });

  test('Python constructor', () => {
    const result = translateInitializer('Bucket', params, 'python');
    expect(result).toContain('Bucket(');
    expect(result).toContain('scope: Construct');
    expect(result).toContain('id: str');
    expect(result).toContain('props: typing.Optional[BucketProps] = None');
  });

  test('Java constructor', () => {
    const result = translateInitializer('Bucket', params, 'java');
    expect(result).toBe('new Bucket(Construct scope, String id, BucketProps props)');
  });

  test('Go constructor uses New prefix', () => {
    const result = translateInitializer('Bucket', params, 'go');
    expect(result).toContain('NewBucket(');
  });
});

describe('NuGet coordinate derivation', () => {
  // Fixture assembly mirroring aws-cdk-lib's targets.dotnet shape.
  const fixture = {
    name: 'aws-cdk-lib',
    targets: {
      dotnet: { namespace: 'Amazon.CDK', packageId: 'Amazon.CDK.Lib' },
    },
    submodules: {
      'aws-cdk-lib.aws_sqs': {
        targets: {
          dotnet: { namespace: 'Amazon.CDK.AWS.SQS' },
        },
      },
    },
  } as unknown as spec.Assembly;

  test('package id comes from the assembly-level targets.dotnet.packageId', () => {
    const coords = dotnetCoordinates(fixture);
    expect(coords).toEqual({ packageId: 'Amazon.CDK.Lib', namespace: 'Amazon.CDK' });
  });

  test('namespace honors the submodule targets.dotnet override for a type fqn', () => {
    const coords = dotnetCoordinates(fixture, 'aws-cdk-lib.aws_sqs.Queue');
    expect(coords).toEqual({
      // NuGet packages are per-assembly: the submodule keeps the
      // assembly's package id while its namespace comes from the
      // submodule's own targets.dotnet.
      packageId: 'Amazon.CDK.Lib',
      namespace: 'Amazon.CDK.AWS.SQS',
    });
  });

  test('undefined when the assembly declares no dotnet target', () => {
    const bare = { name: 'no-dotnet', targets: { python: { module: 'x', distName: 'x' } } } as unknown as spec.Assembly;
    expect(dotnetCoordinates(bare)).toBeUndefined();
    expect(dotnetCoordinates({ name: 'no-targets' } as unknown as spec.Assembly)).toBeUndefined();
  });

  test('real aws-cdk-lib assembly resolves NuGet coordinates from metadata', () => {
    const assembly = loadAssembly(join(ROOT, 'node_modules', 'aws-cdk-lib'));
    const coords = dotnetCoordinates(assembly, 'aws-cdk-lib.aws_s3.Bucket')!;
    expect(coords.packageId).toBe(assembly.targets!.dotnet!.packageId);
    expect(coords.namespace).toMatch(/Amazon\.CDK/);
  });
});

describe('multi-language page generation (single canonical tree)', () => {
  let outDir: string;

  beforeAll(() => {
    outDir = mkdtempSync(join(tmpdir(), 'multilang-'));
    const config = loadConfig(join(ROOT, 'docgen.config.json'));
    generateDocs(config, { outDir, packageRoot: ROOT, languages: ['ts', 'python'] });
  });

  afterAll(() => {
    rmSync(outDir, { recursive: true, force: true });
  });

  test('generates ONLY the canonical tree — no per-language duplicates', () => {
    expect(existsSync(join(outDir, 'docs', 'aws-cdk-lib-readme.md'))).toBe(true);
    for (const lang of ['python', 'java', 'dotnet', 'go']) {
      expect(existsSync(join(outDir, lang))).toBe(false);
    }
  });

  test('emits exactly one sidebar.json, in the canonical tree', () => {
    expect(existsSync(join(outDir, 'sidebar.json'))).toBe(true);
    expect(existsSync(join(outDir, 'python', 'sidebar.json'))).toBe(false);
  });

  test('all links use the canonical /v2/ prefix', () => {
    const sidebar = JSON.parse(readFileSync(join(outDir, 'sidebar.json'), 'utf-8'));
    // Sections sit inside the Framework/Services groupings.
    const sections = sidebar.flatMap((top: any) => top.items);
    const s3 = sections.find((s: any) => s.text === 'S3');
    const bucket = s3.items.find((i: any) => i.text === 'Bucket');
    // Construct leaves sit flat inside their resource.
    const bucketLink = bucket.items.find((i: any) => i.text === 'Bucket' && i.link);
    expect(bucketLink.link).toContain('/v2/docs/');
  });

  test('the canonical page embeds every enabled language, not a path tree', () => {
    const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_s3.Bucket.md'), 'utf-8');
    // Canonical (ts) content is present — the initializer fence…
    expect(page).toMatch(/```ts type-links=\S+\nnew Bucket\(/);
    // …and the python variant lives IN the same page under Model B, rather
    // than in a per-language path tree.
    expect(page).toContain('data-lang="python"');
  });

  test('the enabled-language set never changes the tree shape', () => {
    const threeLangDir = mkdtempSync(join(tmpdir(), 'threelang-'));
    try {
      generateDocs({ modules: ['constructs'] }, {
        outDir: threeLangDir, packageRoot: ROOT, languages: ['ts', 'java', 'go'],
      });
      expect(existsSync(join(threeLangDir, 'docs', 'constructs-readme.md'))).toBe(true);
      for (const lang of ['python', 'java', 'dotnet', 'go']) {
        expect(existsSync(join(threeLangDir, lang))).toBe(false);
      }
    } finally {
      rmSync(threeLangDir, { recursive: true, force: true });
    }
  });
});

describe('imports through a parent namespace and nested Go packages', () => {
  test('a submodule two levels below its exported parent imports and references the full namespace path', () => {
    const fixture = {
      name: 'pkg',
      version: '1.0.0',
      submodules: { 'pkg.a': {}, 'pkg.a.b': {}, 'pkg.a.b.c': {} },
      types: { 'pkg.a.b.c.Type': { assembly: 'pkg', fqn: 'pkg.a.b.c.Type', kind: 'class', name: 'Type' } },
    } as unknown as spec.Assembly;
    setPackageExports(fixture, ['.', './a']);
    expect(translateImport('pkg.a.b.c.Type', fixture, 'ts')).toBe("import { b } from 'pkg/a';");
    expect(typescriptTypeReference('pkg.a.b.c.Type', fixture)).toBe('b.c.Type');
  });

  test.each([
    ['subpath exports', { exports: { '.': './index.js', './a': './a/index.js' } }, ['.', './a']],
    ['a string export', { exports: './index.js' }, ['.']],
    ['an array export', { exports: ['./index.js'] }, ['.']],
    ['condition-only exports', { exports: { import: './index.mjs', require: './index.js' } }, ['.']],
    ['no exports field', {}, ['.']],
  ])('package entry points from %s', (_name, manifest, expected) => {
    const dir = mkdtempSync(join(tmpdir(), 'pkg-exports-'));
    try {
      writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'pkg', ...manifest }));
      expect(packageExportKeys(dir)).toEqual(expected);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('package entry points are unknown without a package.json', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pkg-exports-'));
    try {
      expect(packageExportKeys(dir)).toBeUndefined();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('root types import from aws-cdk-lib/core only when aws-cdk-lib exports ./core', () => {
    const types = { 'aws-cdk-lib.App': { assembly: 'aws-cdk-lib', fqn: 'aws-cdk-lib.App', kind: 'class', name: 'App' } };
    const withCore = { name: 'aws-cdk-lib', version: '2.0.0', types } as unknown as spec.Assembly;
    setPackageExports(withCore, ['.', './core']);
    expect(translateImport('aws-cdk-lib.App', withCore, 'ts')).toBe("import { App } from 'aws-cdk-lib/core';");
    const withoutCore = { name: 'aws-cdk-lib', version: '2.0.0', types } as unknown as spec.Assembly;
    setPackageExports(withoutCore, ['.']);
    expect(translateImport('aws-cdk-lib.App', withoutCore, 'ts')).toBe("import { App } from 'aws-cdk-lib';");
    const other = { name: 'pkg', version: '1.0.0' } as unknown as spec.Assembly;
    setPackageExports(other, ['.', './core']);
    expect(translateImport('pkg.Type', other, 'ts')).toBe("import { Type } from 'pkg';");
  });

  test('aws-cdk-lib/core exports every root type of the installed aws-cdk-lib', () => {
    const assembly = loadAssembly(join(ROOT, 'node_modules', 'aws-cdk-lib'));
    const core = createRequire(join(ROOT, 'package.json'))('aws-cdk-lib/core') as Record<string, unknown>;
    const roots = Object.values(assembly.types ?? {})
      .filter((t) => t.fqn === `aws-cdk-lib.${t.name}` && t.kind !== 'interface');
    expect(roots.map((t) => t.fqn)).toContain('aws-cdk-lib.App');
    const missing = roots.filter((t) => core[t.name] === undefined).map((t) => t.fqn);
    expect(missing).toEqual([]);
  });

  test('a package that exports only its root imports a submodule as a namespace from the root', () => {
    const fixture = { name: 'pkg', version: '1.0.0', submodules: { 'pkg.a_b': {} } } as unknown as spec.Assembly;
    setPackageExports(fixture, ['.']);
    expect(translateImport('pkg.a_b.Type', fixture, 'ts')).toBe("import { a_b } from 'pkg';");
    expect(typescriptTypeReference('pkg.a_b.Type', fixture)).toBe('a_b.Type');
  });

  test('a package without exports imports its submodules from the root (aws-bedrock-alpha mixins)', () => {
    const bedrock = loadAssembly(join(ROOT, 'node_modules', '@aws-cdk', 'aws-bedrock-alpha'));
    const fqn = '@aws-cdk/aws-bedrock-alpha.mixins.KnowledgeBaseEmbeddingsModel';
    expect(bedrock.types?.[fqn]).toBeDefined();
    expect(translateImport(fqn, bedrock, 'ts')).toBe("import { mixins } from '@aws-cdk/aws-bedrock-alpha';");
    expect(typescriptTypeReference(fqn, bedrock)).toBe('mixins.KnowledgeBaseEmbeddingsModel');
    const root = createRequire(join(ROOT, 'package.json'))('@aws-cdk/aws-bedrock-alpha') as Record<string, unknown>;
    expect(root.mixins).toBeDefined();
  });

  test('without recorded exports the hyphenated path imports the type itself', () => {
    const fixture = { name: 'pkg', version: '1.0.0', submodules: { 'pkg.a_b': {} } } as unknown as spec.Assembly;
    expect(translateImport('pkg.a_b.Type', fixture, 'ts')).toBe("import { Type } from 'pkg/a-b';");
    expect(typescriptTypeReference('pkg.a_b.Type', fixture)).toBe('Type');
  });

  test('nested aws-cdk-lib submodules sit inside their parent package directory in Go', () => {
    const assembly = loadAssembly(join(ROOT, 'node_modules', 'aws-cdk-lib'));
    const go = (fqn: string) => translateModuleName(fqn, assembly, 'go');
    expect(go('aws-cdk-lib.aws_s3.mixins.X')).toBe('github.com/aws/aws-cdk-go/awscdk/v2/awss3/awss3mixins');
    expect(go('aws-cdk-lib.aws_ecr.mixins.X')).toBe('github.com/aws/aws-cdk-go/awscdk/v2/awsecr/awsecrmixins');
    expect(go('aws-cdk-lib.interfaces.aws_s3.X'))
      .toBe('github.com/aws/aws-cdk-go/awscdk/v2/interfaces/interfacesawss3');
    expect(go('aws-cdk-lib.aws_cloudfront.experimental.X'))
      .toBe('github.com/aws/aws-cdk-go/awscdk/v2/awscloudfront/experimental');
  });
});
