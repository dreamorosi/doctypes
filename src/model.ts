/** A piece of a type: plain text, or a name that may link to a documented symbol. */
export type TypePart = string | { text: string; ref: string };

export interface SourceLocation {
  /** Path relative to the project root, with forward slashes. */
  file: string;
  /** 1-based line number. */
  line: number;
}

/** A parsed doc comment. Text is Markdown and may contain unresolved `{@link}` tags. */
export interface Comment {
  /** Description and examples, in the order they were written. */
  body: string;
  params: Record<string, string>;
  typeParams: Record<string, string>;
  properties: Record<string, string>;
  returns?: string;
  throws: string[];
  see: string[];
  deprecated?: string;
  default?: string;
  /** Marked `@internal` or `@hidden`. */
  hidden: boolean;
  location: SourceLocation;
}

export interface Parameter {
  name: string;
  type: TypePart[];
  optional: boolean;
  default?: string;
}

/** Anything that can be called: a function, method, constructor or function type. */
export interface Callable {
  name: string;
  /** One code snippet per overload. */
  signatures: string[];
  parameters: Parameter[];
  returns: TypePart[];
  comment?: Comment;
  modifiers: string[];
  source: SourceLocation;
}

export interface Member {
  name: string;
  type: TypePart[];
  optional: boolean;
  default?: string;
  modifiers: string[];
  comment?: Comment;
  /** Members of an inline object type. */
  children: Member[];
}

export interface InheritedMembers {
  from: TypePart;
  members: { name: string; modifiers: string[] }[];
}

export type SymbolKind =
  'class' | 'enum' | 'function' | 'interface' | 'type' | 'variable';

export interface SymbolDoc {
  /** Identifies the declaration, so types can link to it. */
  key: string;
  name: string;
  kind: SymbolKind;
  packageName: string;
  /** Import paths that export the symbol. */
  importPaths: string[];
  source: SourceLocation;
  comment?: Comment;
  /** Declaration code. Empty when the members table says it all. */
  code: string;
  /** Resolved literal values, when the declaration doesn't spell them out. */
  resolved?: string;
  extends: TypePart[][];
  implements: TypePart[][];
  members: Member[];
  /** Constructor for classes; the signature for functions and function types. */
  callable?: Callable;
  methods: Callable[];
  inherited: InheritedMembers[];
}

export type DiagnosticCode =
  | 'broken-link'
  | 'unclosed-code-block'
  | 'undocumented'
  | 'unknown-param'
  | 'unplaced-export';

export interface Diagnostic {
  code: DiagnosticCode;
  message: string;
  location?: SourceLocation;
}
