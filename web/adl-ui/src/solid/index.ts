// The Solid view layer. The theme is imported here rather than left
// to the application, for the reason axis-ui gives: a component
// whose tokens are missing draws with no colours and no sizes.
import './theme.css';

export { AdlForm, type AdlFormProps } from './AdlForm';
export { solidFactory, type SolidElement, type SolidFactoryOpts } from './SolidFactory';

export {
  AdlSourceEditor,
  openingText,
  statusText,
  QUIET_MS,
  type AdlSourceEditorProps,
  type AdlTypeValue,
  type CompileAnswer,
  type CompileFn,
  type Compiled,
  type EditorStatus,
  type ValueTypeValue,
} from './AdlSourceEditor';
