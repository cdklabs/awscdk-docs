import * as spec from '@jsii/spec';
import { buildTypeIndex, type TypeIndex } from '../src/docgen/constructs.js';
import { EXTENDED_BY_LIMIT, relatedTypes, type RelatedFacts } from '../src/docgen/related.js';
import { buildUsageIndex } from '../src/docgen/symbols.js';

const LIB = 'aws-cdk-lib';
const ref = (fqn: string): spec.NamedTypeReference => ({ fqn });
const prop = (name: string, type: spec.TypeReference, extra: Partial<spec.Property> = {}): spec.Property =>
  ({ name, type, ...extra });
const at = (fqn: string) => {
  const parts = fqn.split('.');
  return { assembly: parts[0], fqn, name: parts[parts.length - 1], namespace: parts.slice(1, -1).join('.') || undefined };
};
const struct = (fqn: string, properties: spec.Property[] = []): spec.InterfaceType =>
  ({ ...at(fqn), kind: spec.TypeKind.Interface, datatype: true, properties });
const klass = (fqn: string, properties: spec.Property[] = [], custom?: Record<string, string>): spec.ClassType =>
  ({ ...at(fqn), kind: spec.TypeKind.Class, properties, ...(custom ? { docs: { custom } } : {}) });
const enumOf = (fqn: string): spec.EnumType => ({ ...at(fqn), kind: spec.TypeKind.Enum, members: [{ name: 'A' }] });
const indexOf = (types: spec.Type[]): TypeIndex =>
  buildTypeIndex([{ name: LIB, types: Object.fromEntries(types.map((type) => [type.fqn, type])) } as spec.Assembly]);
const owners = (types: spec.Type[], fqn: string) => buildUsageIndex(indexOf(types)).propertyIn.get(fqn);

describe('types that have a property of a type', () => {
  const ACCESS = `${LIB}.aws_s3.BlockPublicAccess`;
  const RULE = `${LIB}.aws_s3.Rule`;
  const KEY = `${LIB}.aws_kms.IKey`;

  test('a field of the type, a list or map of it, and a union that holds it all count', () => {
    const types = [
      klass(ACCESS), struct(RULE), struct(KEY),
      struct(`${LIB}.aws_s3.BucketProps`, [
        prop('blockPublicAccess', ref(ACCESS)),
        prop('rules', { collection: { kind: spec.CollectionKind.Array, elementtype: ref(RULE) } }),
      ]),
      struct(`${LIB}.aws_sns.TopicProps`, [
        prop('keys', { collection: { kind: spec.CollectionKind.Map, elementtype: ref(KEY) } }),
      ]),
      klass(`${LIB}.aws_sqs.Queue`, [prop('key', { union: { types: [ref(KEY), { primitive: spec.PrimitiveType.String }] } })]),
    ];
    expect(owners(types, ACCESS)).toEqual([`${LIB}.aws_s3.BucketProps`]);
    expect(owners(types, RULE)).toEqual([`${LIB}.aws_s3.BucketProps`]);
    expect(owners(types, KEY)).toEqual([`${LIB}.aws_sns.TopicProps`, `${LIB}.aws_sqs.Queue`]);
  });

  test('IResolvable, an enum, a type that names itself and a protected or redeclared property do not count', () => {
    const SELF = `${LIB}.aws_s3.Node`;
    const IBUCKET = `${LIB}.aws_s3.IBucket`;
    const types = [
      klass(`${LIB}.IResolvable`), enumOf(`${LIB}.aws_s3.Mode`), struct(KEY),
      { ...struct(IBUCKET, [prop('key', ref(KEY))]), datatype: undefined },
      klass(`${LIB}.aws_s3.Bucket`, [
        prop('key', ref(KEY), { overrides: IBUCKET }),
        prop('token', ref(`${LIB}.IResolvable`)),
        prop('mode', ref(`${LIB}.aws_s3.Mode`)),
        prop('hidden', ref(ACCESS), { protected: true }),
      ]),
      klass(ACCESS),
      klass(SELF, [prop('next', ref(SELF))]),
    ];
    const usage = buildUsageIndex(indexOf(types)).propertyIn;
    expect(usage.get(KEY)).toEqual([IBUCKET]);
    expect([...usage.keys()]).toEqual([KEY]);
  });

  test('a redeclaration counts for the types a narrowed type adds, for all of an undocumented base, else none', () => {
    const BASE = `${LIB}.aws_s3.BucketBase`;
    const NARROW = `${LIB}.aws_kms.Key`;
    const FILTER = `${LIB}.aws_s3.Filter`;
    const types = [
      struct(KEY), klass(NARROW), struct(FILTER),
      { ...struct(BASE, [prop('key', ref(KEY))]), datatype: undefined },
      klass(`${LIB}.aws_s3.Bucket`, [
        prop('key', { union: { types: [ref(KEY), ref(NARROW)] } }, { overrides: BASE }),
        prop('rule', ref(RULE), { overrides: 'other-lib.Base' }),
        // The base this names declares no `filter`, so nothing is known to compare against.
        prop('filter', ref(FILTER), { overrides: BASE }),
      ]),
      struct(RULE),
    ];
    const usage = buildUsageIndex(indexOf(types)).propertyIn;
    expect(usage.get(KEY)).toEqual([BASE]);
    expect(usage.get(NARROW)).toEqual([`${LIB}.aws_s3.Bucket`]);
    expect(usage.get(RULE)).toEqual([`${LIB}.aws_s3.Bucket`]);
    expect(usage.get(FILTER)).toBeUndefined();
  });

  test('a static is never a redeclaration', () => {
    const BASE = `${LIB}.aws_s3.BucketBase`;
    const BUCKET = `${LIB}.aws_s3.Bucket`;
    const LIST = `${LIB}.aws_sqs.Defaults`;
    const list = { collection: { kind: spec.CollectionKind.Array, elementtype: ref(ACCESS) } };
    const types = [
      klass(ACCESS),
      klass(BASE, [prop('ALL', list, { static: true }), prop('DEFAULT', ref(ACCESS), { static: true })]),
      // jsii marks a subclass static that hides a base static with `overrides`; it is a member of its own.
      klass(BUCKET, [prop('ALL', list, { static: true, overrides: BASE })]),
      klass(LIST, [prop('DEFAULT', ref(ACCESS), { static: true })]),
    ];
    const usage = buildUsageIndex(indexOf(types));
    expect(usage.propertyIn.get(ACCESS)).toEqual([BUCKET, BASE, LIST]);
  });

  test('an L1, its props and its own property types do not count for each other, and do for another L1', () => {
    const L1 = `${LIB}.aws_s3.CfnBucket`;
    const RULE_PROPERTY = `${L1}.RuleProperty`;
    const TAG = `${LIB}.CfnTag`;
    const types = [
      klass(L1, [prop('rules', ref(RULE_PROPERTY)), prop('tags', ref(TAG))], { cloudformationResource: 'AWS::S3::Bucket' }),
      struct(`${LIB}.aws_s3.CfnBucketProps`, [prop('rules', ref(RULE_PROPERTY))]),
      struct(RULE_PROPERTY, [prop('next', ref(`${L1}.FilterProperty`))]),
      struct(`${L1}.FilterProperty`),
      struct(TAG),
      klass(`${LIB}.aws_sqs.CfnQueue`, [prop('rule', ref(RULE_PROPERTY))], { cloudformationResource: 'AWS::SQS::Queue' }),
    ];
    const usage = buildUsageIndex(indexOf(types)).propertyIn;
    expect(usage.get(RULE_PROPERTY)).toEqual([`${LIB}.aws_sqs.CfnQueue`]);
    expect(usage.get(`${L1}.FilterProperty`)).toBeUndefined();
    expect(usage.get(TAG)).toEqual([L1]);
  });

  test('a hand-written construct that names its resource is no L1, so its props and its types count for it', () => {
    const L2 = `${LIB}.aws_s3.Bucket`;
    const types = [
      klass(L2, [prop('rule', ref(`${L2}.Rule`))], { cloudformationResource: 'AWS::S3::Bucket' }),
      struct(`${L2}.Rule`),
      struct(`${LIB}.aws_s3.BucketProps`, [prop('rule', ref(`${L2}.Rule`))]),
    ];
    expect(owners(types, `${L2}.Rule`)).toEqual([L2, `${LIB}.aws_s3.BucketProps`]);
  });
});

describe('Used as property in, in the related types of a page', () => {
  const TARGET = `${LIB}.Duration`;
  const none = { propsUsers: new Map(), obtainableFrom: new Map(), returnedBy: new Map(), argumentIn: new Map() };
  const context = (holders: string[], extra: Record<string, RelatedFacts> = {}) => ({
    index: indexOf([klass(TARGET), ...holders.map((fqn) => struct(fqn))]),
    usage: { ...none, propertyIn: new Map([[TARGET, holders]]) },
    facts: new Map<string, RelatedFacts>([
      [`/docs/${TARGET}`, { section: 'Core' }],
      ...holders.map((fqn): [string, RelatedFacts] => [`/docs/${fqn}`, extra[fqn] ?? { section: 'S3' }]),
    ]),
    linkFor: (fqn: string) => `/docs/${fqn}`,
  });

  test('lists the types of every service, with the facts of their rows, A to Z', () => {
    const holders = [`${LIB}.aws_sqs.QueueProps`, `${LIB}.Stack`, `${LIB}.aws_s3.CfnBucket.RuleProperty`];
    const related = relatedTypes(TARGET, context(holders, {
      [`${LIB}.Stack`]: { section: 'Core' },
      [`${LIB}.aws_s3.CfnBucket.RuleProperty`]: { section: 'S3', level: 'L1' },
    }));
    expect(related!.usedAsProperty).toEqual([
      { text: 'QueueProps', link: `/docs/${LIB}.aws_sqs.QueueProps` },
      { text: 'RuleProperty', link: `/docs/${LIB}.aws_s3.CfnBucket.RuleProperty`, level: 'L1' },
      { text: 'Stack', link: `/docs/${LIB}.Stack` },
    ]);
    expect(related!.usedAsPropertyCount).toBeUndefined();
  });

  test('a name that repeats carries its namespace, and a name that does not carries none', () => {
    const holders = [`${LIB}.aws_sqs.Options`, `${LIB}.aws_sns.Options`, `${LIB}.aws_s3.BucketProps`];
    const related = relatedTypes(TARGET, context(holders));
    expect(related!.usedAsProperty).toEqual([
      { text: 'BucketProps', link: `/docs/${LIB}.aws_s3.BucketProps` },
      { text: 'Options', link: `/docs/${LIB}.aws_sns.Options`, note: `${LIB}.aws_sns` },
      { text: 'Options', link: `/docs/${LIB}.aws_sqs.Options`, note: `${LIB}.aws_sqs` },
    ]);
  });

  test('an owner whose static property gives the type is listed once, under its service if it is another', () => {
    const OTHER = `${LIB}.aws_sqs.Defaults`;
    const SAME = `${LIB}.Defaults`;
    const factory = (ownerFqn: string) => ({ ownerFqn, memberName: 'DEFAULT', kind: 'property' as const, static: true });
    const base = context([OTHER, SAME], { [SAME]: { section: 'Core' } });
    const related = relatedTypes(TARGET, {
      ...base,
      usage: { ...base.usage, obtainableFrom: new Map([[TARGET, [factory(OTHER), factory(SAME)]]]) },
    });
    expect(related!.works!.flatMap((service) => service.items.map((item) => item.text))).toEqual(['Defaults']);
    expect(related!.works![0].text).toBe('S3');
    expect(related!.usedAsProperty).toEqual([{ text: 'Defaults', link: `/docs/${SAME}` }]);
  });

  test('a static of the interface of a class does not hide a property of the class itself', () => {
    const OWNER = `${LIB}.aws_sqs.Defaults`;
    const IFACE = `${LIB}.IDuration`;
    const base = context([OWNER]);
    const related = relatedTypes(TARGET, {
      ...base,
      index: indexOf([klass(TARGET), { ...struct(IFACE), datatype: undefined }, struct(OWNER)]),
      usage: {
        ...base.usage,
        obtainableFrom: new Map([[IFACE, [{ ownerFqn: OWNER, memberName: 'DEFAULT', kind: 'property' as const, static: true }]]]),
      },
    });
    expect(related!.works!.flatMap((service) => service.items.map((item) => item.text))).toEqual(['Defaults']);
    expect(related!.usedAsProperty).toEqual([{ text: 'Defaults', link: `/docs/${OWNER}` }]);
  });

  test('more types than the limit give their count by filter fact instead of rows', () => {
    const holders = Array.from({ length: EXTENDED_BY_LIMIT + 1 }, (_, i) => `${LIB}.aws_s3.Cfn${i}.TagProperty`);
    const levels = Object.fromEntries(holders.map((fqn): [string, RelatedFacts] => [fqn, { section: 'S3', level: 'L1' }]));
    const related = relatedTypes(TARGET, context(holders, levels));
    expect(related!.usedAsProperty).toBeUndefined();
    expect(Object.values(related!.usedAsPropertyCount!).reduce((sum, n) => sum + n, 0)).toBe(EXTENDED_BY_LIMIT + 1);
    // At the limit the rows are listed.
    expect(relatedTypes(TARGET, context(holders.slice(1), levels))!.usedAsProperty).toHaveLength(EXTENDED_BY_LIMIT);
  });
});
