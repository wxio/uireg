// The model layer: the walk, the editor contract and the registry.
// Nothing here imports a framework, so a second view layer is a
// second file and not a second walk.

export {
  mappedVEditor,
  mapValidated,
  invalid,
  valid,
  validatedVEditor,
  type IVEditor,
  type OVEditor,
  type Thunk,
  type UpdateFn,
  type Validated,
} from './veditor';

export {
  boolField,
  bytesField,
  intField,
  jsonField,
  maybeField,
  nullableField,
  numberField,
  primitiveField,
  regexField,
  stringField,
  type AdlMaybe,
  type FieldFns,
} from './fields';

export {
  createAdlTree,
  resolveTree,
  type AdlTree,
  type AdlTreeDetails,
  type AdlTreeField,
} from './adltree';

export { annotationJson, annotationNames, docText, fieldLabel, humanise } from './annotations';

export {
  mappedVectorCustomize,
  mappedVectorVEditor,
  type MappedVectorOpts,
} from './mappedVector';

export type {
  CustomContext,
  Factory,
  FieldCustomize,
  FieldEditorProps,
  MaybeEditorProps,
  StringMapEditorProps,
  StructEditorProps,
  StructFieldProps,
  TableColumn,
  TableEditorProps,
  TableRow,
  UnimplementedProps,
  UnionBranch,
  UnionEditorProps,
  VEditorCustomize,
  VectorEditorProps,
} from './factory';

export { createVEditor, createVEditorFor, typeLabel } from './create';

export {
  declChoices,
  jsonBindingFor,
  resolverFromModules,
  typeExprOf,
  type DeclChoice,
  type ModuleMap,
} from './ast';

export {
  declToJson,
  modulesFromJson,
  modulesToJson,
  moduleToJson,
  typeExprFromJson,
  typeExprToJson,
} from './astJson';

export {
  oneLine,
  printDecl,
  printDeclOneLine,
  printModule,
  printModules,
  printTypeExpr,
  type PrintOpts,
} from './prettyPrint';

export { adlTypeLine, cut, headline, summaryOf, type SummaryOpts } from './summary';

export { CustomRegistry, type Registered } from './registry';

export { HOST_API, makeHost, type Host, type RemoteComponent } from './host';
